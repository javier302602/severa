import { Pool } from 'pg';
import {
  CierreDeImportacion,
  ImportacionDelCatalogo,
  ImportacionDeshecha,
  ImportacionesDelCatalogoRepository
} from '../../../../../application/ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';
import { ImportacionNoEncontradaError } from '../../../../../domain/errors/ImportacionNoEncontradaError';

// RF-22 (migración 022). Los cambios de cada importación los anota
// PostgresVulnerabilidadRepository.guardarLote; acá se abren, cierran,
// listan y deshacen.
export class PostgresImportacionesDelCatalogoRepository implements ImportacionesDelCatalogoRepository {
  constructor(private readonly pool: Pool) {}

  async iniciar(analistaId: string, origen: string, fecha: Date): Promise<number> {
    const result = await this.pool.query('INSERT INTO importaciones_catalogo (analista_id, origen, fecha) VALUES ($1, $2, $3) RETURNING id', [
      analistaId,
      origen,
      fecha
    ]);
    return Number(result.rows[0].id);
  }

  async finalizar(importacionId: number, analistaId: string, maximo: number): Promise<CierreDeImportacion> {
    const conteo = await this.pool.query(
      `SELECT count(*) FILTER (WHERE agregada)::int AS agregadas, count(*) FILTER (WHERE NOT agregada)::int AS actualizadas
         FROM cambios_de_importacion WHERE importacion_id = $1`,
      [importacionId]
    );
    const { agregadas, actualizadas } = conteo.rows[0] as { agregadas: number; actualizadas: number };

    if (agregadas + actualizadas === 0) {
      await this.pool.query('DELETE FROM importaciones_catalogo WHERE id = $1 AND analista_id = $2', [importacionId, analistaId]);
      return { agregadas, actualizadas, sinCambios: true, descartadas: [] };
    }

    // Se quedan las `maximo` más nuevas; el resto (con sus cambios, por
    // cascada) deja de poder deshacerse.
    const descartadas = await this.pool.query(
      `DELETE FROM importaciones_catalogo
        WHERE analista_id = $1
          AND id NOT IN (SELECT id FROM importaciones_catalogo WHERE analista_id = $1 ORDER BY id DESC LIMIT $2)
        RETURNING id, origen, fecha`,
      [analistaId, maximo]
    );
    return {
      agregadas,
      actualizadas,
      sinCambios: false,
      descartadas: descartadas.rows
        .map((row) => ({ id: Number(row.id), origen: String(row.origen), fecha: new Date(row.fecha) }))
        .sort((a, b) => a.id - b.id)
    };
  }

  async listar(analistaId: string): Promise<ImportacionDelCatalogo[]> {
    const result = await this.pool.query(
      `SELECT i.id, i.origen, i.fecha,
              count(c.cve) FILTER (WHERE c.agregada)::int AS agregadas,
              count(c.cve) FILTER (WHERE NOT c.agregada)::int AS actualizadas
         FROM importaciones_catalogo i
         LEFT JOIN cambios_de_importacion c ON c.importacion_id = i.id
        WHERE i.analista_id = $1
        GROUP BY i.id
        ORDER BY i.id DESC`,
      [analistaId]
    );
    return result.rows.map((row) => ({
      id: Number(row.id),
      origen: String(row.origen),
      fecha: new Date(row.fecha),
      agregadas: Number(row.agregadas),
      actualizadas: Number(row.actualizadas)
    }));
  }

  async deshacerDesde(analistaId: string, importacionId: number): Promise<ImportacionDeshecha[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // FOR UPDATE: dos pedidos de deshacer a la vez no deshacen dos veces.
      const aDeshacer = await client.query(
        `SELECT id, origen, fecha FROM importaciones_catalogo
          WHERE analista_id = $1 AND id >= $2
          ORDER BY id DESC
          FOR UPDATE`,
        [analistaId, importacionId]
      );
      if (!aDeshacer.rows.some((row) => Number(row.id) === importacionId)) {
        throw new ImportacionNoEncontradaError();
      }

      const deshechas: ImportacionDeshecha[] = [];
      for (const row of aDeshacer.rows) {
        const id = Number(row.id);
        // Primero se quitan los CVE que agregó; después se devuelven los
        // valores de antes a los que actualizó. Ninguno de los dos toca
        // estado_remediacion ni fecha_remediacion.
        const quitadas = await client.query(
          `DELETE FROM vulnerabilidades v
             USING cambios_de_importacion c
            WHERE c.importacion_id = $1 AND c.agregada AND v.analista_id = $2 AND v.cve = c.cve`,
          [id, analistaId]
        );
        const restauradas = await client.query(
          `UPDATE vulnerabilidades v
              SET software = c.software,
                  cvss_score = c.cvss_score,
                  tipo_vulnerabilidad = c.tipo_vulnerabilidad,
                  acceso_remoto = c.acceso_remoto,
                  dias_para_parche = c.dias_para_parche
             FROM cambios_de_importacion c
            WHERE c.importacion_id = $1 AND NOT c.agregada AND v.analista_id = $2 AND v.cve = c.cve`,
          [id, analistaId]
        );
        await client.query('DELETE FROM importaciones_catalogo WHERE id = $1', [id]);
        deshechas.push({
          id,
          origen: String(row.origen),
          fecha: new Date(row.fecha),
          quitadas: quitadas.rowCount ?? 0,
          restauradas: restauradas.rowCount ?? 0
        });
      }

      await client.query('COMMIT');
      return deshechas;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async olvidarTodas(analistaId: string): Promise<void> {
    await this.pool.query('DELETE FROM importaciones_catalogo WHERE analista_id = $1', [analistaId]);
  }
}
