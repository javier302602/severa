import { Pool } from 'pg';
import { randomUUID } from 'crypto';
import { PostgresDatasetGenericoRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresDatasetGenericoRepository';
import { PostgresSerieDeDatasetsRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresSerieDeDatasetsRepository';
import { PostgresAuditoriaRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresAuditoriaRepository';
import { EliminarCargaDeDataset, ListarSeriesDeDatasets, MoverCargaDeSerie } from '../../src/application/usecases/module_carga_gestion_datasets/SeriesDeDatasets';
import {
  EliminarCargaDeDatasetConAuditoria,
  MoverCargaDeSerieConAuditoria
} from '../../src/application/usecases/module_seguridad_auditoria/decoradores/SeriesDeDatasetsConAuditoria';
import { DatasetGenerico, LINAJE_DE_ORIGINAL, VARIABLE_OBJETIVO_PENDIENTE } from '../../src/domain/entities/DatasetGenerico';
import { RegistroDatasetGenerico } from '../../src/domain/entities/RegistroDatasetGenerico';
import { DatasetGenericoNoEncontradoError } from '../../src/domain/errors/DatasetGenericoNoEncontradoError';
import { SerieDeDatasetsNoEncontradaError } from '../../src/domain/errors/SeriesDeDatasetsErrors';

// RF-22 (migración 021), contra PostgreSQL real: lo que un doble en memoria
// no puede probar — que la base no deje poner una carga en la serie de otro
// analista ni una versión procesada en una serie, que borrar una carga se
// lleve su árbol entero por cascada y deje la auditoría, y que mover una
// carga no choque con la protección de identidad del dataset (RF-137).
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/severa_dev';
const A = 'analista-series-integration-a';
const B = 'analista-series-integration-b';

describe('Series de cargas y borrado de cargas (integración real, migración 021)', () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const datasets = new PostgresDatasetGenericoRepository(pool);
  const series = new PostgresSerieDeDatasetsRepository(pool);
  const auditoria = new PostgresAuditoriaRepository(pool);
  const listar = new ListarSeriesDeDatasets(datasets, series);
  const mover = new MoverCargaDeSerieConAuditoria(new MoverCargaDeSerie(datasets, series), auditoria);
  const eliminar = new EliminarCargaDeDatasetConAuditoria(new EliminarCargaDeDataset(datasets, series), auditoria);

  async function limpiarTodo(): Promise<void> {
    await pool.query('DELETE FROM registros_auditoria WHERE usuario = ANY($1)', [[A, B]]);
    await pool.query('DELETE FROM analistas WHERE id = ANY($1)', [[A, B]]);
  }

  beforeAll(async () => {
    await limpiarTodo();
    for (const id of [A, B]) {
      await pool.query(`INSERT INTO analistas (id, nombre, correo, contrasena_hash, rol) VALUES ($1, $1, $2, 'hash', 'analista')`, [id, `${id}@severa.local`]);
    }
  });

  afterAll(async () => {
    await limpiarTodo();
    await pool.end();
  });

  async function cargar(nombre: string, fecha: string, analista = A, serieId?: string): Promise<{ carga: DatasetGenerico; serieId: string }> {
    const carga = new DatasetGenerico(
      randomUUID(), analista, nombre, ['edad', 'ciudad'], 'archivo', null, 0, new Date(fecha), null, null, `hash-${nombre}`,
      LINAJE_DE_ORIGINAL, {}, VARIABLE_OBJETIVO_PENDIENTE, 2
    );
    await datasets.guardar(carga);
    await datasets.guardarRegistros([0, 1].map((posicion) => new RegistroDatasetGenerico(randomUUID(), carga.id, analista, { edad: posicion }, carga.fechaCarga, posicion)));
    const id = serieId ?? randomUUID();
    if (!serieId) await series.crear({ id, analistaId: analista, nombre, fechaCreacion: carga.fechaCarga });
    await series.asignarCarga(carga.id, id, analista);
    return { carga, serieId: id };
  }

  async function versionProcesada(carga: DatasetGenerico): Promise<DatasetGenerico> {
    return datasets.crearVersionProcesada({
      base: carga,
      columnas: carga.columnas,
      filas: [{ edad: 1, ciudad: 'Lima' }],
      filasDuplicadas: 0,
      tiposCorregidos: {},
      operaciones: [{ operacion: 'eliminar_registros', variable: 'edad', registrosAfectados: 1, metodo: 'eliminar' }],
      fecha: new Date(carga.fechaCarga.getTime() + 1000)
    });
  }

  async function contar(tabla: string, columna: string, valor: string): Promise<number> {
    return (await pool.query(`SELECT count(*)::int AS n FROM ${tabla} WHERE ${columna} = $1`, [valor])).rows[0].n;
  }

  test('mover una carga a otra serie (lo que hace confirmar la sugerencia) pasa por la base y queda auditado', async () => {
    const marzo = await cargar('marzo.csv', '2026-03-01T00:00:00Z');
    const abril = await cargar('abril.csv', '2026-04-01T00:00:00Z');

    const resultado = await mover.ejecutar(A, abril.carga.id, { serieId: marzo.serieId });

    expect(resultado).toMatchObject({ huboCambio: true, serieAnteriorDescartada: true });
    expect((await series.buscarPorId(marzo.serieId, A))?.cargas).toEqual([marzo.carga.id, abril.carga.id]);
    expect(await series.buscarPorId(abril.serieId, A)).toBeNull();
    const [serie] = (await listar.ejecutar(A)).filter((s) => s.serieId === marzo.serieId);
    expect(serie.cargas.map((c) => c.numero)).toEqual([1, 2]);
    expect(serie.cargas[1].diferencias).toEqual({ diferenciaDeFilas: 0, columnasAgregadas: [], columnasQuitadas: [], contenido: 'distinto' });
    const registros = await auditoria.listar({ datasetId: abril.carga.id });
    expect(registros.map((r) => r.accion)).toContain('MoverCargaDeSerie');
  });

  test('la base no deja poner una carga en la serie de otro analista, ni una versión procesada en una serie', async () => {
    const deA = await cargar('a.csv', '2026-01-01T00:00:00Z');
    const deB = await cargar('b.csv', '2026-01-01T00:00:00Z', B);
    const version = await versionProcesada(deA.carga);

    await expect(series.asignarCarga(deA.carga.id, deB.serieId, A)).rejects.toThrow(SerieDeDatasetsNoEncontradaError);
    await expect(series.asignarCarga(version.id, deA.serieId, A)).rejects.toThrow(DatasetGenericoNoEncontradoError);
    // Aunque alguien escriba el UPDATE a mano.
    await expect(pool.query('UPDATE datasets_genericos SET serie_id = $1 WHERE id = $2', [deB.serieId, deA.carga.id])).rejects.toThrow(
      /fk_datasets_genericos_serie/
    );
    await expect(pool.query('UPDATE datasets_genericos SET serie_id = $1 WHERE id = $2', [deA.serieId, version.id])).rejects.toThrow(
      /chk_datasets_genericos_serie_solo_en_originales/
    );
    // Lo que define al dataset sigue protegido (RF-137); serie_id no.
    await expect(pool.query('UPDATE datasets_genericos SET nombre_archivo = $1 WHERE id = $2', ['otro.csv', deA.carga.id])).rejects.toThrow(/RF-137/);
  });

  test('borrar una carga se lleva versiones, registros y bitácora; deja la auditoría y las demás cargas de la serie', async () => {
    const enero = await cargar('enero.csv', '2026-01-01T00:00:00Z');
    const febrero = await cargar('febrero.csv', '2026-02-01T00:00:00Z', A, enero.serieId);
    const versionDeFebrero = await versionProcesada(febrero.carga);
    const versionDeEnero = await versionProcesada(enero.carga);

    const resultado = await eliminar.ejecutar(A, febrero.carga.id, 'febrero.csv');

    expect(resultado).toMatchObject({ versionesProcesadasEliminadas: 1, serieDescartada: false });
    expect(await datasets.buscarPorId(febrero.carga.id, A)).toBeNull();
    expect(await datasets.buscarPorId(versionDeFebrero.id, A)).toBeNull();
    expect(await contar('registros_datasets_genericos', 'dataset_id', febrero.carga.id)).toBe(0);
    expect(await contar('registros_datasets_genericos', 'dataset_id', versionDeFebrero.id)).toBe(0);
    expect(await contar('bitacora_datasets', 'dataset_original_id', febrero.carga.id)).toBe(0);
    // La otra carga de la serie, con su árbol, sigue ahí.
    expect(await datasets.buscarPorId(versionDeEnero.id, A)).not.toBeNull();
    expect((await series.buscarPorId(enero.serieId, A))?.cargas).toEqual([enero.carga.id]);
    // La auditoría no se borra.
    const registros = await auditoria.listar({ datasetId: febrero.carga.id });
    expect(registros.map((r) => r.accion)).toContain('EliminarDatasetGenerico');
  });

  test('borrar la última carga descarta la serie; un analista no borra lo de otro', async () => {
    const sola = await cargar('sola.csv', '2026-01-01T00:00:00Z');
    const deB = await cargar('de-b.csv', '2026-01-01T00:00:00Z', B);

    await expect(eliminar.ejecutar(A, deB.carga.id, 'de-b.csv')).rejects.toThrow(DatasetGenericoNoEncontradoError);
    expect(await datasets.buscarPorId(deB.carga.id, B)).not.toBeNull();

    expect(await eliminar.ejecutar(A, sola.carga.id, 'sola.csv')).toMatchObject({ serieDescartada: true });
    expect(await series.buscarPorId(sola.serieId, A)).toBeNull();
  });

  test('eliminar la cuenta se lleva series y cargas juntas (la clave foránea compuesta no lo traba)', async () => {
    const otro = 'analista-series-integration-c';
    await pool.query(`INSERT INTO analistas (id, nombre, correo, contrasena_hash, rol) VALUES ($1, $1, $2, 'hash', 'analista')`, [otro, `${otro}@severa.local`]);
    const { serieId } = await cargar('c.csv', '2026-01-01T00:00:00Z', otro);

    await pool.query('DELETE FROM analistas WHERE id = $1', [otro]);

    expect(await contar('series_de_datasets', 'id', serieId)).toBe(0);
    expect(await contar('datasets_genericos', 'analista_id', otro)).toBe(0);
  });
});
