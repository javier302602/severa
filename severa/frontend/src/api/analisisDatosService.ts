import { httpClient } from './httpClient';
import type { LecturaDelArchivo } from './datasetService';
import { parametrosDeInforme, type OpcionesDescargaDeInforme } from './formatosDeInforme';

// Mejora 4 (Análisis de Datos General). Contrato verificado contra
// AnalisisDatasetController.ts real — módulo nuevo y separado del resto de
// SEVERA, rutas propias bajo /analisis-datos/..., nunca /dataset/... (ese
// prefijo es del módulo de vulnerabilidades).
export type TipoColumna = 'numerica' | 'categorica' | 'fecha' | 'texto';

// Los 9 tipos de RF-107. `TipoColumna` (arriba) es el resumen de 4 valores
// con el que se calculan los análisis; este es el que ve y corrige el analista.
export type TipoColumnaDetallado =
  | 'numerica_continua'
  | 'numerica_discreta'
  | 'categorica_nominal'
  | 'categorica_ordinal'
  | 'binaria'
  | 'fecha'
  | 'fecha_hora'
  | 'texto_libre'
  | 'identificador';

export type CorreccionesDeTipo = Record<string, TipoColumnaDetallado>;

export interface DiagnosticoColumna {
  nombre: string;
  tipo: TipoColumna;
  valoresFaltantes: number;
  porcentajeFaltante: number;
  valoresUnicos: number;
  valoresInconsistentes: number;
  // RF-107/RF-111. Opcionales: el backend los manda siempre, pero hay pruebas
  // y pantallas que arman un diagnóstico mínimo.
  tipoDetallado?: TipoColumnaDetallado;
  // Lo que dijo la detección automática, aunque el analista lo haya corregido.
  tipoDetectado?: TipoColumnaDetallado;
  tipoCorregidoManualmente?: boolean;
  // RF-118: variaciones de formato dentro de la columna, con la normalización
  // que se propone (nunca se aplica sola).
  formatoFechaInconsistente?: {
    formatosEncontrados: Array<{ formato: 'iso' | 'dia_mes_anio' | 'date_object'; cantidad: number; ejemplo: string }>;
    normalizacionSugerida: string;
  };
  formatoTextoInconsistente?: {
    grupos: Array<{ formaNormalizada: string; variantes: Array<{ valorCrudo: string; cantidad: number }> }>;
  };
}

// RF-114 / RF-116 / RF-117 / RF-23: GET /analisis-datos/:sesionId/calidad
// (AnalisisDatasetCalidadController.ts). Los índices de fila empiezan en 0.
export interface OpcionesDeCalidad {
  umbralFilaIncompleta: number;
  // Vacío: duplicados exactos (todas las columnas).
  columnasClave: string[];
  rangos: Array<{ columna: string; minimo: number; maximo: number }>;
}

export interface ValidacionDeRango {
  columna: string;
  minimo: number;
  maximo: number;
  cantidadFueraDeRango: number;
  filasFueraDeRango: Array<{ indiceFila: number; valor: number }>;
}

export interface ResultadoDeCalidad {
  diagnostico: DiagnosticoDeCalidad;
  filasIncompletas: { umbralPorcentaje: number; filasIncompletas: Array<{ indiceFila: number; porcentajeFaltante: number }> };
  duplicados: {
    columnasClave: string[];
    totalFilasDuplicadas: number;
    grupos: Array<{ valoresClave: Record<string, unknown>; indicesFilas: number[] }>;
  };
  validacionesRango?: ValidacionDeRango[];
}

// El diagnóstico de calidad de un dataset (CalidadDeDatosGenerico).
export interface DiagnosticoDeCalidad {
  totalFilas: number;
  filasDuplicadas: number;
  columnas: DiagnosticoColumna[];
}

