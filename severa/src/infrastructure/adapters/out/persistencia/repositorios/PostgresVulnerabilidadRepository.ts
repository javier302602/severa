import { Pool } from 'pg';
import { Vulnerabilidad } from '../../../../../domain/entities/Vulnerabilidad';
import { VulnerabilidadRepository, Paginacion } from '../../../../../application/ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { IdentificadorCVE } from '../../../../../domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../../../domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../../../domain/shared/value-objects/TipoAcceso';
import { EstadoRemediacion, EstadoRemediacionValue } from '../../../../../domain/shared/value-objects/EstadoRemediacion';
import { EscalaDeClasificacion, RangoDeNivel } from '../../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { FiltroVulnerabilidad } from '../../../../../domain/shared/value-objects/FiltroVulnerabilidad';
import {
  VariableNumericaVulnerabilidad,
  VariableCategoricaVulnerabilidad
} from '../../../../../domain/services/classification/VariablesVulnerabilidad';
import { VariableCategoricaAbiertaVulnerabilidad } from '../../../../../domain/services/inferential-statistics/ComparacionPorCategoriasGenerico';

// Multi-tenancy a nivel de dueño (migración 006): TODA consulta/modificación
// de esta tabla lleva WHERE/columna analista_id — no hay ningún método acá
// que devuelva o toque una fila de otro analista. analistaId llega siempre
// como parámetro explícito (nunca se lee de la fila ni se infiere), fiel al
// contrato del puerto (VulnerabilidadRepository.ts).
export class PostgresVulnerabilidadRepository implements VulnerabilidadRepository {
  constructor(private readonly pool: Pool) {}

  // Bug real de Sprint 16: este INSERT insertaba 'N/A' y null hardcodeados
  // para tipo_vulnerabilidad/dias_para_parche en vez de leerlos de la
  // entidad — el dato SÍ llegaba completo hasta acá (LectorExcelDataset →
  // ImportarDataset → Vulnerabilidad los propagan bien), se perdía
  // exclusivamente en este INSERT. Ningún test lo detectó porque todos
  // mockean VulnerabilidadRepository (ver PostgresVulnerabilidadRepository.integration.test.ts,
  // el único que ejecuta este SQL de verdad).
  //
  // ON CONFLICT (analista_id, cve) — antes era solo (cve): con un catálogo
  // global, dos analistas jamás competían por el mismo CVE; ahora el mismo
  // CVE puede existir una vez por analista (migración 006, unicidad
  // compuesta), así que el conflicto también debe ser compuesto — de lo
  // contrario, dos analistas distintos importando el mismo CVE real
  // chocarían contra una restricción que ya no existe en esos términos.
  //
  // Estado y fecha de remediación (Paso 3, RF-22): el INSERT de un CVE nuevo
  // los toma de la entidad, pero el DO UPDATE no los toca. Son decisiones del
  // analista (actualizarEstado), no datos del archivo: antes, volver a
  // importar un CVE ya remediado lo dejaba otra vez "Pendiente" y sin fecha.
  async guardar(vulnerabilidad: Vulnerabilidad): Promise<void> {
    await this.pool.query(
      `INSERT INTO vulnerabilidades (cve, software, cvss_score, tipo_vulnerabilidad, acceso_remoto, dias_para_parche, estado_remediacion, fecha_remediacion, analista_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (analista_id, cve) DO UPDATE SET
         software = EXCLUDED.software,
         cvss_score = EXCLUDED.cvss_score,
         tipo_vulnerabilidad = EXCLUDED.tipo_vulnerabilidad,
         acceso_remoto = EXCLUDED.acceso_remoto,
         dias_para_parche = EXCLUDED.dias_para_parche`,
      [
        vulnerabilidad.cve.valor,
        vulnerabilidad.descripcion,
        vulnerabilidad.cvssScore.valor,
        vulnerabilidad.tipoVulnerabilidad,
        vulnerabilidad.tipoAcceso?.valor === 'Remoto',
        vulnerabilidad.diasParaParche ?? null,
        vulnerabilidad.estadoRemediacion.valor,
        vulnerabilidad.fechaRemediacion ?? null,
        vulnerabilidad.analistaId
      ]
    );
  }

