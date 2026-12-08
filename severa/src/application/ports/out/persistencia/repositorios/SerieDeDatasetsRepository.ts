// RF-22 (M-03): una serie agrupa las cargas sucesivas de un mismo dataset
// (migración 021). Solo las cargas —los datasets originales— pertenecen a una
// serie; sus versiones procesadas van con ellas.
export interface SerieDeDatasets {
  id: string;
  analistaId: string;
  nombre: string;
  fechaCreacion: Date;
  // Ids de las cargas (originales) de la serie.
  cargas: string[];
}

// Multi-tenancy a nivel de dueño, como el resto de los repositorios: todos los
// métodos reciben analistaId y una serie o carga de otro analista se trata
// como inexistente.
export interface SerieDeDatasetsRepository {
  crear(serie: { id: string; analistaId: string; nombre: string; fechaCreacion: Date }): Promise<void>;
  // Todas las series del analista, con sus cargas.
  listar(analistaId: string): Promise<SerieDeDatasets[]>;
  buscarPorId(id: string, analistaId: string): Promise<SerieDeDatasets | null>;
  // La serie de una carga; null si la carga no existe para ese analista o no
  // es una carga (es una versión procesada).
  serieDeLaCarga(datasetId: string, analistaId: string): Promise<SerieDeDatasets | null>;
  // Pone la carga en la serie. Lanza DatasetGenericoNoEncontradoError si la
  // carga no es una carga de ese analista, y SerieDeDatasetsNoEncontradaError
  // si la serie no es suya.
  asignarCarga(datasetId: string, serieId: string, analistaId: string): Promise<void>;
  // Borra la serie solo si ya no tiene cargas. Devuelve si la borró.
  descartarSiVacia(serieId: string, analistaId: string): Promise<boolean>;
}