// POST /analisis-datos/analizar devuelve el diagnóstico aplanado junto con
// sesionId y datasetId — no un objeto anidado.
export interface DiagnosticoDataset extends DiagnosticoDeCalidad {
  sesionId: string;
  // El dataset guardado al que pertenece la sesión (el original recién
  // cargado). Con él se corrigen tipos, se limpia y se versiona.
  datasetId?: string;
  // Cómo se leyó un .csv/.tsv; null en .xlsx/.xls/.json.
  lectura?: LecturaDelArchivo | null;
  // RF-22: la serie propia en la que quedó la carga, y la serie existente
  // que más se le parece (null si ninguna). La carga no se mueve sola.
  serie?: { serieId: string; nombre: string };
  sugerenciaDeSerie?: SugerenciaDeSerie | null;
}

// RF-22 (M-03): las cargas sucesivas de un mismo dataset forman una serie.
export interface SugerenciaDeSerie {
  serieId: string;
  nombre: string;
  motivo: string;
}

export interface DiferenciasConLaCargaAnterior {
  diferenciaDeFilas: number | null;
  columnasAgregadas: string[];
  columnasQuitadas: string[];
  // 'sin_hash': alguna se cargó antes de que se guardara el hash del archivo.
  contenido: 'identico' | 'distinto' | 'sin_hash';
}

export interface ResumenDeCarga {
  datasetId: string;
  // Su lugar en la serie: 1 = la más vieja.
  numero: number;
  nombreArchivo: string;
  fechaCarga: string;
  totalFilas: number | null;
  columnas: string[];
  versionesProcesadas: number;
  ultimaVersion: { datasetId: string; version: number; fecha: string };
  diferencias: DiferenciasConLaCargaAnterior | null;
}

export interface ResumenDeSerie {
  serieId: string;
  nombre: string;
  // De la más vieja a la más nueva.
  cargas: ResumenDeCarga[];
}

export type DestinoDeCarga = { serieId: string } | { nuevaSerie: string };

export interface ResultadoDeMoverCarga {
  datasetId: string;
  nombreArchivo: string;
  serieAnterior: { serieId: string; nombre: string } | null;
  serieNueva: { serieId: string; nombre: string };
  serieAnteriorDescartada: boolean;
  huboCambio: boolean;
}

export interface ResultadoDeEliminarCarga {
  datasetId: string;
  nombreArchivo: string;
  totalFilas: number | null;
  versionesProcesadasEliminadas: number;
  serie: { serieId: string; nombre: string } | null;
  serieDescartada: boolean;
}

// RF-110: lo que el analista decidió sobre la variable objetivo. El sistema
// solo sugiere; nunca pasa a "confirmada" por su cuenta.
export type DecisionVariableObjetivo =
  | { estado: 'pendiente'; columna: null }
  | { estado: 'rechazada'; columna: null }
  | { estado: 'confirmada'; columna: string };

// Un dataset guardado, abierto en una sesión de análisis. Es lo que devuelven
// POST /analisis-datos/:datasetId/abrir y POST /analisis-datos/:sesionId/limpieza.
export interface DatasetAbierto {
  sesionId: string;
  datasetId: string;
  // El dataset original de la familia (igual a datasetId si este es el original).
  datasetOriginalId: string;
  nombreArchivo: string;
  // 0 = el original, tal como se cargó; 1, 2, 3… = versiones procesadas.
  version: number;
  versionBase: number | null;
  diagnostico: DiagnosticoDeCalidad;
  tiposCorregidos: CorreccionesDeTipo;
  variableObjetivo: DecisionVariableObjetivo;
}

// --- RF-108: serie de tiempo -------------------------------------------------
export type ViabilidadDeSerie = 'directa' | 'requiere_agregacion' | 'no_viable';

export interface EvaluacionDeColumnaTemporal {
  columna: string;
  tipo: 'fecha' | 'fecha_hora';
  valoresValidos: number;
  instantesDistintos: number;
  desde: string | null;
  hasta: string | null;
  viabilidad: ViabilidadDeSerie;
  frecuencia: string | null;
  periodosConDatos: number;
  periodosFaltantes: number;
  cobertura: number;
  motivo: string;
}

