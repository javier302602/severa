import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClasificacionSeccion } from '../../../src/pages/analisis-datos/ClasificacionSeccion';
import { analisisDatosService, type ResultadoDeClasificacion } from '../../../src/api/analisisDatosService';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/analisisDatosService', () => ({
  analisisDatosService: { obtenerClasificacion: vi.fn(), guardarEscalaDeClasificacion: vi.fn() }
}));

const COLUMNAS = [
  { nombre: 'puntaje', minimo: 1, maximo: 9.5 },
  { nombre: 'impacto', minimo: 0, maximo: 5 }
];

const SIN_ESCALA: ResultadoDeClasificacion = { criterio: null, columnaClave: null, columnasNumericas: COLUMNAS, clasificacion: null };

const CON_ESCALA: ResultadoDeClasificacion = {
  criterio: {
    nombreColumna: 'puntaje',
    tipo: 'numerica',
    umbrales: [
      { minimo: 7, etiqueta: 'Alto' },
      { minimo: 1, etiqueta: 'Bajo' }
    ]
  },
  columnaClave: 'activo',
  columnasNumericas: COLUMNAS,
  clasificacion: {
    niveles: [
      { etiqueta: 'Alto', desde: 7, cantidad: 2 },
      { etiqueta: 'Bajo', desde: 1, cantidad: 1 }
    ],
    sinClasificar: 1,
    total: 4,
    ranking: [
      { puesto: 1, fila: 2, valor: 9.5, nivel: 'Alto', valorDesempate: null, valores: { activo: 'Router' } },
      { puesto: 2, fila: 3, valor: 8, nivel: 'Alto', valorDesempate: null, valores: { activo: 'Switch' } },
      { puesto: 3, fila: 1, valor: 3, nivel: 'Bajo', valorDesempate: null, valores: { activo: 'Hub' } }
    ]
  }
};

// RF-139 + RF-69/70 (camino genérico).
describe('ClasificacionSeccion', () => {
  afterEach(() => vi.clearAllMocks());

  test('sin escala propone Bajo, Medio, Alto y Crítico, con el primer corte en el mínimo de la columna, y guarda lo que define el analista', async () => {
    vi.mocked(analisisDatosService.obtenerClasificacion).mockResolvedValue(SIN_ESCALA);
    vi.mocked(analisisDatosService.guardarEscalaDeClasificacion).mockResolvedValue({});
    const usuario = userEvent.setup();
    render(<ClasificacionSeccion datasetId="d-1" />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByLabelText('Nombre del nivel 1')).toHaveValue('Bajo');
    expect(['Medio', 'Alto', 'Crítico'].map((_, i) => (screen.getByLabelText(`Nombre del nivel ${i + 2}`) as HTMLInputElement).value)).toEqual([
      'Medio',
      'Alto',
      'Crítico'
    ]);
    expect(screen.getByLabelText('Desde (nivel 1)')).toHaveValue(1);
    expect(screen.getByLabelText('Desde (nivel 2)')).toHaveValue(null);
    // Los otros cortes los pone el analista: no se puede guardar hasta completarlos.
    expect(screen.getByRole('button', { name: 'Guardar escala' })).toBeDisabled();

    await usuario.type(screen.getByLabelText('Desde (nivel 2)'), '4');
    await usuario.type(screen.getByLabelText('Desde (nivel 3)'), '7');
    await usuario.type(screen.getByLabelText('Desde (nivel 4)'), '9');
    await usuario.click(screen.getByRole('button', { name: 'Guardar escala' }));

    await waitFor(() =>
      expect(analisisDatosService.guardarEscalaDeClasificacion).toHaveBeenCalledWith('d-1', 'puntaje', [
        { minimo: 1, etiqueta: 'Bajo' },
        { minimo: 4, etiqueta: 'Medio' },
        { minimo: 7, etiqueta: 'Alto' },
        { minimo: 9, etiqueta: 'Crítico' }
      ])
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Escala guardada sobre «puntaje».');
  });

  test('con escala guardada muestra las filas por nivel y el ranking de mayor a menor; el desempate se pide al backend', async () => {
    vi.mocked(analisisDatosService.obtenerClasificacion).mockResolvedValue(CON_ESCALA);
    const usuario = userEvent.setup();
    render(<ClasificacionSeccion datasetId="d-1" />, { wrapper: EnvoltorioQuery });

    const niveles = await screen.findByRole('region', { name: /Filas por nivel/ });
    expect(within(niveles).getByText('7 o más')).toBeInTheDocument();
    expect(within(niveles).getByText('1 a menos de 7')).toBeInTheDocument();
    expect(within(niveles).getByText('Sin clasificar')).toBeInTheDocument();
    expect(within(niveles).getByText('50.0 %')).toBeInTheDocument();

    const ranking = screen.getByRole('region', { name: /Ranking por «puntaje»/ });
    const filas = within(ranking).getAllByRole('row').slice(1);
    expect(filas.map((fila) => within(fila).getAllByRole('cell')[2].textContent)).toEqual(['Router', 'Switch', 'Hub']);
    expect(analisisDatosService.obtenerClasificacion).toHaveBeenCalledWith('d-1', null);

    await usuario.selectOptions(within(ranking).getByLabelText('Desempate'), 'impacto');
    await waitFor(() => expect(analisisDatosService.obtenerClasificacion).toHaveBeenCalledWith('d-1', 'impacto'));
    // La columna que clasifica no se ofrece como desempate.
    expect(within(within(ranking).getByLabelText('Desempate')).queryByRole('option', { name: /^puntaje/ })).not.toBeInTheDocument();
  });

  test('la escala guardada se carga para editar, de menor a mayor', async () => {
    vi.mocked(analisisDatosService.obtenerClasificacion).mockResolvedValue(CON_ESCALA);
    render(<ClasificacionSeccion datasetId="d-1" />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByLabelText('Nombre del nivel 1')).toHaveValue('Bajo');
    expect(screen.getByLabelText('Nombre del nivel 2')).toHaveValue('Alto');
    expect(screen.getByLabelText('Desde (nivel 2)')).toHaveValue(7);
  });

  test('sin columnas numéricas lo dice, sin formulario', async () => {
    vi.mocked(analisisDatosService.obtenerClasificacion).mockResolvedValue({ ...SIN_ESCALA, columnasNumericas: [] });
    render(<ClasificacionSeccion datasetId="d-1" />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByText(/no tiene columnas numéricas/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar escala' })).not.toBeInTheDocument();
  });
});
