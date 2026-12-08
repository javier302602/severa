import { randomUUID } from 'crypto';
import {
  EliminarCargaDeDataset,
  ListarSeriesDeDatasets,
  MoverCargaDeSerie
} from '../../../src/application/usecases/module_carga_gestion_datasets/SeriesDeDatasets';
import { DatasetGenerico, LINAJE_DE_ORIGINAL, VARIABLE_OBJETIVO_PENDIENTE } from '../../../src/domain/entities/DatasetGenerico';
import { RegistroDatasetGenerico } from '../../../src/domain/entities/RegistroDatasetGenerico';
import { DatasetGenericoNoEncontradoError } from '../../../src/domain/errors/DatasetGenericoNoEncontradoError';
import {
  ConfirmacionDeBorradoIncorrectaError,
  OperacionSobreCargaInvalidaError,
  SerieDeDatasetsNoEncontradaError
} from '../../../src/domain/errors/SeriesDeDatasetsErrors';
import { DatasetGenericoRepositoryEnMemoria } from '../../dobles/DatasetGenericoRepositoryEnMemoria';
import { SerieDeDatasetsRepositoryEnMemoria } from '../../dobles/SerieDeDatasetsRepositoryEnMemoria';

// RF-22 (Paso 3, tanda b): series de cargas, mover una carga de serie y
// borrar una carga con su árbol de limpieza.
const A = 'analista-A';
const B = 'analista-B';

function preparar() {
  const datasets = new DatasetGenericoRepositoryEnMemoria();
  const series = new SerieDeDatasetsRepositoryEnMemoria(datasets);

  async function cargar(
    nombre: string,
    opciones: { columnas?: string[]; filas?: number; hash?: string | null; fecha: string; serieId?: string; analista?: string }
  ): Promise<DatasetGenerico> {
    const analista = opciones.analista ?? A;
    const columnas = opciones.columnas ?? ['Fecha', 'Ventas'];
    const totalFilas = opciones.filas ?? 2;
    const carga = new DatasetGenerico(
      randomUUID(), analista, nombre, columnas, 'archivo', null, 0, new Date(opciones.fecha), null, null,
      opciones.hash === undefined ? `hash-${nombre}` : opciones.hash, LINAJE_DE_ORIGINAL, {}, VARIABLE_OBJETIVO_PENDIENTE, totalFilas
    );
    await datasets.guardar(carga);
    await datasets.guardarRegistros(
      Array.from({ length: totalFilas }, (_, posicion) => new RegistroDatasetGenerico(randomUUID(), carga.id, analista, { Fecha: posicion }, carga.fechaCarga, posicion))
    );
    const serieId = opciones.serieId ?? randomUUID();
    if (!opciones.serieId) await series.crear({ id: serieId, analistaId: analista, nombre, fechaCreacion: carga.fechaCarga });
    await series.asignarCarga(carga.id, serieId, analista);
    return carga;
  }

  async function limpiar(carga: DatasetGenerico, base: DatasetGenerico = carga): Promise<DatasetGenerico> {
    return datasets.crearVersionProcesada({
      base,
      columnas: carga.columnas,
      filas: [{ Fecha: 1 }],
      filasDuplicadas: 0,
      tiposCorregidos: {},
      operaciones: [{ operacion: 'eliminar_registros', variable: 'Ventas', registrosAfectados: 1, metodo: 'eliminar' }],
      fecha: new Date(carga.fechaCarga.getTime() + 1000)
    });
  }

  return {
    datasets,
    series,
    cargar,
    limpiar,
    listar: new ListarSeriesDeDatasets(datasets, series),
    mover: new MoverCargaDeSerie(datasets, series),
    eliminar: new EliminarCargaDeDataset(datasets, series)
  };
}

