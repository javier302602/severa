import { DiferenciasConLaCargaAnterior, SugerenciaDeSerie } from '../../../../domain/services/series-de-datasets/SeriesDeDatasets';

export type { SugerenciaDeSerie };

// RF-22: una carga dentro de su serie. `numero` es su lugar en la serie
// (1 = la más vieja).
export interface ResumenDeCarga {
  datasetId: string;
  numero: number;
  nombreArchivo: string;
  fechaCarga: Date;
  totalFilas: number | null;
  columnas: string[];
  versionesProcesadas: number;
  // La versión más reciente de su árbol de limpieza (la propia carga si no
  // tiene ninguna).
  ultimaVersion: { datasetId: string; version: number; fecha: Date };
  // Respecto de la carga anterior de la serie; null en la primera.
  diferencias: DiferenciasConLaCargaAnterior | null;
}

export interface ResumenDeSerie {
  serieId: string;
  nombre: string;
  // De la más vieja a la más nueva.
  cargas: ResumenDeCarga[];
}

// Las series del analista, la de la carga más reciente primero.
export interface ListarSeriesDeDatasetsUseCase {
  ejecutar(analistaId: string): Promise<ResumenDeSerie[]>;
}

// A dónde mover una carga: a una serie que ya existe, o a una nueva con ese
// nombre.
export type DestinoDeCarga = { serieId: string } | { nuevaSerie: string };

export interface ResultadoDeMoverCarga {
  datasetId: string;
  nombreArchivo: string;
  serieAnterior: { serieId: string; nombre: string } | null;
  serieNueva: { serieId: string; nombre: string };
  // La serie de la que salió quedó vacía y se borró.
  serieAnteriorDescartada: boolean;
  // false si la carga ya estaba en esa serie: no se movió nada.
  huboCambio: boolean;
}

// RF-22 (decisión de Angel): una carga se puede mover de serie; queda en la
// auditoría. Confirmar la sugerencia que se hace al cargar es moverla.
export interface MoverCargaDeSerieUseCase {
  ejecutar(analistaId: string, datasetId: string, destino: DestinoDeCarga): Promise<ResultadoDeMoverCarga>;
}

export interface ResultadoDeEliminarCarga {
  datasetId: string;
  nombreArchivo: string;
  totalFilas: number | null;
  versionesProcesadasEliminadas: number;
  serie: { serieId: string; nombre: string } | null;
  serieDescartada: boolean;
}

// RF-22 (decisión de Angel): borrado manual de una carga con todo su árbol de
// limpieza, confirmando con el nombre exacto del archivo. Un analista solo
// borra lo suyo; la auditoría no se borra.
export interface EliminarCargaDeDatasetUseCase {
  ejecutar(analistaId: string, datasetId: string, confirmacion: string): Promise<ResultadoDeEliminarCarga>;
}
