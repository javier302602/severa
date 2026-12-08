import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MisDatasets } from '../../../src/pages/analisis-datos/MisDatasets';
import { analisisDatosService, type ResumenDeCarga, type ResumenDeSerie } from '../../../src/api/analisisDatosService';
import { HttpError } from '../../../src/api/httpClient';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/analisisDatosService', () => ({
  analisisDatosService: { listarSeries: vi.fn(), moverCarga: vi.fn(), eliminarCarga: vi.fn() }
}));

// RF-22 (Paso 3, tanda b): "Mis datasets" agrupado en series de cargas, con
// sus diferencias; mover una carga de serie y borrarla confirmando el nombre.
const carga = (cambios: Partial<ResumenDeCarga>): ResumenDeCarga => ({
  datasetId: 'c1',
  numero: 1,
  nombreArchivo: 'ventas-marzo.csv',
  fechaCarga: '2026-03-01T10:00:00.000Z',
  totalFilas: 40,
  columnas: ['Fecha', 'Ventas', 'Vendedor'],
  versionesProcesadas: 0,
  ultimaVersion: { datasetId: cambios.datasetId ?? 'c1', version: 0, fecha: '2026-03-01T10:00:00.000Z' },
  diferencias: null,
  ...cambios
});

const SERIES: ResumenDeSerie[] = [
  {
    serieId: 's-ventas',
    nombre: 'Ventas mensuales',
    cargas: [
      carga({}),
      carga({
        datasetId: 'c2',
        numero: 2,
        nombreArchivo: 'ventas-abril.csv',
        totalFilas: 50,
        columnas: ['Fecha', 'Ventas', 'Canal'],
        versionesProcesadas: 2,
        ultimaVersion: { datasetId: 'c2-v2', version: 2, fecha: '2026-04-03T10:00:00.000Z' },
        diferencias: { diferenciaDeFilas: 10, columnasAgregadas: ['Canal'], columnasQuitadas: ['Vendedor'], contenido: 'distinto' }
      }),
      carga({
        datasetId: 'c3',
        numero: 3,
        nombreArchivo: 'ventas-abril.csv',
        totalFilas: 50,
        diferencias: { diferenciaDeFilas: 0, columnasAgregadas: [], columnasQuitadas: [], contenido: 'identico' }
      })
    ]
  },
  { serieId: 's-clientes', nombre: 'clientes.csv', cargas: [carga({ datasetId: 'c9', nombreArchivo: 'clientes.csv' })] }
];

function renderizar(onAbrir = vi.fn()) {
  render(<MisDatasets abriendo={false} onAbrir={onAbrir} />, { wrapper: EnvoltorioQuery });
  return onAbrir;
}