describe('ListarSeriesDeDatasets', () => {
  test('agrupa las cargas por serie, de la más vieja a la más nueva, con las diferencias respecto de la anterior', async () => {
    const { cargar, limpiar, series, listar } = preparar();
    const marzo = await cargar('ventas-marzo.csv', { columnas: ['Fecha', 'Ventas', 'Vendedor'], filas: 40, hash: 'h1', fecha: '2026-03-01T00:00:00Z' });
    const serieDeMarzo = (await series.serieDeLaCarga(marzo.id, A))!.id;
    const abril = await cargar('ventas-abril.csv', { columnas: ['Fecha', 'Ventas', 'Canal'], filas: 50, hash: 'h2', fecha: '2026-04-01T00:00:00Z', serieId: serieDeMarzo });
    const abrilRepetido = await cargar('ventas-abril.csv', { columnas: ['Fecha', 'Ventas', 'Canal'], filas: 50, hash: 'h2', fecha: '2026-04-02T00:00:00Z', serieId: serieDeMarzo });
    const v1 = await limpiar(abril);
    await cargar('clientes.csv', { fecha: '2026-02-01T00:00:00Z' });

    const resultado = await listar.ejecutar(A);

    expect(resultado.map((serie) => serie.nombre)).toEqual(['ventas-marzo.csv', 'clientes.csv']);
    const [ventas] = resultado;
    expect(ventas.cargas.map((carga) => [carga.numero, carga.datasetId])).toEqual([
      [1, marzo.id],
      [2, abril.id],
      [3, abrilRepetido.id]
    ]);
    expect(ventas.cargas[0].diferencias).toBeNull();
    expect(ventas.cargas[1].diferencias).toEqual({
      diferenciaDeFilas: 10,
      columnasAgregadas: ['Canal'],
      columnasQuitadas: ['Vendedor'],
      contenido: 'distinto'
    });
    expect(ventas.cargas[2].diferencias).toEqual({ diferenciaDeFilas: 0, columnasAgregadas: [], columnasQuitadas: [], contenido: 'identico' });
    // Cada carga conserva su propio árbol de limpieza.
    expect(ventas.cargas[1]).toMatchObject({ versionesProcesadas: 1, ultimaVersion: { datasetId: v1.id, version: 1 } });
    expect(ventas.cargas[2]).toMatchObject({ versionesProcesadas: 0, ultimaVersion: { datasetId: abrilRepetido.id, version: 0 } });
  });

  test('una carga sin hash (anterior a RF-135) se compara sin inventar: contenido "sin_hash"', async () => {
    const { cargar, series, listar } = preparar();
    const vieja = await cargar('a.csv', { hash: null, fecha: '2026-01-01T00:00:00Z' });
    await cargar('a.csv', { fecha: '2026-01-02T00:00:00Z', serieId: (await series.serieDeLaCarga(vieja.id, A))!.id });

    expect((await listar.ejecutar(A))[0].cargas[1].diferencias?.contenido).toBe('sin_hash');
  });

  test('solo las series del analista; una carga sin serie (no debería haber) se muestra sola en vez de perderse', async () => {
    const { cargar, datasets, listar } = preparar();
    await cargar('de-B.csv', { fecha: '2026-01-01T00:00:00Z', analista: B });
    const suelta = new DatasetGenerico(
      'suelta', A, 'suelta.csv', ['X'], 'archivo', null, 0, new Date('2026-05-01T00:00:00Z'), null, null, null, LINAJE_DE_ORIGINAL, {}, VARIABLE_OBJETIVO_PENDIENTE, 1
    );
    await datasets.guardar(suelta);

    const resultado = await listar.ejecutar(A);

    expect(resultado).toHaveLength(1);
    expect(resultado[0]).toMatchObject({ serieId: 'sin-serie:suelta', nombre: 'suelta.csv', cargas: [{ datasetId: 'suelta', numero: 1 }] });
  });
});

describe('MoverCargaDeSerie', () => {
  test('confirmar la sugerencia: la carga pasa a la otra serie y su serie propia, vacía, se descarta', async () => {
    const { cargar, series, mover } = preparar();
    const marzo = await cargar('marzo.csv', { fecha: '2026-03-01T00:00:00Z' });
    const abril = await cargar('abril.csv', { fecha: '2026-04-01T00:00:00Z' });
    const serieDeMarzo = (await series.serieDeLaCarga(marzo.id, A))!;
    const serieDeAbril = (await series.serieDeLaCarga(abril.id, A))!;

    const resultado = await mover.ejecutar(A, abril.id, { serieId: serieDeMarzo.id });

    expect(resultado).toEqual({
      datasetId: abril.id,
      nombreArchivo: 'abril.csv',
      serieAnterior: { serieId: serieDeAbril.id, nombre: 'abril.csv' },
      serieNueva: { serieId: serieDeMarzo.id, nombre: 'marzo.csv' },
      serieAnteriorDescartada: true,
      huboCambio: true
    });
    expect((await series.buscarPorId(serieDeMarzo.id, A))?.cargas).toEqual([marzo.id, abril.id]);
    expect(await series.buscarPorId(serieDeAbril.id, A)).toBeNull();
  });

  test('a una serie nueva con nombre; la serie de la que sale, si le quedan cargas, se conserva', async () => {
    const { cargar, series, mover } = preparar();
    const enero = await cargar('enero.csv', { fecha: '2026-01-01T00:00:00Z' });
    const serieId = (await series.serieDeLaCarga(enero.id, A))!.id;
    const febrero = await cargar('febrero.csv', { fecha: '2026-02-01T00:00:00Z', serieId });

    const resultado = await mover.ejecutar(A, febrero.id, { nuevaSerie: '  Encuesta 2026  ' });

    expect(resultado).toMatchObject({ serieNueva: { nombre: 'Encuesta 2026' }, serieAnteriorDescartada: false, huboCambio: true });
    expect((await series.buscarPorId(serieId, A))?.cargas).toEqual([enero.id]);
    expect((await series.buscarPorId(resultado.serieNueva.serieId, A))?.cargas).toEqual([febrero.id]);
  });

  test('a la serie en la que ya está: no cambia nada', async () => {
    const { cargar, series, mover } = preparar();
    const carga = await cargar('a.csv', { fecha: '2026-01-01T00:00:00Z' });
    const serieId = (await series.serieDeLaCarga(carga.id, A))!.id;

    expect(await mover.ejecutar(A, carga.id, { serieId })).toMatchObject({ huboCambio: false, serieAnteriorDescartada: false });
    expect((await series.buscarPorId(serieId, A))?.cargas).toEqual([carga.id]);
  });

  test('una versión procesada no se mueve sola, una serie nueva necesita nombre, y nada de otro analista', async () => {
    const { cargar, limpiar, series, mover } = preparar();
    const carga = await cargar('a.csv', { fecha: '2026-01-01T00:00:00Z' });
    const version = await limpiar(carga);
    const deB = await cargar('b.csv', { fecha: '2026-01-01T00:00:00Z', analista: B });
    const serieDeB = (await series.serieDeLaCarga(deB.id, B))!.id;

    await expect(mover.ejecutar(A, version.id, { nuevaSerie: 'x' })).rejects.toThrow(OperacionSobreCargaInvalidaError);
    await expect(mover.ejecutar(A, carga.id, { nuevaSerie: '   ' })).rejects.toThrow(OperacionSobreCargaInvalidaError);
    await expect(mover.ejecutar(A, carga.id, { serieId: serieDeB })).rejects.toThrow(SerieDeDatasetsNoEncontradaError);
    await expect(mover.ejecutar(A, deB.id, { nuevaSerie: 'robada' })).rejects.toThrow(DatasetGenericoNoEncontradoError);
    expect((await series.serieDeLaCarga(deB.id, B))?.id).toBe(serieDeB);
    expect(await series.listar(A)).toHaveLength(1);
  });
});