export interface EvaluacionDeSerieDeTiempo {
  columnasTemporales: EvaluacionDeColumnaTemporal[];
  esViableComoSerieDeTiempo: boolean;
  columnaSugerida: string | null;
  variablesNumericas: string[];
  resumen: string;
}

// --- RF-110: variable objetivo -----------------------------------------------
export interface CandidataAVariableObjetivo {
  columna: string;
  tipo: TipoColumnaDetallado;
  puntaje: number;
  motivos: string[];
}

export interface EstadoDeVariableObjetivo {
  candidatas: CandidataAVariableObjetivo[];
  nota: string;
  decision: DecisionVariableObjetivo;
  columnasElegibles: string[];
}

export interface ResultadoDefinicionDeVariableObjetivo {
  decision: DecisionVariableObjetivo;
  anterior: DecisionVariableObjetivo;
  huboCambio: boolean;
}

// --- RF-111: corrección de tipo ----------------------------------------------
export interface ResultadoCorreccionDeTipo {
  huboCambio: boolean;
  columna: string;
  tipoAnterior: TipoColumnaDetallado;
  tipoVigente: TipoColumnaDetallado;
  tipoDetectado: TipoColumnaDetallado;
  tiposCorregidos: CorreccionesDeTipo;
  diagnostico: DiagnosticoDeCalidad;
}

// --- RF-120/121: tratamiento de valores faltantes ----------------------------
export type EstrategiaDeFaltantes = 'eliminar_registros' | 'eliminar_columna' | 'imputar';
export type MetodoDeImputacion = 'media' | 'mediana' | 'moda';

export interface OpcionDeTratamiento {
  estrategia: EstrategiaDeFaltantes;
  disponible: boolean;
  metodos: MetodoDeImputacion[];
  motivoNoDisponible?: string;
}

export interface PropuestaDeTratamiento {
  columna: string;
  tipo: TipoColumnaDetallado;
  valoresFaltantes: number;
  porcentajeFaltante: number;
  opciones: OpcionDeTratamiento[];
  recomendacion: { estrategia: EstrategiaDeFaltantes | 'no_tratar'; metodo?: MetodoDeImputacion; motivo: string };
}

export interface PropuestaDeLimpieza {
  totalFilas: number;
  totalColumnas: number;
  propuestas: PropuestaDeTratamiento[];
}

export interface DecisionDeTratamiento {
  columna: string;
  estrategia: EstrategiaDeFaltantes;
  metodo?: MetodoDeImputacion;
}

export interface OperacionDeLimpiezaAplicada {
  operacion: EstrategiaDeFaltantes;
  variable: string;
  registrosAfectados: number;
  metodo: string;
  valorImputado?: number | string | boolean;
  nota?: string;
}

export interface ResumenDeLimpieza {
  filasAntes: number;
  filasDespues: number;
  filasEliminadas: number;
  columnasEliminadas: string[];
  celdasImputadas: number;
  operaciones: OperacionDeLimpiezaAplicada[];
}

export interface ResultadoDeLimpiezaAplicada extends DatasetAbierto {
  versionBase: number;
  resumen: ResumenDeLimpieza;
}

// --- RF-123/136: bitácora y versiones ----------------------------------------
export type OperacionDeBitacora = EstrategiaDeFaltantes | 'corregir_tipo' | 'definir_variable_objetivo' | 'configurar_criterio';

export interface EntradaDeBitacora {
  id: string;
  fecha: string;
  secuencia: number;
  operacion: OperacionDeBitacora;
  variable: string | null;
  registrosAfectados: number;
  metodo: string;
  versionOrigen: number;
  versionResultado: number | null;
  detalle: Record<string, unknown>;
  nombreAnalista: string | null;
}

