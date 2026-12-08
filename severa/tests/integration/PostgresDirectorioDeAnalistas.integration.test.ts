import { Pool } from 'pg';
import { PostgresDirectorioDeAnalistas } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresDirectorioDeAnalistas';

// RF-04: listado de cuentas para la pantalla de administración (migración
// 023, fecha de alta). Corre con `npm run test:integration`.
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/severa_dev';

const NUEVA = 'directorio-integration-nueva';
const VIEJA = 'directorio-integration-vieja';

describe('PostgresDirectorioDeAnalistas — integración real (RF-04)', () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const directorio = new PostgresDirectorioDeAnalistas(pool);

  beforeAll(async () => {
    await pool.query('DELETE FROM analistas WHERE id = ANY($1)', [[NUEVA, VIEJA]]);
    await pool.query(
      `INSERT INTO analistas (id, nombre, correo, contrasena_hash, rol)
       VALUES ($1, 'Zulema Directorio_100%', 'zulema.directorio@severa.local', 'hash', 'administrador'),
              ($2, 'Zoilo Directorio', 'zoilo.directorio@severa.local', 'hash', 'analista')`,
      [NUEVA, VIEJA]
    );
    // Una cuenta de antes de la migración 023: sin fecha de alta.
    await pool.query('UPDATE analistas SET creado_en = NULL WHERE id = $1', [VIEJA]);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM analistas WHERE id = ANY($1)', [[NUEVA, VIEJA]]);
    await pool.end();
  });

  test('las cuentas nuevas toman la fecha de alta sola; las viejas quedan sin dato', async () => {
    const lista = await directorio.listar('directorio');
    const nueva = lista.find((a) => a.id === NUEVA)!;
    const vieja = lista.find((a) => a.id === VIEJA)!;

    expect(nueva).toMatchObject({ nombre: 'Zulema Directorio_100%', correo: 'zulema.directorio@severa.local', rol: 'administrador' });
    expect(nueva.creadoEn).toBeInstanceOf(Date);
    expect(Date.now() - nueva.creadoEn!.getTime()).toBeLessThan(60_000);
    expect(vieja.creadoEn).toBeNull();
  });

  test('busca por nombre o por correo sin distinguir mayúsculas, y los comodines se buscan literales', async () => {
    expect((await directorio.listar('ZOILO')).map((a) => a.id)).toEqual([VIEJA]);
    expect((await directorio.listar('zulema.directorio@')).map((a) => a.id)).toEqual([NUEVA]);
    expect((await directorio.listar('_100%')).map((a) => a.id)).toEqual([NUEVA]);
    expect((await directorio.listar('directorio_1')).map((a) => a.id)).toEqual([NUEVA]);
    expect((await directorio.listar('%')).map((a) => a.id)).toEqual([NUEVA]);
  });
});
