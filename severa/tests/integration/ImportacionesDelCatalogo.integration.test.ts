import { Pool } from 'pg';
import { PostgresVulnerabilidadRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresVulnerabilidadRepository';
import { PostgresImportacionesDelCatalogoRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresImportacionesDelCatalogoRepository';
import { ImportarDataset } from '../../src/application/usecases/module_carga_gestion_datasets/ImportarDataset';
import { ReiniciarDataset } from '../../src/application/usecases/module_carga_gestion_datasets/ReiniciarDataset';
import {
  DeshacerImportaciones,
  ListarImportacionesDeshacibles
} from '../../src/application/usecases/module_carga_gestion_datasets/ImportacionesDelCatalogo';
import { ImportacionNoEncontradaError } from '../../src/domain/errors/ImportacionNoEncontradaError';
import { Vulnerabilidad } from '../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../src/domain/shared/value-objects/TipoAcceso';

// RF-22 (M-03), migración 022: deshacer importaciones del catálogo contra un
// Postgres real. Lo que se prueba acá es el SQL: qué se anota al importar,
// cómo se deshace, el orden, la retención y la transacción.
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/severa_dev';
const ANALISTA = 'analista-importaciones-deshacibles-it';
const OTRO_ANALISTA = 'analista-importaciones-deshacibles-it-2';

const CVE_A = 'CVE-1998-93001';
const CVE_B = 'CVE-1998-93002';
const CVE_C = 'CVE-1998-93003';

interface Fila {
  cve: string;
  cvss: number;
  software: string;
  acceso?: 'Sí' | 'No';
  dias?: number;
  tipo?: string;
}

function vulnerabilidad({ cve, cvss, software, acceso = 'No', dias = 30, tipo = 'XSS' }: Fila): Vulnerabilidad {
  return new Vulnerabilidad('1', new IdentificadorCVE(cve), new CvssScore(cvss), software, new TipoAccesoValue(acceso), dias, software, tipo);
}

describe('Importaciones deshacibles del catálogo — integración real (RF-22, migración 022)', () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const vulnerabilidades = new PostgresVulnerabilidadRepository(pool);
  const importaciones = new PostgresImportacionesDelCatalogoRepository(pool);
  const importar = new ImportarDataset(vulnerabilidades, importaciones);
  const listar = new ListarImportacionesDeshacibles(importaciones);
  const deshacer = new DeshacerImportaciones(importaciones);

  const importarFilas = (filas: Fila[], origen: string, analistaId = ANALISTA) =>
    importar.ejecutar({ importables: filas.map((f) => ({ vulnerabilidad: vulnerabilidad(f), fuente: origen })), rechazadas: [] }, analistaId, origen);

  async function catalogo(analistaId = ANALISTA) {
    const { rows } = await pool.query(
      `SELECT cve, software, cvss_score::float AS cvss, acceso_remoto, dias_para_parche, tipo_vulnerabilidad, estado_remediacion, fecha_remediacion
         FROM vulnerabilidades WHERE analista_id = $1 ORDER BY cve`,
      [analistaId]
    );
    return rows;
  }

  beforeAll(async () => {
    for (const [id, correo] of [
      [ANALISTA, 'importaciones-it@severa.local'],
      [OTRO_ANALISTA, 'importaciones-it-2@severa.local']
    ]) {
      await pool.query(
        `INSERT INTO analistas (id, nombre, correo, contrasena_hash, rol)
         VALUES ($1, 'Analista importaciones IT', $2, 'hash', 'analista') ON CONFLICT (id) DO NOTHING`,
        [id, correo]
      );
    }
  });

  afterEach(async () => {
    await pool.query('DELETE FROM vulnerabilidades WHERE analista_id = ANY($1)', [[ANALISTA, OTRO_ANALISTA]]);
    await pool.query('DELETE FROM importaciones_catalogo WHERE analista_id = ANY($1)', [[ANALISTA, OTRO_ANALISTA]]);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM analistas WHERE id = ANY($1)', [[ANALISTA, OTRO_ANALISTA]]);
    await pool.end();
  });

  test('anota solo lo que cambió: los CVE nuevos y los valores anteriores de los que actualizó', async () => {
    await importarFilas(
      [
        { cve: CVE_A, cvss: 5.0, software: 'Uno' },
        { cve: CVE_B, cvss: 6.0, software: 'Dos' }
      ],
      'primera.csv'
    );

    const resumen = await importarFilas(
      [
        { cve: CVE_A, cvss: 5.0, software: 'Uno' }, // igual: no se anota
        { cve: CVE_B, cvss: 7.5, software: 'Dos v2', acceso: 'Sí', dias: 10, tipo: 'RCE' }, // cambia
        { cve: CVE_C, cvss: 9.0, software: 'Tres' } // nueva
      ],
      'segunda.csv'
    );

    expect(resumen.cambiosEnElCatalogo).toEqual({
      importacionId: expect.any(Number),
      agregadas: 1,
      actualizadas: 1,
      descartadas: []
    });
    const { rows } = await pool.query(
      `SELECT cve, agregada, software, cvss_score::float AS cvss, acceso_remoto, dias_para_parche, tipo_vulnerabilidad
         FROM cambios_de_importacion WHERE importacion_id = $1 ORDER BY cve`,
      [resumen.cambiosEnElCatalogo!.importacionId]
    );
    expect(rows).toEqual([
      { cve: CVE_B, agregada: false, software: 'Dos', cvss: 6, acceso_remoto: false, dias_para_parche: 30, tipo_vulnerabilidad: 'XSS' },
      { cve: CVE_C, agregada: true, software: null, cvss: null, acceso_remoto: null, dias_para_parche: null, tipo_vulnerabilidad: null }
    ]);
  });

  test('reimportar el mismo archivo no deja registro ni ocupa un lugar de las deshacibles', async () => {
    const filas = [
      { cve: CVE_A, cvss: 5.0, software: 'Uno' },
      { cve: CVE_B, cvss: 6.0, software: 'Dos' }
    ];
    await importarFilas(filas, 'mismo.csv');
    const reimportacion = await importarFilas(filas, 'mismo.csv');

    expect(reimportacion.cambiosEnElCatalogo).toEqual({ importacionId: null, agregadas: 0, actualizadas: 0, descartadas: [] });
    expect((await listar.ejecutar(ANALISTA)).importaciones).toHaveLength(1);
  });

  test('deshacer quita lo agregado y devuelve los valores de antes, conservando el estado y la fecha de remediación', async () => {
    await importarFilas([{ cve: CVE_A, cvss: 5.0, software: 'Uno' }], 'primera.csv');
    const segunda = await importarFilas(
      [
        { cve: CVE_A, cvss: 8.8, software: 'Uno v2' },
        { cve: CVE_B, cvss: 4.0, software: 'Dos' }
      ],
      'segunda.csv'
    );
    const remediadaEl = new Date('2026-12-01T12:00:00Z');
    await vulnerabilidades.actualizarEstado(CVE_A, 'Remediada', ANALISTA, remediadaEl);
    const fechaAntesDeDeshacer = (await catalogo())[0].fecha_remediacion;
    expect(fechaAntesDeDeshacer).not.toBeNull();

    const { deshechas } = await deshacer.ejecutar(ANALISTA, segunda.cambiosEnElCatalogo!.importacionId!);

    expect(deshechas).toEqual([expect.objectContaining({ origen: 'segunda.csv', quitadas: 1, restauradas: 1 })]);
    const filas = await catalogo();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toEqual(
      expect.objectContaining({ cve: CVE_A, software: 'Uno', cvss: 5, estado_remediacion: 'Remediada' })
    );
    expect(filas[0].fecha_remediacion).toEqual(fechaAntesDeDeshacer);
    expect((await listar.ejecutar(ANALISTA)).importaciones.map((i) => i.origen)).toEqual(['primera.csv']);
  });

  test('deshacer una importación deshace también las posteriores, de la más nueva a la más vieja', async () => {
    const primera = await importarFilas([{ cve: CVE_A, cvss: 1.0, software: 'v1' }], 'v1.csv');
    const segunda = await importarFilas([{ cve: CVE_A, cvss: 2.0, software: 'v2' }], 'v2.csv');
    await importarFilas([{ cve: CVE_A, cvss: 3.0, software: 'v3' }, { cve: CVE_B, cvss: 3.0, software: 'v3' }], 'v3.csv');

    const hastaLaSegunda = await deshacer.ejecutar(ANALISTA, segunda.cambiosEnElCatalogo!.importacionId!);
    expect(hastaLaSegunda.deshechas.map((d) => d.origen)).toEqual(['v3.csv', 'v2.csv']);
    expect(await catalogo()).toEqual([expect.objectContaining({ cve: CVE_A, software: 'v1', cvss: 1 })]);

    await deshacer.ejecutar(ANALISTA, primera.cambiosEnElCatalogo!.importacionId!);
    expect(await catalogo()).toEqual([]);
    expect((await listar.ejecutar(ANALISTA)).importaciones).toEqual([]);
  });

  test('el mismo CVE en dos lotes de una importación: se anota el valor de antes de importar', async () => {
    await importarFilas([{ cve: CVE_A, cvss: 1.0, software: 'antes' }], 'base.csv');
    const id = await importaciones.iniciar(ANALISTA, 'dos-lotes.csv', new Date());
    await vulnerabilidades.guardarLote([vulnerabilidad({ cve: CVE_A, cvss: 2.0, software: 'lote 1' }).asignarAnalista(ANALISTA)], id);
    await vulnerabilidades.guardarLote([vulnerabilidad({ cve: CVE_A, cvss: 3.0, software: 'lote 2' }).asignarAnalista(ANALISTA)], id);
    await importaciones.finalizar(id, ANALISTA, 3);

    await deshacer.ejecutar(ANALISTA, id);

    expect(await catalogo()).toEqual([expect.objectContaining({ cve: CVE_A, software: 'antes', cvss: 1 })]);
  });

  test('se conservan las 3 últimas: la cuarta que cambia algo descarta la más vieja', async () => {
    for (const [i, cve] of [CVE_A, CVE_B, CVE_C].entries()) {
      await importarFilas([{ cve, cvss: 5.0, software: 'x' }], `i${i + 1}.csv`);
    }
    expect((await listar.ejecutar(ANALISTA)).alImportarSeDescarta?.origen).toBe('i1.csv');

    const cuarta = await importarFilas([{ cve: CVE_A, cvss: 6.0, software: 'x' }], 'i4.csv');

    expect(cuarta.cambiosEnElCatalogo?.descartadas).toEqual([{ origen: 'i1.csv', fecha: expect.any(Date) }]);
    expect((await listar.ejecutar(ANALISTA)).importaciones.map((i) => i.origen)).toEqual(['i4.csv', 'i3.csv', 'i2.csv']);
    const { rows } = await pool.query(
      'SELECT count(*)::int AS n FROM cambios_de_importacion c JOIN importaciones_catalogo i ON i.id = c.importacion_id WHERE i.analista_id = $1',
      [ANALISTA]
    );
    expect(rows[0].n).toBe(3);
  });

  test('un analista no puede deshacer la importación de otro, ni tocar su catálogo', async () => {
    const ajena = await importarFilas([{ cve: CVE_A, cvss: 5.0, software: 'ajeno' }], 'ajena.csv', OTRO_ANALISTA);
    await importarFilas([{ cve: CVE_A, cvss: 5.0, software: 'propio' }], 'propia.csv');

    await expect(deshacer.ejecutar(ANALISTA, ajena.cambiosEnElCatalogo!.importacionId!)).rejects.toBeInstanceOf(
      ImportacionNoEncontradaError
    );
    expect(await catalogo(OTRO_ANALISTA)).toEqual([expect.objectContaining({ software: 'ajeno' })]);
    expect(await catalogo()).toEqual([expect.objectContaining({ software: 'propio' })]);
  });

  test('una importación ya deshecha no se puede deshacer de nuevo', async () => {
    const importacion = await importarFilas([{ cve: CVE_A, cvss: 5.0, software: 'x' }], 'una.csv');
    const id = importacion.cambiosEnElCatalogo!.importacionId!;
    await deshacer.ejecutar(ANALISTA, id);

    await expect(deshacer.ejecutar(ANALISTA, id)).rejects.toBeInstanceOf(ImportacionNoEncontradaError);
  });

  test('"Restablecer mis datos" borra también lo que se podía deshacer', async () => {
    await importarFilas([{ cve: CVE_A, cvss: 5.0, software: 'x' }], 'una.csv');

    await new ReiniciarDataset(vulnerabilidades, importaciones).ejecutar(ANALISTA);

    expect((await listar.ejecutar(ANALISTA)).importaciones).toEqual([]);
  });

  test('si el guardado de un lote falla, no queda anotado ningún cambio de ese lote', async () => {
    const id = await importaciones.iniciar(ANALISTA, 'falla.csv', new Date());
    // 'software' de 300 caracteres: la anotación del CVE nuevo entra (sus
    // valores anteriores son null), pero el upsert falla por el largo.
    const demasiadoLargo = vulnerabilidad({ cve: CVE_A, cvss: 5.0, software: 'x'.repeat(300) }).asignarAnalista(ANALISTA);

    await expect(vulnerabilidades.guardarLote([demasiadoLargo], id)).rejects.toThrow();

    const { rows } = await pool.query('SELECT count(*)::int AS n FROM cambios_de_importacion WHERE importacion_id = $1', [id]);
    expect(rows[0].n).toBe(0);
    expect(await catalogo()).toEqual([]);
    expect((await importaciones.finalizar(id, ANALISTA, 3)).sinCambios).toBe(true);
  });
});
