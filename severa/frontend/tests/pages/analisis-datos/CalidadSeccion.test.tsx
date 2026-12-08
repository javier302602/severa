import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CalidadSeccion } from '../../../src/pages/analisis-datos/CalidadSeccion';
import { analisisDatosService, type ResultadoDeCalidad } from '../../../src/api/analisisDatosService';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/analisisDatosService', () => ({
  analisisDatosService: { obtenerCalidad: vi.fn() }
}));

const columnas = [
  { nombre: 'id', tipo: 'numerica' as const, valoresFaltantes: 0, porcentajeFaltante: 0, valoresUnicos: 4, valoresInconsistentes: 0 },
  { nombre: 'ciudad', tipo: 'categorica' as const, valoresFaltantes: 1, porcentajeFaltante: 25, valoresUnicos: 3, valoresInconsistentes: 0 },
  { nombre: 'edad', tipo: 'numerica' as const, valoresFaltantes: 0, porcentajeFaltante: 0, valoresUnicos: 4, valoresInconsistentes: 1 }
];

const RESULTADO: ResultadoDeCalidad = {
  diagnostico: {
    totalFilas: 4,
    filasDuplicadas: 0,
    columnas: [
      columnas[0],
      {
        ...columnas[1],
        formatoTextoInconsistente: {
          grupos: [{ formaNormalizada: 'lima', variantes: [{ valorCrudo: 'Lima', cantidad: 2 }, { valorCrudo: 'LIMA', cantidad: 1 }] }]
        }
      },
      columnas[2]
    ]
  },
  filasIncompletas: { umbralPorcentaje: 50, filasIncompletas: [{ indiceFila: 3, porcentajeFaltante: 66.7 }] },
  duplicados: { columnasClave: ['id', 'ciudad', 'edad'], totalFilasDuplicadas: 0, grupos: [] }
};

// M-15: RF-114 (umbral de filas incompletas), RF-116 / RF-23 (duplicados por
// columnas clave, marcados y no borrados), RF-117 (rango válido por columna y
// valores incompatibles con el tipo), RF-118 (formatos inconsistentes).
describe('CalidadSeccion', () => {
  afterEach(() => vi.clearAllMocks());

  test('con los valores por defecto muestra filas incompletas, valores incompatibles y formatos inconsistentes', async () => {
    vi.mocked(analisisDatosService.obtenerCalidad).mockResolvedValue(RESULTADO);
    render(<CalidadSeccion sesionId="s-1" columnas={columnas} onReiniciar={vi.fn()} />, { wrapper: EnvoltorioQuery });

    await waitFor(() =>
      expect(analisisDatosService.obtenerCalidad).toHaveBeenCalledWith('s-1', { umbralFilaIncompleta: 50, columnasClave: [], rangos: [] })
    );
    expect(await screen.findByTestId('calidad-incompletas')).toHaveTextContent('1 de 4 fila(s) con más del 50 % de campos vacíos: filas 4.');
    expect(screen.getByTestId('calidad-duplicados')).toHaveTextContent('No hay filas duplicadas (filas idénticas en todas las columnas).');
    expect(screen.getByText(/1 valor\(es\) que no son del tipo de la columna/)).toBeInTheDocument();
    expect(screen.getByText(/"Lima" \(2\), "LIMA" \(1\): parecen el mismo valor/)).toBeInTheDocument();
    expect(screen.getByText('Esto solo detecta y marca: no cambia ni borra ninguna fila del dataset.')).toBeInTheDocument();
  });

  test('RF-23 / RF-116: con columnas clave y un rango, vuelve a analizar y marca las filas duplicadas y fuera de rango', async () => {
    vi.mocked(analisisDatosService.obtenerCalidad).mockImplementation(async (_sesion, opciones) =>
      opciones.columnasClave.length === 0
        ? RESULTADO
        : {
            ...RESULTADO,
            filasIncompletas: { umbralPorcentaje: 30, filasIncompletas: [] },
            duplicados: { columnasClave: ['id'], totalFilasDuplicadas: 1, grupos: [{ valoresClave: { id: 7 }, indicesFilas: [0, 2] }] },
            validacionesRango: [{ columna: 'edad', minimo: 0, maximo: 120, cantidadFueraDeRango: 1, filasFueraDeRango: [{ indiceFila: 1, valor: -5 }] }]
          }
    );
    const usuario = userEvent.setup();
    render(<CalidadSeccion sesionId="s-1" columnas={columnas} onReiniciar={vi.fn()} />, { wrapper: EnvoltorioQuery });
    await screen.findByTestId('calidad-duplicados');

    await usuario.clear(screen.getByLabelText('Fila incompleta si le falta más del (%)'));
    await usuario.type(screen.getByLabelText('Fila incompleta si le falta más del (%)'), '30');
    await usuario.click(screen.getByRole('checkbox', { name: 'id' }));
    await usuario.type(screen.getByLabelText('Mínimo válido de edad'), '0');
    await usuario.type(screen.getByLabelText('Máximo válido de edad'), '120');
    await usuario.click(screen.getByRole('button', { name: 'Analizar calidad' }));

    expect(analisisDatosService.obtenerCalidad).toHaveBeenLastCalledWith('s-1', {
      umbralFilaIncompleta: 30,
      columnasClave: ['id'],
      rangos: [{ columna: 'edad', minimo: 0, maximo: 120 }]
    });
    expect(await screen.findByText('1 fila(s) duplicada(s) en 1 grupo(s) por id.')).toBeInTheDocument();
    const fila = screen.getByRole('cell', { name: '1, 3' }).closest('tr') as HTMLElement;
    expect(within(fila).getByText('id = 7')).toBeInTheDocument();
    expect(screen.getByText((_, elemento) => elemento?.textContent === 'edad: 1 valor(es) fuera de 0 a 120 (filas 2).')).toBeInTheDocument();
  });

  test('un rango con un solo extremo o al revés no se puede analizar', async () => {
    vi.mocked(analisisDatosService.obtenerCalidad).mockResolvedValue(RESULTADO);
    const usuario = userEvent.setup();
    render(<CalidadSeccion sesionId="s-1" columnas={columnas} onReiniciar={vi.fn()} />, { wrapper: EnvoltorioQuery });

    await usuario.type(screen.getByLabelText('Mínimo válido de edad'), '10');
    expect(screen.getByRole('alert')).toHaveTextContent('Para validar "edad" indicá el mínimo y el máximo.');
    await usuario.type(screen.getByLabelText('Máximo válido de edad'), '5');
    expect(screen.getByRole('alert')).toHaveTextContent('En "edad" el mínimo no puede ser mayor que el máximo.');
    expect(screen.getByRole('button', { name: 'Analizar calidad' })).toBeDisabled();
  });
});