describe('EliminarCargaDeDataset', () => {
  test('borra la carga con todo su árbol (versiones, registros, bitácora) y descarta su serie si queda vacía', async () => {
    const { cargar, limpiar, datasets, series, eliminar } = preparar();
    const carga = await cargar('ventas.csv', { filas: 3, fecha: '2026-01-01T00:00:00Z' });
    const v1 = await limpiar(carga);
    await limpiar(carga, v1);
    const serieId = (await series.serieDeLaCarga(carga.id, A))!.id;

    const resultado = await eliminar.ejecutar(A, carga.id, 'ventas.csv');

    expect(resultado).toEqual({
      datasetId: carga.id,
      nombreArchivo: 'ventas.csv',
      totalFilas: 3,
      versionesProcesadasEliminadas: 2,
      serie: { serieId, nombre: 'ventas.csv' },
      serieDescartada: true
    });
    expect(await datasets.listarTodos(A)).toEqual([]);
    expect(datasets.registros).toEqual([]);
    expect(datasets.bitacora).toEqual([]);
    expect(await series.buscarPorId(serieId, A)).toBeNull();
  });

  test('las demás cargas de la serie, y sus árboles, quedan intactas', async () => {
    const { cargar, limpiar, datasets, series, eliminar, listar } = preparar();
    const marzo = await cargar('marzo.csv', { fecha: '2026-03-01T00:00:00Z' });
    const serieId = (await series.serieDeLaCarga(marzo.id, A))!.id;
    const abril = await cargar('abril.csv', { fecha: '2026-04-01T00:00:00Z', serieId });
    const versionDeMarzo = await limpiar(marzo);

    await eliminar.ejecutar(A, abril.id, 'abril.csv');

    expect(await datasets.buscarPorId(versionDeMarzo.id, A)).not.toBeNull();
    expect((await listar.ejecutar(A))[0]).toMatchObject({ serieId, cargas: [{ datasetId: marzo.id, numero: 1, versionesProcesadas: 1 }] });
  });

  test('la confirmación tiene que ser el nombre exacto; si no, no se borra nada', async () => {
    const { cargar, datasets, eliminar } = preparar();
    const carga = await cargar('Ventas Abril.csv', { fecha: '2026-01-01T00:00:00Z' });

    for (const confirmacion of ['', 'ventas abril.csv', 'Ventas Abril.csv ', 'Ventas Abril']) {
      await expect(eliminar.ejecutar(A, carga.id, confirmacion)).rejects.toThrow(ConfirmacionDeBorradoIncorrectaError);
    }
    expect(await datasets.buscarPorId(carga.id, A)).not.toBeNull();
  });

  test('una versión procesada no se borra sola, y un analista solo borra lo suyo (404 igual que si no existiera)', async () => {
    const { cargar, limpiar, datasets, eliminar } = preparar();
    const carga = await cargar('a.csv', { fecha: '2026-01-01T00:00:00Z' });
    const version = await limpiar(carga);

    await expect(eliminar.ejecutar(A, version.id, 'a.csv')).rejects.toThrow(OperacionSobreCargaInvalidaError);
    await expect(eliminar.ejecutar(B, carga.id, 'a.csv')).rejects.toThrow(DatasetGenericoNoEncontradoError);
    await expect(eliminar.ejecutar(A, 'no-existe', 'a.csv')).rejects.toThrow(DatasetGenericoNoEncontradoError);
    expect(await datasets.listarTodos(A)).toHaveLength(2);
  });
});
