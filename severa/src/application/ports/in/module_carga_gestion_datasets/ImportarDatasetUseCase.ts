import { FilaImportable, FilaRechazada } from '../../../../infrastructure/adapters/out/dataset/parsers/LectorExcelDataset';
import { LecturaDelArchivo } from './AnalizarDatasetGenericoUseCase';
import { CambiosEnElCatalogo } from './ImportacionesDelCatalogoUseCases';

export interface ResumenImportacion {
  importados: number;
  rechazados: number;
  errores: string[];
  // .xlsx de las filas descartadas (columnas originales + "Motivo del
  // rechazo"), codificado en base64 para viajar dentro del mismo JSON de
  // respuesta — null si no hubo ninguna fila rechazada. Ver
  // construirExcelDeRechazadas (LectorExcelDataset.ts) y
  // MAX_FILAS_RECHAZADAS_PARA_EXCEL: en datasets con muchísimos rechazos,
  // el Excel es una muestra representativa, no necesariamente completa —
  // `rechazados` siempre es el conteo real.
  excelDescartadosBase64: string | null;
  // Solo al importar un .csv/.tsv: codificación, separador y convención
  // decimal con que se leyó, y las columnas que quedaron como texto.
  lectura?: LecturaDelArchivo;
  // RF-22: qué cambió en el catálogo y si la importación se puede deshacer.
  cambiosEnElCatalogo?: CambiosEnElCatalogo;
}

export interface ImportarDatasetUseCase {
  // `origen`: el nombre del archivo, el link o la API de NVD; es lo que se
  // muestra en la lista de importaciones que se pueden deshacer.
  ejecutar(
    resultado: { importables: FilaImportable[]; rechazadas: FilaRechazada[]; errores?: string[] } | undefined,
    analistaId: string,
    origen?: string
  ): Promise<ResumenImportacion>;
}
