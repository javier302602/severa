import { SerieDeDatasets, SerieDeDatasetsRepository } from '../../src/application/ports/out/persistencia/repositorios/SerieDeDatasetsRepository';
import { DatasetGenericoRepository } from '../../src/application/ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { DatasetGenericoNoEncontradoError } from '../../src/domain/errors/DatasetGenericoNoEncontradoError';
import { SerieDeDatasetsNoEncontradaError } from '../../src/domain/errors/SeriesDeDatasetsErrors';

// Doble de PostgresSerieDeDatasetsRepository (RF-22). Si recibe el
// repositorio de datasets, comprueba como la base que la carga sea un
// original del analista y ordena las cargas por fecha; si no, acepta
// cualquier id (para los tests que mockean el repositorio de datasets).
export class SerieDeDatasetsRepositoryEnMemoria implements SerieDeDatasetsRepository {
  readonly series = new Map<string, { id: string; analistaId: string; nombre: string; fechaCreacion: Date }>();
  // datasetId → serieId
  readonly cargas = new Map<string, string>();

  constructor(private readonly datasets?: DatasetGenericoRepository) {}

  async crear(serie: { id: string; analistaId: string; nombre: string; fechaCreacion: Date }): Promise<void> {
    if (this.series.has(serie.id)) throw new Error(`serie repetida: ${serie.id}`);
    this.series.set(serie.id, { ...serie });
  }

  async listar(analistaId: string): Promise<SerieDeDatasets[]> {
    const propias = [...this.series.values()]
      .filter((serie) => serie.analistaId === analistaId)
      .sort((a, b) => a.fechaCreacion.getTime() - b.fechaCreacion.getTime());
    return Promise.all(propias.map((serie) => this.conCargas(serie)));
  }

  async buscarPorId(id: string, analistaId: string): Promise<SerieDeDatasets | null> {
    const serie = this.series.get(id);
    return serie && serie.analistaId === analistaId ? this.conCargas(serie) : null;
  }

  async serieDeLaCarga(datasetId: string, analistaId: string): Promise<SerieDeDatasets | null> {
    const serieId = this.cargas.get(datasetId);
    return serieId ? this.buscarPorId(serieId, analistaId) : null;
  }

  async asignarCarga(datasetId: string, serieId: string, analistaId: string): Promise<void> {
    const serie = this.series.get(serieId);
    if (!serie || serie.analistaId !== analistaId) throw new SerieDeDatasetsNoEncontradaError();
    if (this.datasets) {
      const carga = await this.datasets.buscarPorId(datasetId, analistaId);
      if (!carga || !carga.esOriginal) throw new DatasetGenericoNoEncontradoError();
    }
    this.cargas.set(datasetId, serieId);
  }

  async descartarSiVacia(serieId: string, analistaId: string): Promise<boolean> {
    const serie = this.series.get(serieId);
    if (!serie || serie.analistaId !== analistaId) return false;
    if ((await this.idsDeCargas(serieId, analistaId)).length > 0) return false;
    this.series.delete(serieId);
    return true;
  }

  // Una carga borrada del repositorio de datasets deja de contar, como en
  // la base (la fila con su serie_id se fue).
  private async idsDeCargas(serieId: string, analistaId: string): Promise<string[]> {
    const ids = [...this.cargas.entries()].filter(([, serie]) => serie === serieId).map(([datasetId]) => datasetId);
    if (!this.datasets) return ids;
    const vivas = await Promise.all(ids.map(async (id) => ({ id, carga: await this.datasets!.buscarPorId(id, analistaId) })));
    return vivas
      .filter(({ carga }) => carga !== null)
      .sort((a, b) => a.carga!.fechaCarga.getTime() - b.carga!.fechaCarga.getTime() || a.id.localeCompare(b.id))
      .map(({ id }) => id);
  }

  private async conCargas(serie: { id: string; analistaId: string; nombre: string; fechaCreacion: Date }): Promise<SerieDeDatasets> {
    return { ...serie, cargas: await this.idsDeCargas(serie.id, serie.analistaId) };
  }
}