  // Inserción real por lotes (2026-07-17, datasets grandes vía "importar
  // desde link" — ver LectorExcelDataset.leerArchivoCsvEnStreaming /
  // ImportarDataset.ts): UN INSERT multi-VALUES por lote entero, no un
  // round-trip por fila. Con 400.000+ filas, llamar guardar() una por una
  // significaría 400.000 idas y vueltas a la base — acá son ~400-800 (según
  // el tamaño de lote), la diferencia real de rendimiento a este volumen.
  async guardarLote(vulnerabilidades: Vulnerabilidad[], importacionId?: number): Promise<void> {
    if (vulnerabilidades.length === 0) {
      return;
    }
    // Un solo INSERT ... ON CONFLICT no puede afectar la MISMA fila dos
    // veces dentro del mismo statement (Postgres tira "ON CONFLICT DO
    // UPDATE command cannot affect row a second time") — un dataset real
    // puede traer el mismo CVE repetido más de una vez en el mismo lote
    // (fuentes como NVD/EPSS listan duplicados con cierta frecuencia). Se
    // deduplica DENTRO del lote por (analista_id, cve), quedándose con la
    // última aparición — mismo resultado neto que llamar guardar() una vez
    // por fila en orden.
    const unicas = this.ultimaAparicionPorCve(vulnerabilidades);

    if (importacionId === undefined) {
      const upsert = this.upsertDelLote(unicas, 0);
      await this.pool.query(upsert.sql, upsert.valores);
      return;
    }

    const analistas = new Set(unicas.map((vulnerabilidad) => vulnerabilidad.analistaId));
    if (analistas.size !== 1) {
      throw new Error('Un lote de una importación tiene que ser de un solo analista');
    }
    const [analistaId] = analistas;

    // RF-22 (migración 022): lo que cambia se anota en la MISMA sentencia que
    // el upsert (un CTE que modifica datos): es atómica, o quedan los datos y
    // su anotación o ninguno de los dos, y el CTE lee el catálogo como estaba
    // antes del upsert. Una sola ida y vuelta por lote: con una transacción
    // explícita eran cuatro y la importación de 343.441 filas tardaba más del
    // doble. Un CVE que llega con los mismos datos que ya tenía no se anota.
    // Entre lotes de la misma importación, ON CONFLICT DO NOTHING conserva la
    // primera anotación, que es el estado de antes de importar.
    const PARAMETROS_DE_LA_ANOTACION = 8;
    const upsert = this.upsertDelLote(unicas, PARAMETROS_DE_LA_ANOTACION);
    await this.pool.query(
      `WITH anotacion AS (
         INSERT INTO cambios_de_importacion (importacion_id, cve, agregada, software, cvss_score, tipo_vulnerabilidad, acceso_remoto, dias_para_parche)
         SELECT $1, e.cve, v.cve IS NULL, v.software, v.cvss_score, v.tipo_vulnerabilidad, v.acceso_remoto, v.dias_para_parche
           FROM unnest($3::text[], $4::text[], $5::numeric[], $6::text[], $7::boolean[], $8::integer[])
                AS e(cve, software, cvss_score, tipo_vulnerabilidad, acceso_remoto, dias_para_parche)
           -- "v.cve = ANY($3)": que lea solo los CVE del lote por el índice
           -- único (analista_id, cve), no todo el catálogo del analista.
           LEFT JOIN vulnerabilidades v ON v.analista_id = $2 AND v.cve = e.cve AND v.cve = ANY($3::text[])
          WHERE v.cve IS NULL
             OR (v.software, v.cvss_score, v.tipo_vulnerabilidad, v.acceso_remoto, v.dias_para_parche)
                IS DISTINCT FROM (e.software::varchar, e.cvss_score::numeric(3,1), e.tipo_vulnerabilidad::varchar, e.acceso_remoto, e.dias_para_parche)
         ON CONFLICT (importacion_id, cve) DO NOTHING
       )
       ${upsert.sql}`,
      [
        importacionId,
        analistaId,
        unicas.map((vulnerabilidad) => vulnerabilidad.cve.valor),
        unicas.map((vulnerabilidad) => vulnerabilidad.descripcion),
        unicas.map((vulnerabilidad) => vulnerabilidad.cvssScore.valor),
        unicas.map((vulnerabilidad) => vulnerabilidad.tipoVulnerabilidad),
        unicas.map((vulnerabilidad) => vulnerabilidad.tipoAcceso?.valor === 'Remoto'),
        unicas.map((vulnerabilidad) => vulnerabilidad.diasParaParche ?? null),
        ...upsert.valores
      ]
    );
  }

