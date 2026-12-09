import { CorreccionesDeTipo } from '../../../../domain/services/variable-detection/DetectorDeTipoDeColumna';
import { TipoDeModelo } from '../../../../domain/services/prediction/ModelosDeRegresion';

// Mejora 4 (Análisis de Datos General) — Fase 3. Forma deliberadamente
// idéntica a ResultadoLecturaGenerica (LectorDatasetGenerico.ts) pero
// definida acá en vez de importada desde infraestructura: un puerto no debe
// depender de un adapter concreto (mismo criterio que el resto de
// application/ports/out — ver VulnerabilidadRepository.ts). Las filas ya
// parseadas quedan en memoria del proceso, no el archivo crudo: evita
// re-leer/re-parsear el Excel/CSV en cada acceso de las Fases 3/4.
export interface DatosDataset {
  columnas: string[];
  filas: Array<Record<string, unknown>>;
  // M-14/M-15, Ronda 2. Id del DatasetGenerico persistido del que salieron
  // estas filas (el original o una versión procesada): es lo que permite que
  // una operación hecha sobre la sesión —corregir un tipo, limpiar— quede
  // guardada y en la bitácora de ese dataset. Opcional porque una sesión
  // puede existir sin dataset persistido detrás (tests, y cualquier sesión
  // creada antes de esta ronda mientras el proceso siga vivo).
  datasetId?: string;
  // RF-111: tipos de variable fijados a mano por el analista. Todos los
  // análisis de la sesión los reciben (ver resolverTipoColumna).
  tiposCorregidos?: CorreccionesDeTipo;
  // M-16 (RF-127 a RF-129): el modelo que eligió el analista y las
  // predicciones que hizo con él, para el informe (secciones 15 y 16). Vive
  // lo que vive la sesión; el modelo se vuelve a ajustar al leerlo.
  prediccion?: PrediccionDeSesion;
}

export interface PrediccionHecha {
  valores: number[];
  yEstimado: number;
  extrapolacion: boolean;
}

export interface PrediccionDeSesion {
  objetivo: string;
  predictoras: string[];
  modelo: TipoDeModelo;
  predicciones: PrediccionHecha[];
}

// `crear` nunca recibe ni expone quién es el dueño de la sesión más allá de
// `analistaId`: es responsabilidad exclusiva de la implementación de este
// puerto verificar que `obtener` solo devuelva datos al mismo analista que
// los creó. El llamador SIEMPRE debe pasar el id que sale del token
// (req.analistaAutenticado.id), nunca uno recibido en el body/query/params
// — ver AnalisisDatasetController.ts.
export interface SesionAnalisisStore {
  crear(analistaId: string, datos: DatosDataset): string;
  // undefined cubre, sin distinguirlos, los tres casos: sesionId
  // inexistente, expirado, o perteneciente a otro analistaId — el llamador
  // los traduce todos al mismo 404 (SesionAnalisisNoEncontradaError), nunca
  // a un 403 que confirmaría que el id existe.
  obtener(analistaId: string, sesionId: string): DatosDataset | undefined;
  // RF-111: reemplaza los tipos corregidos de la sesión. Devuelve false en
  // los mismos tres casos en que `obtener` devuelve undefined. Es lo único de
  // una sesión que se puede cambiar: columnas y filas no tienen forma de
  // modificarse — limpiar un dataset crea una sesión nueva (RF-137).
  actualizarTiposCorregidos(analistaId: string, sesionId: string, tiposCorregidos: CorreccionesDeTipo): boolean;
  // M-16: reemplaza (o con undefined, quita) el modelo elegido y sus
  // predicciones. false en los mismos casos que actualizarTiposCorregidos.
  actualizarPrediccion(analistaId: string, sesionId: string, prediccion: PrediccionDeSesion | undefined): boolean;
}