describe('MisDatasets — series de cargas (RF-22)', () => {
  beforeEach(() => vi.mocked(analisisDatosService.listarSeries).mockResolvedValue(SERIES));
  afterEach(() => vi.clearAllMocks());

  test('muestra cada serie con sus cargas en orden y lo que cambió respecto de la anterior', async () => {
    renderizar();

    const ventas = await screen.findByRole('article', { name: 'Serie Ventas mensuales' });
    expect(ventas).toHaveTextContent('Ventas mensuales — 3 cargas');
    expect(screen.getByRole('article', { name: 'Serie clientes.csv' })).toHaveTextContent('clientes.csv — 1 carga');
    expect(screen.getByTestId('diferencias-c1')).toHaveTextContent('Primera carga de la serie');
    const segunda = screen.getByTestId('diferencias-c2');
    expect(segunda).toHaveTextContent('+10 fila(s)');
    expect(segunda).toHaveTextContent('Columnas agregadas: Canal');
    expect(segunda).toHaveTextContent('Columnas quitadas: Vendedor');
    expect(segunda).toHaveTextContent('Contenido distinto');
    expect(screen.getByTestId('diferencias-c3')).toHaveTextContent('Mismo archivo que la anterior (contenido idéntico)');
  });

  test('restaurar una carga anterior es abrirla: su original o su última versión, sin tocar las demás', async () => {
    const onAbrir = renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Abrir el original de ventas-marzo.csv (carga 1)' }));
    expect(onAbrir).toHaveBeenLastCalledWith('c1');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir la versión 2 de ventas-abril.csv (carga 2)' }));
    expect(onAbrir).toHaveBeenLastCalledWith('c2-v2');
    expect(analisisDatosService.moverCarga).not.toHaveBeenCalled();
    expect(analisisDatosService.eliminarCarga).not.toHaveBeenCalled();
  });

  test('mover una carga a otra serie existente', async () => {
    vi.mocked(analisisDatosService.moverCarga).mockResolvedValue({
      datasetId: 'c9',
      nombreArchivo: 'clientes.csv',
      serieAnterior: { serieId: 's-clientes', nombre: 'clientes.csv' },
      serieNueva: { serieId: 's-ventas', nombre: 'Ventas mensuales' },
      serieAnteriorDescartada: true,
      huboCambio: true
    });
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Mover clientes.csv (carga 1) a otra serie' }));
    const dialogo = screen.getByRole('dialog', { name: 'Mover «clientes.csv» a otra serie' });
    // Su propia serie no se ofrece como destino.
    const destinos = within(dialogo).getAllByRole('option').map((opcion) => opcion.textContent);
    expect(destinos).toEqual(['Ventas mensuales (3 carga(s))', 'Una serie nueva…']);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Mover' }));

    expect(analisisDatosService.moverCarga).toHaveBeenCalledWith('c9', { serieId: 's-ventas' });
    expect(await screen.findByRole('status')).toHaveTextContent(
      '«clientes.csv» pasó a la serie «Ventas mensuales». La serie «clientes.csv» quedó vacía y se quitó.'
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('mover a una serie nueva pide un nombre', async () => {
    vi.mocked(analisisDatosService.moverCarga).mockResolvedValue({
      datasetId: 'c3',
      nombreArchivo: 'ventas-abril.csv',
      serieAnterior: { serieId: 's-ventas', nombre: 'Ventas mensuales' },
      serieNueva: { serieId: 's-nueva', nombre: 'Abril aparte' },
      serieAnteriorDescartada: false,
      huboCambio: true
    });
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Mover ventas-abril.csv (carga 3) a otra serie' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.selectOptions(within(dialogo).getByLabelText('Serie de destino'), 'nueva');
    const nombre = within(dialogo).getByLabelText('Nombre de la serie nueva');
    await userEvent.clear(nombre);
    expect(within(dialogo).getByRole('button', { name: 'Mover' })).toBeDisabled();
    await userEvent.type(nombre, 'Abril aparte');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Mover' }));

    expect(analisisDatosService.moverCarga).toHaveBeenCalledWith('c3', { nuevaSerie: 'Abril aparte' });
  });

  test('borrar pide escribir el nombre exacto del archivo; hasta entonces el botón está apagado', async () => {
    vi.mocked(analisisDatosService.eliminarCarga).mockResolvedValue({
      datasetId: 'c2',
      nombreArchivo: 'ventas-abril.csv',
      totalFilas: 50,
      versionesProcesadasEliminadas: 2,
      serie: { serieId: 's-ventas', nombre: 'Ventas mensuales' },
      serieDescartada: false
    });
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Borrar ventas-abril.csv (carga 2)' }));
    const dialogo = screen.getByRole('dialog', { name: 'Borrar «ventas-abril.csv»' });
    expect(dialogo).toHaveTextContent('Se borra la carga 2 con todo su árbol de limpieza (2 versión(es) procesada(s)). No se puede deshacer.');
    const confirmar = within(dialogo).getByRole('button', { name: 'Borrar la carga' });
    expect(confirmar).toBeDisabled();

    await userEvent.type(within(dialogo).getByLabelText('Nombre del archivo a borrar'), 'Ventas-abril.csv');
    expect(confirmar).toBeDisabled();
    await userEvent.clear(within(dialogo).getByLabelText('Nombre del archivo a borrar'));
    await userEvent.type(within(dialogo).getByLabelText('Nombre del archivo a borrar'), 'ventas-abril.csv');
    await userEvent.click(confirmar);

    expect(analisisDatosService.eliminarCarga).toHaveBeenCalledWith('c2', 'ventas-abril.csv');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Borraste «ventas-abril.csv» con 2 versión(es) procesada(s). Queda registrado en la auditoría.'
    );
  });

  test('si el backend rechaza el borrado, el mensaje queda en el diálogo y no se cierra', async () => {
    vi.mocked(analisisDatosService.eliminarCarga).mockRejectedValue(new HttpError(404, 'Dataset no encontrado'));
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Borrar clientes.csv (carga 1)' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(within(dialogo).getByLabelText('Nombre del archivo a borrar'), 'clientes.csv');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Borrar la carga' }));

    expect(await within(dialogo).findByText(/Dataset no encontrado/)).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
