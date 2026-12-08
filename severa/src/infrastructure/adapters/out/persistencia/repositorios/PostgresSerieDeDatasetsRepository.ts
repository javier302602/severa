import { Pool } from 'pg';
import { SerieDeDatasets, SerieDeDatasetsRepository } from '../../../../../application/ports/out/persistencia/repositorios/SerieDeDatasetsRepository';
import { DatasetGenericoNoEncontradoError } from '../../../../../domain/errors/DatasetGenericoNoEncontradoError';
import { SerieDeDatasetsNoEncontradaError } from '../../../../../domain/errors/SeriesDeDatasetsErrors';

// RF-22 (migración 021). Las cargas de cada serie salen de
// datasets_genericos.serie_id, ordenadas por fecha de carga (la más vieja
// primero): es el orden de la serie.
const SELECT_SERIES = `
  SELECT s.id, s.analista_id, s.nombre, s.fecha_creacion,
         COALESCE(array_agg(d.id ORDER BY d.fecha_carga ASC, d.id ASC) FILTER (WHERE d.id IS NOT NULL), '{}') AS cargas
    FROM series_de_datasets s
    LEFT JOIN datasets_genericos d ON d.serie_id = s.id AND d.analista_id = s.analista_id`;

export class PostgresSerieDeDatasetsRepository implements SerieDeDatasetsRepository {
  constructor(private readonly pool: Pool) {}

  async crear(serie: { id: string; analistaId: string; nombre: string; fechaCreacion: Date }): Promise<void> {
    await this.pool.query('INSERT INTO series_de_datasets (id, analista_id, nombre, fecha_creacion) VALUES ($1, $2, $3, $4)', [
      serie.id,
      serie.analistaId,
      serie.nombre,
      serie.fechaCreacion
    ]);
  }

  async listar(analistaId: string): Promise<SerieDeDatasets[]> {
    const result = await this.pool.query(`${SELECT_SERIES} WHERE s.analista_id = $1 GROUP BY s.id ORDER BY s.fecha_creacion ASC, s.id ASC`, [
      analistaId
    ]);
    return result.rows.map((row) => this.mapRow(row));
  }

  async buscarPorId(id: string, analistaId: string): Promise<SerieDeDatasets | null> {
    const result = await this.pool.query(`${SELECT_SERIES} WHERE s.id = $1 AND s.analista_id = $2 GROUP BY s.id`, [id, analistaId]);
    return result.rows.length > 0 ? this.mapRow(result.rows[0]) : null;
  }

  async serieDeLaCarga(datasetId: string, analistaId: string): Promise<SerieDeDatasets | null> {
    const result = await this.pool.query(
      'SELECT serie_id FROM datasets_genericos WHERE id = $1 AND analista_id = $2 AND dataset_original_id IS NULL',
      [datasetId, analistaId]
    );
    const serieId = result.rows[0]?.serie_id;
    return serieId ? this.buscarPorId(String(serieId), analistaId) : null;
  }

  async asignarCarga(datasetId: string, serieId: string, analistaId: string): Promise<void> {
    const serie = await this.pool.query('SELECT 1 FROM series_de_datasets WHERE id = $1 AND analista_id = $2', [serieId, analistaId]);
    if (serie.rows.length === 0) {
      throw new SerieDeDatasetsNoEncontradaError();
    }
    const result = await this.pool.query(
      'UPDATE datasets_genericos SET serie_id = $1 WHERE id = $2 AND analista_id = $3 AND dataset_original_id IS NULL',
      [serieId, datasetId, analistaId]
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new DatasetGenericoNoEncontradoError();
    }
  }

  async descartarSiVacia(serieId: string, analistaId: string): Promise<boolean> {
    const result = await this.pool.query(
      `DELETE FROM series_de_datasets s
        WHERE s.id = $1 AND s.analista_id = $2
          AND NOT EXISTS (SELECT 1 FROM datasets_genericos d WHERE d.serie_id = s.id)`,
      [serieId, analistaId]
    );
    return (result.rowCount ?? 0) > 0;
  }

  private mapRow(row: Record<string, unknown>): SerieDeDatasets {
    return {
      id: String(row.id),
      analistaId: String(row.analista_id),
      nombre: String(row.nombre),
      fechaCreacion: new Date(row.fecha_creacion as string),
      cargas: (row.cargas as string[]).map(String)
    };
  }
}
