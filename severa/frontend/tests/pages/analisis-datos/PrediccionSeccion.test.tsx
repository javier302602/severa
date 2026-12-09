import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PrediccionSeccion } from '../../../src/pages/analisis-datos/PrediccionSeccion';
import {
  prediccionService,
  type AptitudParaPrediccion,
  type ComparacionDeModelos,
  type ModeloAjustado
} from '../../../src/api/prediccionService';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/prediccionService', () => ({
  prediccionService: { obtenerAptitud: vi.fn(), ajustarModelos: vi.fn(), elegirModelo: vi.fn(), predecir: vi.fn() }
}));

const APTITUD: AptitudParaPrediccion = {
  objetivo: 'y',
  objetivoSugerida: 'y',
  tipoDeProblema: 'regresion',
  mensajeNoDisponible: null,
  columnasElegiblesComoObjetivo: ['y', 'x', 'categoria'],
  predictoras: [
    { nombre: 'x', r: 0.9928, n: 7 },
    { nombre: 'z', r: 0.3, n: 7 }
  ],
  condiciones: [{ texto: 'Hay al menos una variable numérica que se quiere predecir', cumple: true }],
  avisos: ['Muestra pequeña (n < 30)'],
  totalRegistros: 7,
  modeloElegido: null
};

const LINEAL: ModeloAjustado = {
  tipo: 'lineal',
  nombre: 'Lineal',
  ecuacion: 'Y = A + B·X',
  linealizado: 'Y = A + B·X',
  aplicable: true,
  objetivo: 'y',
  predictoras: ['x'],
  ecuacionEstimada: 'Y = 0.0252 + 1.1654·X',
  coeficientes: [
    { nombre: 'A', valor: 0.0252, estimacionLinealizada: 0.0252, errorEstandar: 0.1, t: 0.25, p: 0.81 },
    { nombre: 'B', valor: 1.1654, estimacionLinealizada: 1.1654, errorEstandar: 0.06, t: 18.4, p: 0.00001 }
  ],
  n: 7,
  p: 2,
  r2: 0.9856,
  r2Ajustado: 0.9819,
  errorEstandarResidual: 0.14,
  ecm: 0.014,
  f: 340,
  pF: 0.00001,
  glResiduos: 5,
  rangos: [{ predictora: 'x', minimo: 0.5, maximo: 2.5 }],
  graficos: { dispersion: '<svg data-testid="svg-dispersion"></svg>', residuos: '<svg data-testid="svg-residuos"></svg>' }
};

const COMPARACION: ComparacionDeModelos = {
  objetivo: 'y',
  predictoras: ['x'],
  n: 7,
  descartados: 0,
  correlacion: 0.9928,
  sugerido: 'lineal',
  modelos: [
    LINEAL,
    { tipo: 'logaritmico', nombre: 'Logarítmico', ecuacion: 'Y = A + B·ln(X)', linealizado: 'Y = A + B·ln(X)', aplicable: false, motivo: 'requiere X > 0' }
  ]
};

// RF-124 a RF-129 (M-16) en la pestaña Predicción.
describe('PrediccionSeccion', () => {
  afterEach(() => vi.clearAllMocks());

  test('muestra la aptitud, ajusta, compara, elige el modelo y predice marcando la extrapolación', async () => {
    vi.mocked(prediccionService.obtenerAptitud).mockResolvedValue(APTITUD);
    vi.mocked(prediccionService.ajustarModelos).mockResolvedValue(COMPARACION);
    vi.mocked(prediccionService.elegirModelo).mockResolvedValue(LINEAL);
    vi.mocked(prediccionService.predecir).mockResolvedValue({
      yEstimado: 3.5,
      extrapolacion: true,
      fueraDeRango: [{ predictora: 'x', valor: 3, minimo: 0.5, maximo: 2.5 }],
      predicciones: []
    });
    const usuario = userEvent.setup();
    render(<PrediccionSeccion sesionId="s-1" onReiniciar={() => {}} />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByRole('option', { name: 'y (sugerida)' })).toBeInTheDocument();
    expect(screen.getByText(/Hay al menos una variable numérica/)).toHaveTextContent('✓');
    expect(screen.getByLabelText('Usar x')).toBeChecked();
    expect(screen.getByLabelText('Usar z')).not.toBeChecked();

    await usuario.click(screen.getByRole('button', { name: 'Ajustar modelos' }));
    expect(prediccionService.ajustarModelos).toHaveBeenCalledWith('s-1', 'y', ['x']);
    const tabla = (await screen.findByRole('heading', { name: /Modelos \(n = 7/ })).parentElement!;
    expect(within(tabla).getByText('Sugerido')).toBeInTheDocument();
    expect(within(tabla).getByText('No aplicable: requiere X > 0')).toBeInTheDocument();
    expect(within(tabla).getByLabelText('Elegir Lineal')).toBeChecked();
    expect(within(tabla).getByLabelText('Elegir Logarítmico')).toBeDisabled();
    expect(screen.getByRole('img', { name: 'Dispersión con la curva ajustada' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Residuos estandarizados/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Métricas del modelo')).toHaveTextContent('0.9819');

    await usuario.click(screen.getByRole('button', { name: 'Usar este modelo' }));
    expect(prediccionService.elegirModelo).toHaveBeenCalledWith('s-1', 'y', ['x'], 'lineal');
    const formulario = await screen.findByRole('form', { name: 'Predicción' });
    await usuario.type(within(formulario).getByRole('spinbutton'), '3');
    await usuario.click(within(formulario).getByRole('button', { name: 'Predecir' }));
    expect(prediccionService.predecir).toHaveBeenCalledWith('s-1', [3]);
    expect(await screen.findByRole('status')).toHaveTextContent('Ŷ = 3.5000 — Extrapolación: no fiable');
  });

  test('con una objetivo categórica muestra el mensaje de no disponible y no ofrece modelos', async () => {
    vi.mocked(prediccionService.obtenerAptitud).mockResolvedValue({
      ...APTITUD,
      objetivo: 'categoria',
      tipoDeProblema: 'clasificacion',
      mensajeNoDisponible: 'Clasificación no disponible: no hay método autorizado en el material académico',
      predictoras: []
    });
    render(<PrediccionSeccion sesionId="s-1" onReiniciar={() => {}} />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByText(/Clasificación no disponible/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajustar modelos' })).toBeNull();
  });
});