export interface ResumenDeVersion {
  datasetId: string;
  version: number;
  versionBase: number | null;
  esOriginal: boolean;
  fecha: string;
  totalFilas: number | null;
  totalColumnas: number;
  operaciones: Array<{ operacion: OperacionDeBitacora; variable: string | null; metodo: string; registrosAfectados: number }>;
}

export interface ResumenDeDataset {
  datasetOriginalId: string;
  nombreArchivo: string;
  fechaCarga: string;
  totalFilas: number | null;
  totalColumnas: number;
  versionesProcesadas: number;
  ultimaVersion: { datasetId: string; version: number; fecha: string };
}

export interface ResumenColumnaNumerica {
  tipo: 'numerica';
  nombre: string;
  valoresValidos: number;
  media: number;
  mediana: number;
  moda: number[];
  minimo: number;
  maximo: number;
  q1: number;
  q3: number;
  rango: number;
  varianza: number | null;
  desviacionEstandar: number | null;
}

export interface ResumenColumnaCategorica {
  tipo: 'categorica' | 'texto';
  nombre: string;
  valoresValidos: number;
  valoresUnicos: number;
  masFrecuente: Array<{ valor: string; frecuencia: number }>;
}

export interface ResumenColumnaFecha {
  tipo: 'fecha';
  nombre: string;
  valoresValidos: number;
  minimo: string | null;
  maximo: string | null;
}

export type ResumenColumna = ResumenColumnaNumerica | ResumenColumnaCategorica | ResumenColumnaFecha;

export interface TablaFrecuencia {
  intervalo: string;
  limiteInferior: number;
  limiteSuperior: number;
  marcaDeClase: number;
  frecuenciaAbsoluta: number;
  frecuenciaRelativa: number;
  frecuenciaRelativaPorcentaje: number;
  frecuenciaAcumulada: number;
  frecuenciaRelativaAcumulada: number;
}

export interface AnalisisUnivariadoNumerico {
  tipo: 'numerica';
  nombre: string;
  valoresValidos: number;
  valoresFaltantes: number;
  resumenCincoNumeros: { minimo: number; q1: number; mediana: number; q3: number; maximo: number; media: number };
  moda: number[];
  varianza: number | null;
  desviacionEstandar: number | null;
  coeficienteVariacion: number | null;
  // RF-50: null si algún valor es 0 o negativo.
  mediaGeometrica: number | null;
  mediaArmonica: number | null;
  distribucion: TablaFrecuencia[];
}

export interface AnalisisUnivariadoCategorico {
  tipo: 'categorica' | 'texto';
  nombre: string;
  valoresValidos: number;
  valoresFaltantes: number;
  valoresUnicos: number;
  moda: string[];
  distribucion: Array<{ valor: string; frecuenciaAbsoluta: number; frecuenciaRelativaPorcentaje: number }>;
}

export interface AnalisisUnivariadoFecha {
  tipo: 'fecha';
  nombre: string;
  valoresValidos: number;
  valoresFaltantes: number;
  minimo: string | null;
  maximo: string | null;
  distribucion: Array<{ valor: string; frecuenciaAbsoluta: number; frecuenciaRelativaPorcentaje: number }>;
}

export type AnalisisUnivariado = AnalisisUnivariadoNumerico | AnalisisUnivariadoCategorico | AnalisisUnivariadoFecha;

export interface ColumnaExcluida {
  nombre: string;
  motivo: string;
}

export interface CeldaCorrelacion {
  columna: string;
  valor: number | null;
  motivo?: string;
}

export interface FilaMatrizCorrelacion {
  columna: string;
  correlaciones: CeldaCorrelacion[];
}

export interface MatrizCorrelacion {
  columnas: string[];
  filas: FilaMatrizCorrelacion[];
  columnasExcluidas: ColumnaExcluida[];
}

export interface ValorAtipico {
  filaIndice: number;
  valor: number;
}

