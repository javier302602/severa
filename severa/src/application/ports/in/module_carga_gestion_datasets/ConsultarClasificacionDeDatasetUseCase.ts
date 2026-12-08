import { CriterioDeClasificacionJSON } from '../../../../domain/shared/value-objects/CriterioDeClasificacion';
import { ClasificacionDelDataset } from '../../../../domain/services/classification/ClasificadorDeRiesgoGenerico';

export interface OpcionesDeClasificacion {
  // Columna numérica para desempatar el ranking; sin ella, orden original.
  desempate?: string;
  // Cuántos puestos del ranking devolver (los conteos cubren todas las filas).
  limite?: number;
}

export interface ColumnaNumericaDisponible {
  nombre: string;
  minimo: number | null;
  maximo: number | null;
}

// RF-139 / RF-69 / RF-70 (camino genérico).
export interface ResultadoDeClasificacion {
  criterio: CriterioDeClasificacionJSON | null;
  columnaClave: string | null;
  columnasNumericas: ColumnaNumericaDisponible[];
  // null sin criterio guardado, o si el guardado es por categorías.
  clasificacion: ClasificacionDelDataset | null;
}

export interface ConsultarClasificacionDeDatasetUseCase {
  ejecutar(datasetId: string, analistaId: string, opciones?: OpcionesDeClasificacion): Promise<ResultadoDeClasificacion>;
}