  private ultimaAparicionPorCve(vulnerabilidades: Vulnerabilidad[]): Vulnerabilidad[] {
    const porClave = new Map<string, Vulnerabilidad>();
    for (const vulnerabilidad of vulnerabilidades) {
      porClave.set(`${vulnerabilidad.analistaId}::${vulnerabilidad.cve.valor}`, vulnerabilidad);
    }
    return [...porClave.values()];
  }

  // El INSERT ... ON CONFLICT de un lote ya deduplicado, con los parámetros
  // numerados a partir de `desde + 1` (para poder ir detrás de otros).
  private upsertDelLote(unicas: Vulnerabilidad[], desde: number): { sql: string; valores: unknown[] } {
    const COLUMNAS_POR_FILA = 9;
    const valores: unknown[] = [];
    const placeholders: string[] = [];

    unicas.forEach((vulnerabilidad, indice) => {
      const base = desde + indice * COLUMNAS_POR_FILA;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9})`
      );
      valores.push(
        vulnerabilidad.cve.valor,
        vulnerabilidad.descripcion,
        vulnerabilidad.cvssScore.valor,
        vulnerabilidad.tipoVulnerabilidad,
        vulnerabilidad.tipoAcceso?.valor === 'Remoto',
        vulnerabilidad.diasParaParche ?? null,
        vulnerabilidad.estadoRemediacion.valor,
        vulnerabilidad.fechaRemediacion ?? null,
        vulnerabilidad.analistaId
      );
    });

    return {
      sql: `INSERT INTO vulnerabilidades (cve, software, cvss_score, tipo_vulnerabilidad, acceso_remoto, dias_para_parche, estado_remediacion, fecha_remediacion, analista_id)
       VALUES ${placeholders.join(', ')}
       ON CONFLICT (analista_id, cve) DO UPDATE SET
         software = EXCLUDED.software,
         cvss_score = EXCLUDED.cvss_score,
         tipo_vulnerabilidad = EXCLUDED.tipo_vulnerabilidad,
         acceso_remoto = EXCLUDED.acceso_remoto,
         dias_para_parche = EXCLUDED.dias_para_parche`,
      valores
    };
  }

  // WHERE cve = $1 AND analista_id = $3: sin el segundo filtro, un analista
  // podría marcar como remediado un CVE de otro analista con solo adivinar
  // el identificador (IDOR real) — el UPDATE simplemente no afectaría
  // ninguna fila si el CVE no le pertenece, en vez de tocar la ajena.
  async actualizarEstado(cve: string, estado: EstadoRemediacion, analistaId: string, fechaRemediacion?: Date): Promise<void> {
    await this.pool.query(
      'UPDATE vulnerabilidades SET estado_remediacion = $1, fecha_remediacion = $2 WHERE cve = $3 AND analista_id = $4',
      [estado, fechaRemediacion ?? null, cve, analistaId]
    );
  }

  async contar(analistaId: string): Promise<number> {
    const result = await this.pool.query('SELECT COUNT(*)::int AS total FROM vulnerabilidades WHERE analista_id = $1', [analistaId]);
    return result.rows[0].total;
  }

  async listar(analistaId: string): Promise<Vulnerabilidad[]> {
    const result = await this.pool.query('SELECT * FROM vulnerabilidades WHERE analista_id = $1 ORDER BY id', [analistaId]);
    return result.rows.map((row) => this.mapRow(row));
  }

  async buscarPorCve(cve: string, analistaId: string): Promise<Vulnerabilidad | null> {
    const result = await this.pool.query('SELECT * FROM vulnerabilidades WHERE cve = $1 AND analista_id = $2', [cve, analistaId]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  async filtrarPorRangoCvss(cvssMin: number, cvssMax: number, analistaId: string): Promise<Vulnerabilidad[]> {
    const result = await this.pool.query(
      'SELECT * FROM vulnerabilidades WHERE cvss_score BETWEEN $1 AND $2 AND analista_id = $3 ORDER BY cvss_score DESC',
      [cvssMin, cvssMax, analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  async listarPorTipoAcceso(tipoAcceso: 'Remoto' | 'Local', analistaId: string): Promise<Vulnerabilidad[]> {
    const result = await this.pool.query(
      'SELECT * FROM vulnerabilidades WHERE acceso_remoto = $1 AND analista_id = $2 ORDER BY cvss_score DESC',
      [tipoAcceso === 'Remoto', analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  async listarPorTipoVulnerabilidad(tipoVulnerabilidad: string, analistaId: string): Promise<Vulnerabilidad[]> {
    const result = await this.pool.query(
      'SELECT * FROM vulnerabilidades WHERE tipo_vulnerabilidad ILIKE $1 AND analista_id = $2 ORDER BY cvss_score DESC',
      [tipoVulnerabilidad, analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  // Coincidencia parcial (2026-07-19, bug real reportado: "Apache Log4j" vs
  // "log4j" no comparaban porque antes era ILIKE exacto sin comodines —
  // cualquier variación de mayúsculas/nombre completo vs. parcial hacía que
  // CompararPorSoftware tratara una categoría con datos reales como vacía.
  // Solo afecta esta consulta (usada exclusivamente por CompararPorSoftware,
  // no por buscarConFiltros — ese filtro de "software" en Búsqueda avanzada
  // es intencionalmente de coincidencia exacta, ver su rótulo en la UI).
  async listarPorSoftware(software: string, analistaId: string): Promise<Vulnerabilidad[]> {
    const result = await this.pool.query(
      'SELECT * FROM vulnerabilidades WHERE software ILIKE $1 AND analista_id = $2 ORDER BY cvss_score DESC',
      [`%${software}%`, analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  // Dropdown de "Comparación por software" (2026-07-20): valores reales del
  // catálogo del analista, no una lista adivinada. LIMIT 100 por prolijidad
  // del selector (un dataset con miles de nombres de software distintos no
  // cabe útilmente en un <select>) — no es un límite de seguridad como el de
  // buscarConFiltros, así que no usa el mismo tipo Paginacion.
  async listarSoftwareDisponible(analistaId: string): Promise<string[]> {
    const result = await this.pool.query(
      'SELECT DISTINCT software FROM vulnerabilidades WHERE analista_id = $1 ORDER BY software LIMIT 100',
      [analistaId]
    );
    return result.rows.map((row) => row.software);
  }

  // RF-88: arma el WHERE dinámicamente según qué criterios vengan presentes en
  // el filtro, pero SIEMPRE con parámetros preparados ($1, $2, ...) — nunca se
  // concatena un valor dentro del texto SQL, solo nombres de columna fijos que
  // no dependen de input del usuario. analista_id se agrega SIEMPRE como
  // condición fija (no es un criterio más del FiltroVulnerabilidad que
  // controla el cliente — llega aparte, del token) para que ningún filtro
  // pueda, ni por accidente, devolver resultados de otro analista.
  async buscarConFiltros(
    filtro: FiltroVulnerabilidad,
    analistaId: string,
    escala: EscalaDeClasificacion,
    paginacion?: Paginacion
  ): Promise<Vulnerabilidad[]> {
    const valores: unknown[] = [];
    const condiciones = PostgresVulnerabilidadRepository.condicionesDeFiltro(filtro, analistaId, escala, valores);

    // cve como desempate (2026-07-19): con miles de filas empatadas en el
    // mismo cvss_score (visto en datos reales: 4154 filas en 7.5 dentro de un
    // solo analista), "ORDER BY cvss_score DESC" a secas no es determinista
    // — Postgres puede devolver los empates en distinto orden entre dos
    // ejecuciones, así que páginas consecutivas (LIMIT/OFFSET) pueden
    // solaparse o saltearse filas. cve es único por analista (constraint
    // UNIQUE(analista_id, cve)), así que agregarlo como desempate fija el
    // orden sin cambiar el criterio principal (mayor CVSS primero).
    let sql = `SELECT * FROM vulnerabilidades WHERE ${condiciones.join(' AND ')} ORDER BY cvss_score DESC, cve ASC`;
    if (paginacion) {
      valores.push(paginacion.limite);
      sql += ` LIMIT $${valores.length}`;
      valores.push(paginacion.offset);
      sql += ` OFFSET $${valores.length}`;
    }

    const result = await this.pool.query(sql, valores);
    return result.rows.map((row) => this.mapRow(row));
  }

  // Las condiciones del WHERE de buscarConFiltros, en un solo lugar: lo que
  // pagine o cuente sobre los mismos criterios tiene que usar exactamente
  // estas (hoy el frontend pide la página siguiente con la misma consulta).
  private static condicionesDeFiltro(
    filtro: FiltroVulnerabilidad,
    analistaId: string,
    escala: EscalaDeClasificacion,
    valores: unknown[]
  ): string[] {
    const condiciones: string[] = [];

    valores.push(analistaId);
    condiciones.push(`analista_id = $${valores.length}`);

    if (filtro.cve) {
      valores.push(filtro.cve.valor);
      condiciones.push(`cve = $${valores.length}`);
    }
    if (filtro.cvssMin !== undefined) {
      valores.push(filtro.cvssMin);
      condiciones.push(`cvss_score >= $${valores.length}`);
    }
    if (filtro.cvssMax !== undefined) {
      valores.push(filtro.cvssMax);
      condiciones.push(`cvss_score <= $${valores.length}`);
    }
    // RF-28 / RF-69 (Modo B): el nivel es un rango de cvss_score según la
    // escala del analista, no la columna `severidad` (calculada con CVSS al
    // importar). Usa el índice (analista_id, cvss_score) de la migración 007.
    if (filtro.nivelDeRiesgo) {
      condiciones.push(PostgresVulnerabilidadRepository.condicionDeRango(escala.rango(filtro.nivelDeRiesgo), valores));
    }
    // LIMITACIÓN CONOCIDA (RF-85): se filtra contra fecha_carga (cuándo SEVERA
    // importó el registro), no contra la fecha real de publicación del CVE en
    // NVD — esa fecha no existe en esta tabla (ver el mismo comentario en
    // CriteriosFiltroVulnerabilidad y en estaPlazoExcedido() de
    // MotorDePriorizacion.ts).
    if (filtro.fechaDesde) {
      valores.push(filtro.fechaDesde);
      condiciones.push(`fecha_carga >= $${valores.length}`);
    }
    if (filtro.fechaHasta) {
      valores.push(filtro.fechaHasta);
      condiciones.push(`fecha_carga <= $${valores.length}`);
    }
    if (filtro.componente) {
      // RF-86: filtro.variableComponente ya viene resuelta con su default
      // ('software') desde el constructor de FiltroVulnerabilidad — acá solo
      // se traduce a nombre de columna real, mismo criterio de coincidencia
      // exacta (ILIKE sin comodines) que ya usaba este filtro antes de esta
      // retoma, sin cambiarlo.
      const columnaComponente = PostgresVulnerabilidadRepository.COLUMNA_SQL_COMPONENTE[filtro.variableComponente ?? 'software'];
      valores.push(filtro.componente);
      condiciones.push(`${columnaComponente} ILIKE $${valores.length}`);
    }
    if (filtro.estadoRemediacion) {
      valores.push(filtro.estadoRemediacion);
      condiciones.push(`estado_remediacion = $${valores.length}`);
    }

    return condiciones;
  }

  // El rango de un nivel (EscalaDeClasificacion.rango) como condición SQL:
  // mínimo incluido, `menorQue` excluido. Es la misma regla de corte que
  // EscalaDeClasificacion.clasificar() — lo comprueba
  // tests/integration/BordesDeEscalaDeClasificacion.integration.test.ts.
  private static condicionDeRango(rango: RangoDeNivel, valores: unknown[]): string {
    valores.push(rango.minimo);
    let condicion = `cvss_score >= $${valores.length}`;
    if (rango.menorQue !== null) {
      valores.push(rango.menorQue);
      condicion += ` AND cvss_score < $${valores.length}`;
    }
    return condicion;
  }

  async filtrarPorNivelDeRiesgo(rango: RangoDeNivel, analistaId: string): Promise<Vulnerabilidad[]> {
    const valores: unknown[] = [analistaId];
    const condicion = PostgresVulnerabilidadRepository.condicionDeRango(rango, valores);
    const result = await this.pool.query(
      `SELECT * FROM vulnerabilidades WHERE analista_id = $1 AND ${condicion} ORDER BY cvss_score DESC, cve ASC`,
      valores
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  // "Restablecer mis datos": borra SOLO las vulnerabilidades del analista que
  // la invoca. DELETE en vez de TRUNCATE — TRUNCATE no admite un WHERE (borra
  // la tabla entera) y acá el borrado tiene que ser parcial por diseño.
  async eliminarTodas(analistaId: string): Promise<number> {
    const result = await this.pool.query('DELETE FROM vulnerabilidades WHERE analista_id = $1', [analistaId]);
    return result.rowCount ?? 0;
  }

  private mapRow(row: Record<string, unknown>): Vulnerabilidad {
    return new Vulnerabilidad(
      String(row.id),
      new IdentificadorCVE(String(row.cve)),
      new CvssScore(Number(row.cvss_score)),
      String(row.software),
      new TipoAccesoValue(row.acceso_remoto ? 'Sí' : 'No'),
      row.dias_para_parche === null || row.dias_para_parche === undefined ? undefined : Number(row.dias_para_parche),
      String(row.software),
      String(row.tipo_vulnerabilidad ?? 'N/A'),
      new EstadoRemediacionValue((row.estado_remediacion as EstadoRemediacion) ?? 'Pendiente'),
      row.fecha_carga ? new Date(row.fecha_carga as string) : undefined,
      row.fecha_remediacion ? new Date(row.fecha_remediacion as string) : undefined,
      row.analista_id ? String(row.analista_id) : undefined
    );
  }

  // M-04 (retoma, RF-27/RF-28): variable elegida por el analista para el
  // filtro — Modo A únicamente (sin redefinir umbrales, ver
  // VariablesVulnerabilidad.ts). El mapeo a nombre de columna SQL vive SOLO
  // acá (capa de infraestructura); dominio/aplicación nunca conocen
  // 'cvss_score'/'dias_para_parche' como strings.
  private static readonly COLUMNA_SQL_NUMERICA: Record<VariableNumericaVulnerabilidad, string> = {
    cvssScore: 'cvss_score',
    diasParaParche: 'dias_para_parche'
  };

  // Sin 'severidad': el nivel de riesgo se filtra por rango de cvss_score con
  // la escala del analista (filtrarPorNivelDeRiesgo), nunca contra la columna.
  private static readonly COLUMNA_SQL_CATEGORICA: Record<Exclude<VariableCategoricaVulnerabilidad, 'severidad'>, string> = {
    tipoAcceso: 'acceso_remoto',
    estadoRemediacion: 'estado_remediacion'
  };

  // RF-86 (M-11, retoma): mismo patrón que las dos de arriba, para la
  // variable ABIERTA (M-08) que FiltroVulnerabilidad.componente compara.
  private static readonly COLUMNA_SQL_COMPONENTE: Record<VariableCategoricaAbiertaVulnerabilidad, string> = {
    tipoVulnerabilidad: 'tipo_vulnerabilidad',
    software: 'software'
  };

  async filtrarPorRango(variable: VariableNumericaVulnerabilidad, minimo: number, maximo: number, analistaId: string): Promise<Vulnerabilidad[]> {
    const columna = PostgresVulnerabilidadRepository.COLUMNA_SQL_NUMERICA[variable];
    const result = await this.pool.query(
      `SELECT * FROM vulnerabilidades WHERE ${columna} BETWEEN $1 AND $2 AND analista_id = $3 ORDER BY cvss_score DESC`,
      [minimo, maximo, analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }

  // tipoAcceso es la única variable categórica cuya columna SQL (acceso_remoto)
  // no es del mismo tipo que el `valor` recibido (BOOLEAN vs. 'Remoto'/'Local')
  // — se traduce acá, en el único punto que conoce ambos vocabularios.
  async filtrarPorCategoria(
    variable: Exclude<VariableCategoricaVulnerabilidad, 'severidad'>,
    valor: string,
    analistaId: string
  ): Promise<Vulnerabilidad[]> {
    const columna = PostgresVulnerabilidadRepository.COLUMNA_SQL_CATEGORICA[variable];
    const valorSql = variable === 'tipoAcceso' ? new TipoAccesoValue(valor).valor === 'Remoto' : valor;
    const operador = variable === 'tipoAcceso' ? '=' : 'ILIKE';

    const result = await this.pool.query(
      `SELECT * FROM vulnerabilidades WHERE ${columna} ${operador} $1 AND analista_id = $2 ORDER BY cvss_score DESC`,
      [valorSql, analistaId]
    );
    return result.rows.map((row) => this.mapRow(row));
  }
}