export interface OutliersColumna {
  columna: string;
  q1: number;
  q3: number;
  rangoIntercuartilico: number;
  limiteInferior: number;
  limiteSuperior: number;
  cantidadValoresAtipicos: number;
  valoresAtipicos: ValorAtipico[];
}

export interface ResultadoOutliers {
  columnas: OutliersColumna[];
  columnasExcluidas: ColumnaExcluida[];
}


// --- RF-12: plantillas de análisis -------------------------------------------
export interface UmbralDeClasificacion {
  minimo: number;
  etiqueta: string;
}

export interface CriterioDeClasificacion {
  nombreColumna: string;
  tipo: 'numerica' | 'ordinal';
  umbrales?: UmbralDeClasificacion[];
  ordenCategorias?: string[];
}

// RF-139 + RF-69/70 (camino genérico): GET /analisis-datos/:datasetId/clasificacion.
export interface NivelConConteo {
  etiqueta: string;
  desde: number;
  cantidad: number;
}

export interface PuestoDelRanking {
  puesto: number;
  fila: number;
  valor: number;
  nivel: string;
  valorDesempate: number | null;
  valores: Record<string, unknown>;
}

export interface ResultadoDeClasificacion {
  criterio: CriterioDeClasificacion | null;
  columnaClave: string | null;
  columnasNumericas: Array<{ nombre: string; minimo: number | null; maximo: number | null }>;
  // null sin escala numérica guardada.
  clasificacion: { niveles: NivelConConteo[]; sinClasificar: number; total: number; ranking: PuestoDelRanking[] } | null;
}

export interface ConfiguracionDePlantilla {
  tiposCorregidos: CorreccionesDeTipo;
  // Solo una variable objetivo confirmada viaja en la plantilla.
  variableObjetivo: string | null;
  clasificacion: { criterio: CriterioDeClasificacion; columnaClave: string | null } | null;
}

export interface PlantillaDeAnalisis {
  id: string;
  nombre: string;
  fechaCreacion: string;
  configuracion: ConfiguracionDePlantilla;
  // Las columnas que un dataset tiene que tener para poder aplicarla.
  columnas: string[];
}

export type CambioDePlantilla =
  | { tipo: 'tipo_de_variable'; columna: string; tipoActual: TipoColumnaDetallado; tipoNuevo: TipoColumnaDetallado }
  | { tipo: 'variable_objetivo'; columna: string; actual: DecisionVariableObjetivo }
  | {
      tipo: 'criterio_de_clasificacion';
      criterioActual: CriterioDeClasificacion | null;
      criterioNuevo: CriterioDeClasificacion;
      columnaClaveActual: string | null;
      columnaClaveNueva: string | null;
      categoriasSinOrden: string[];
    };

export interface PlanDeAplicacionDePlantilla {
  columnasFaltantes: string[];
  problemas: string[];
  // Solo lo que todavía falta aplicar, en el orden en que se aplica.
  cambios: CambioDePlantilla[];
  yaVigentes: number;
  aplicable: boolean;
}

interface DatosDeLaAplicacion {
  plantilla: { id: string; nombre: string };
  datasetOriginalId: string;
  nombreArchivo: string;
  version: number;
}

export interface VistaPreviaDePlantilla extends DatosDeLaAplicacion {
  plan: PlanDeAplicacionDePlantilla;
  huella: string;
}

export interface ResultadoDeAplicacionDePlantilla extends DatosDeLaAplicacion {
  cambiosAplicados: CambioDePlantilla[];
  tiposCorregidos: CorreccionesDeTipo;
  diagnostico: DiagnosticoDeCalidad;
}

// RF-135 (contrato de AnalisisDatasetAnalizarController.ts). hashOriginal
// null: el dataset se cargó antes de que se guardara el valor de verificación.
export interface ResultadoVerificacionIntegridad {
  coincide: boolean;
  hashActual: string;
  hashOriginal: string | null;
}

