import { Pool } from 'pg';
import { PostgresVulnerabilidadRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresVulnerabilidadRepository';
import { PostgresFiltroFavoritoRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresFiltroFavoritoRepository';
import { PostgresEscalaDeClasificacionRepository } from '../../src/infrastructure/adapters/out/persistencia/repositorios/PostgresEscalaDeClasificacionRepository';
import { BuscarConFiltros } from '../../src/application/usecases/module_busqueda_filtros_avanzados/BuscarConFiltros';
import { FiltroFavorito } from '../../src/domain/entities/FiltroFavorito';
import { FiltroVulnerabilidad } from '../../src/domain/shared/value-objects/FiltroVulnerabilidad';
import { Vulnerabilidad } from '../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../src/domain/shared/value-objects/CvssScore';
import { EscalaDeClasificacion } from '../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { PlazosDeRemediacion } from '../../src/domain/shared/value-objects/PlazosDeRemediacion';

// Migración 020 (Paso 2, tanda f), contra PostgreSQL real: sin la columna
// `severidad`, un filtro favorito guardado antes con el vocabulario viejo
// ("Alta", "Crítica") sigue funcionando. Guarda el NOMBRE del nivel (JSONB) y
// la búsqueda lo resuelve con la escala del analista como un rango de
// cvss_score: nunca leyó la columna.
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/severa_dev';
const ANALISTA = 'analista-favoritos-viejos-integration';
const CVES = ['CVE-1997-0072', 'CVE-1997-0087', 'CVE-1997-0095'];

describe('Favoritos con etiquetas viejas, sin la columna severidad (integración real)', () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const vulnerabilidades = new PostgresVulnerabilidadRepository(pool);
  const favoritos = new PostgresFiltroFavoritoRepository(pool);
  const escalas = new PostgresEscalaDeClasificacionRepository(pool);
  const buscar = new BuscarConFiltros(vulnerabilidades, escalas);

  beforeAll(async () => {
    await pool.query('DELETE FROM analistas WHERE id = $1', [ANALISTA]);
    await pool.query(`INSERT INTO analistas (id, nombre, correo, contrasena_hash, rol) VALUES ($1, $1, $2, 'hash', 'analista')`, [
      ANALISTA,
      `${ANALISTA}@severa.local`
    ]);
    await vulnerabilidades.guardarLote(
      [7.2, 8.7, 9.5].map((cvss, i) => new Vulnerabilidad(String(i), new IdentificadorCVE(CVES[i]), new CvssScore(cvss), 'Favoritos').asignarAnalista(ANALISTA))
    );
  });

  afterAll(async () => {
    await pool.query('DELETE FROM vulnerabilidades WHERE analista_id = $1', [ANALISTA]);
    await pool.query('DELETE FROM analistas WHERE id = $1', [ANALISTA]);
    await pool.end();
  });

  afterEach(async () => {
    await escalas.eliminar(ANALISTA);
  });

  async function buscarConElFavorito(etiqueta: string): Promise<string[]> {
    await favoritos.guardar(new FiltroFavorito(`fav-${etiqueta}`, ANALISTA, `Viejo ${etiqueta}`, { severidad: etiqueta }));
    const guardado = (await favoritos.listarPorAnalista(ANALISTA)).find((favorito) => favorito.nombre === `Viejo ${etiqueta}`)!;
    expect(guardado.criterios.severidad).toBe(etiqueta);
    const { vulnerabilidades: encontradas } = await buscar.ejecutar(new FiltroVulnerabilidad(guardado.criterios), ANALISTA);
    return encontradas.map(({ vulnerabilidad }) => vulnerabilidad.cve.valor).sort();
  }

  test('"Alta" y "Crítica" filtran por nivel con la escala CVSS', async () => {
    expect(await buscarConElFavorito('Alta')).toEqual(['CVE-1997-0072', 'CVE-1997-0087']);
    expect(await buscarConElFavorito('Crítica')).toEqual(['CVE-1997-0095']);
  });

  test('con "Crítico desde 8.5" (y plazos propios), el mismo favorito sigue la escala del analista', async () => {
    await escalas.guardar(ANALISTA, {
      escala: EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 }),
      plazos: PlazosDeRemediacion.personalizados({ Crítico: 3, Alto: 15, Moderado: 60, Bajo: 120 })
    });

    expect(await buscarConElFavorito('Alta')).toEqual(['CVE-1997-0072']);
    expect(await buscarConElFavorito('Crítica')).toEqual(['CVE-1997-0087', 'CVE-1997-0095']);
  });
});
