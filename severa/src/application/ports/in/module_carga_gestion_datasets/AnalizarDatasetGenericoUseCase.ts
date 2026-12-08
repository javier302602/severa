import { DiagnosticoDataset } from '../../../../domain/services/data-cleaning/CalidadDeDatosGenerico';
import { ResumenColumna } from '../../../../domain/services/descriptive-statistics/EstadisticasDescriptivasGenerico';
import { SugerenciaDeSerie } from '../../../../domain/services/series-de-datasets/SeriesDeDatasets';

// Cómo se leyó un .csv/.tsv: codificación, separador y convención decimal,
// en palabras para el analista, más las columnas que quedaron como texto por
// ambiguas. null en .xlsx/.xls/.json (no hay nada que decidir).
export interface LecturaDelArchivo {
  codificacion: string;
  separador: string;
  convencionDecimal: string;
  descripcion: string;
  avisos: string[];
}

export interface ResultadoAnalisisDataset {
  diagnostico: DiagnosticoDataset;
  lectura: LecturaDelArchivo | null;
  // RF-112 (M-14): reporte de perfilado consolidado por variable — mismo
  // cálculo que ya usaba GET /analisis-datos/:sesionId/estadisticas-descriptivas
  // (Fase 3), pero acá disponible de una sola vez, en el mismo momento en
  // que se genera `diagnostico`, en vez de requerir una segunda llamada
  // aparte después de subir el archivo.
  perfilVariables: ResumenColumna[];
  sesionId: string;
  // Generalización de M-03: id del DatasetGenerico persistido (tablas
  // datasets_genericos/registros_datasets_genericos), distinto de sesionId
  // (efímero, memoria del proceso, solo para Fase 3/4/5) — ver
  // AnalizarDatasetGenerico.ts. Se mantienen separados a propósito en esta
  // ronda: unificarlos tocaría SesionAnalisisStore, fuera de alcance.
  datasetId: string;
  // RF-22: la serie propia en la que quedó la carga, y la serie existente
  // que más se le parece (null si ninguna), para que el analista confirme si
  // la quiere ahí.
  serie: { serieId: string; nombre: string };
  sugerenciaDeSerie: SugerenciaDeSerie | null;
}

export interface AnalizarDatasetGenericoUseCase {
  // analistaId viene siempre del token (req.analistaAutenticado.id, nunca
  // del body) — Fase 3: la sesión creada queda atada a ese id para que las
  // rutas de estadísticas/análisis univariado puedan verificar dueño.
  // nombreArchivoOriginal: RF-21, se persiste tal cual (saneado) en
  // DatasetGenerico.nombreArchivo.
  ejecutar(rutaArchivo: string, analistaId: string, nombreArchivoOriginal: string): Promise<ResultadoAnalisisDataset>;
}