export const analisisDatosService = {
  analizar: (archivo: File): Promise<DiagnosticoDataset> => {
    const formData = new FormData();
    formData.append('archivo', archivo);
    return httpClient.postForm('/analisis-datos/analizar', formData);
  },
  obtenerEstadisticasDescriptivas: (sesionId: string): Promise<{ columnas: ResumenColumna[] }> =>
    httpClient.get(`/analisis-datos/${sesionId}/estadisticas-descriptivas`),
  // nombreColumna va codificado: los nombres de columna de un dataset real
  // suelen tener espacios u otros caracteres no válidos en una URL (ver
  // comentario de esta ruta en AnalisisDatasetController.ts).
  obtenerAnalisisUnivariado: (sesionId: string, nombreColumna: string): Promise<AnalisisUnivariado> =>
    httpClient.get(`/analisis-datos/${sesionId}/univariado/${encodeURIComponent(nombreColumna)}`),
  obtenerMatrizCorrelacion: (sesionId: string): Promise<MatrizCorrelacion> =>
    httpClient.get(`/analisis-datos/${sesionId}/correlacion`),
  obtenerOutliers: (sesionId: string): Promise<ResultadoOutliers> => httpClient.get(`/analisis-datos/${sesionId}/outliers`),
  descargarInforme: (sesionId: string, opciones: OpcionesDescargaDeInforme): Promise<Blob> =>
    httpClient.get(`/analisis-datos/${sesionId}/informe`, parametrosDeInforme(opciones)),

  // M-14, Ronda 2.
  evaluarSerieDeTiempo: (sesionId: string): Promise<EvaluacionDeSerieDeTiempo> =>
    httpClient.get(`/analisis-datos/${sesionId}/serie-de-tiempo`),
  obtenerVariableObjetivo: (sesionId: string): Promise<EstadoDeVariableObjetivo> =>
    httpClient.get(`/analisis-datos/${sesionId}/variable-objetivo`),
  // columna = null descarta las sugerencias (el dataset no tiene variable objetivo).
  definirVariableObjetivo: (sesionId: string, columna: string | null): Promise<ResultadoDefinicionDeVariableObjetivo> =>
    httpClient.put(`/analisis-datos/${sesionId}/variable-objetivo`, { columna }),
  // tipo = null vuelve a la detección automática.
  corregirTipoDeVariable: (sesionId: string, columna: string, tipo: TipoColumnaDetallado | null): Promise<ResultadoCorreccionDeTipo> =>
    httpClient.put(`/analisis-datos/${sesionId}/tipo-de-variable`, { columna, tipo }),

  // M-15, Ronda 2. Tres pasos; solo el último guarda algo.
  obtenerPropuestaDeLimpieza: (sesionId: string): Promise<PropuestaDeLimpieza> =>
    httpClient.get(`/analisis-datos/${sesionId}/limpieza/propuesta`),
  previsualizarLimpieza: (sesionId: string, decisiones: DecisionDeTratamiento[]): Promise<ResumenDeLimpieza> =>
    httpClient.post(`/analisis-datos/${sesionId}/limpieza/vista-previa`, { decisiones }),
  // RF-120: el backend no aplica nada si `confirmado` no es exactamente true.
  // Este método lo manda siempre; quien lo llama es responsable de haberle
  // pedido la confirmación al analista (ver LimpiezaSeccion).
  aplicarLimpieza: (sesionId: string, decisiones: DecisionDeTratamiento[]): Promise<ResultadoDeLimpiezaAplicada> =>
    httpClient.post(`/analisis-datos/${sesionId}/limpieza`, { decisiones, confirmado: true }),

  // M-12 (RF-123, RF-136).
  listarDatasets: (): Promise<ResumenDeDataset[]> => httpClient.get('/analisis-datos/datasets'),
  listarVersiones: (datasetId: string): Promise<ResumenDeVersion[]> => httpClient.get(`/analisis-datos/${datasetId}/versiones`),
  abrirDataset: (datasetId: string): Promise<DatasetAbierto> => httpClient.post(`/analisis-datos/${datasetId}/abrir`),
  obtenerBitacora: (datasetId: string): Promise<EntradaDeBitacora[]> => httpClient.get(`/analisis-datos/${datasetId}/bitacora`),
  exportarDataset: (datasetId: string): Promise<Blob> => httpClient.get(`/analisis-datos/${datasetId}/exportar`),
  obtenerCalidad: (sesionId: string, opciones: OpcionesDeCalidad): Promise<ResultadoDeCalidad> =>
    httpClient.get(`/analisis-datos/${sesionId}/calidad`, {
      umbralFilaIncompleta: opciones.umbralFilaIncompleta,
      columnasClave: opciones.columnasClave.length > 0 ? opciones.columnasClave.join(',') : undefined,
      rangos: opciones.rangos.length > 0 ? JSON.stringify(opciones.rangos) : undefined
    }),
  // RF-135: compara el archivo que sube el analista con el valor de
  // verificación (SHA-256) guardado al cargar el original.
  verificarIntegridad: (datasetId: string, archivo: File): Promise<ResultadoVerificacionIntegridad> => {
    const formData = new FormData();
    formData.append('archivo', archivo);
    return httpClient.postForm(`/analisis-datos/${datasetId}/verificar-integridad`, formData);
  },

  obtenerClasificacion: (datasetId: string, desempate: string | null): Promise<ResultadoDeClasificacion> =>
    httpClient.get(`/analisis-datos/${datasetId}/clasificacion`, { desempate: desempate ?? undefined }),
  // Guarda la escala (PATCH que ya usaban las plantillas, RF-12).
  guardarEscalaDeClasificacion: (datasetId: string, nombreColumna: string, umbrales: UmbralDeClasificacion[]): Promise<unknown> =>
    httpClient.patch(`/analisis-datos/${datasetId}/criterio-clasificacion`, { nombreColumna, tipo: 'numerica', umbrales }),

  // RF-22 (M-03): series de cargas. Restaurar una carga anterior es abrirla
  // (abrirDataset).
  listarSeries: (): Promise<ResumenDeSerie[]> => httpClient.get('/analisis-datos/series'),
  moverCarga: (datasetId: string, destino: DestinoDeCarga): Promise<ResultadoDeMoverCarga> =>
    httpClient.put(`/analisis-datos/${datasetId}/serie`, destino),
  // `confirmacion`: el nombre exacto del archivo; el backend no borra nada si no coincide.
  eliminarCarga: (datasetId: string, confirmacion: string): Promise<ResultadoDeEliminarCarga> =>
    httpClient.delete(`/analisis-datos/${datasetId}`, { confirmacion }),

  // RF-12 (M-02): plantillas de análisis.
  listarPlantillas: (): Promise<PlantillaDeAnalisis[]> => httpClient.get('/plantillas-analisis'),
  guardarPlantilla: (sesionId: string, nombre: string): Promise<PlantillaDeAnalisis> =>
    httpClient.post(`/analisis-datos/${sesionId}/plantillas`, { nombre }),
  eliminarPlantilla: (plantillaId: string): Promise<void> => httpClient.delete(`/plantillas-analisis/${plantillaId}`),
  previsualizarPlantilla: (sesionId: string, plantillaId: string): Promise<VistaPreviaDePlantilla> =>
    httpClient.get(`/analisis-datos/${sesionId}/plantillas/${plantillaId}/vista-previa`),
  // Como aplicarLimpieza: manda la confirmación siempre; quien lo llama es
  // responsable de habérsela pedido al analista, mostrándole la vista previa
  // cuya huella manda (ver PlantillasSeccion).
  aplicarPlantilla: (sesionId: string, plantillaId: string, huella: string): Promise<ResultadoDeAplicacionDePlantilla> =>
    httpClient.post(`/analisis-datos/${sesionId}/plantillas/${plantillaId}/aplicar`, { huella, confirmado: true })
};
