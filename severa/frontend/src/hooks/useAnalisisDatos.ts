import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analisisDatosService,
  type DecisionDeTratamiento,
  type DestinoDeCarga,
  type OpcionesDeCalidad,
  type TipoColumnaDetallado,
  type UmbralDeClasificacion
} from '../api/analisisDatosService';
import type { OpcionesDescargaDeInforme } from '../api/formatosDeInforme';
import { prediccionService, type TipoDeModelo } from '../api/prediccionService';

// Mejora 4 (Análisis de Datos General) — Fase 6. sesionId vive en el estado
// del componente (AnalisisDatosPage), no en localStorage ni en la query key
// de forma persistida entre sesiones de navegador: expira a los 30 minutos
// del lado del backend (SesionAnalisisStoreEnMemoria.ts) y no tiene sentido
// sobrevivir a un refresh de la página.
// Lo guardado (datasets, versiones, bitácora) no cuelga de una sesión: vive
// bajo otra clave, para que cerrar o reemplazar la sesión no lo descarte.
// RF-22: la lista de lo guardado son las series de cargas (cada carga con
// sus versiones). Se invalida al cargar, limpiar, mover y borrar.
const CLAVE_SERIES = ['analisis-datos-guardados', 'series'] as const;
const CLAVE_VERSIONES = ['analisis-datos-guardados', 'versiones'] as const;
const CLAVE_BITACORAS = ['analisis-datos-guardados', 'bitacora'] as const;

export function useAnalizarDataset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (archivo: File) => analisisDatosService.analizar(archivo),
    // El archivo recién analizado queda guardado: aparece en "Mis datasets".
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CLAVE_SERIES });
    }
  });
}

export function useEstadisticasDescriptivas(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'estadisticas-descriptivas'],
    queryFn: () => analisisDatosService.obtenerEstadisticasDescriptivas(sesionId!),
    enabled: sesionId !== null
  });
}

export function useAnalisisUnivariado(sesionId: string | null, columna: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'univariado', columna],
    queryFn: () => analisisDatosService.obtenerAnalisisUnivariado(sesionId!, columna!),
    enabled: sesionId !== null && columna !== null
  });
}

export function useMatrizCorrelacion(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'correlacion'],
    queryFn: () => analisisDatosService.obtenerMatrizCorrelacion(sesionId!),
    enabled: sesionId !== null
  });
}

export function useOutliersDataset(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'outliers'],
    queryFn: () => analisisDatosService.obtenerOutliers(sesionId!),
    enabled: sesionId !== null
  });
}

export function useDescargarInformeDataset() {
  return useMutation({
    mutationFn: ({ sesionId, opciones }: { sesionId: string; opciones: OpcionesDescargaDeInforme }) =>
      analisisDatosService.descargarInforme(sesionId, opciones)
  });
}

// --- M-14 Ronda 2 -------------------------------------------------------------

export function useSerieDeTiempo(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'serie-de-tiempo'],
    queryFn: () => analisisDatosService.evaluarSerieDeTiempo(sesionId!),
    enabled: sesionId !== null
  });
}

export function useVariableObjetivo(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'variable-objetivo'],
    queryFn: () => analisisDatosService.obtenerVariableObjetivo(sesionId!),
    enabled: sesionId !== null
  });
}

export function useDefinirVariableObjetivo(sesionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (columna: string | null) => analisisDatosService.definirVariableObjetivo(sesionId, columna),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['analisis-datos', sesionId, 'variable-objetivo'] });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
    }
  });
}

// RF-111: "el sistema recalcula los análisis dependientes". Todos los análisis
// de la sesión cuelgan de la clave ['analisis-datos', sesionId]: al cambiar un
// tipo se invalidan todos de una vez y cada pestaña vuelve a pedir el suyo.
export function useCorregirTipoDeVariable(sesionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ columna, tipo }: { columna: string; tipo: TipoColumnaDetallado | null }) =>
      analisisDatosService.corregirTipoDeVariable(sesionId, columna, tipo),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['analisis-datos', sesionId] });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
    }
  });
}

// --- M-15 Ronda 2 -------------------------------------------------------------

export function usePropuestaDeLimpieza(sesionId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'limpieza-propuesta'],
    queryFn: () => analisisDatosService.obtenerPropuestaDeLimpieza(sesionId!),
    enabled: sesionId !== null
  });
}

export function usePrevisualizarLimpieza(sesionId: string) {
  return useMutation({
    mutationFn: (decisiones: DecisionDeTratamiento[]) => analisisDatosService.previsualizarLimpieza(sesionId, decisiones)
  });
}

export function useAplicarLimpieza(sesionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (decisiones: DecisionDeTratamiento[]) => analisisDatosService.aplicarLimpieza(sesionId, decisiones),
    onSuccess: () => {
      // Hay una versión nueva, entradas nuevas en la bitácora y una
      // notificación de resumen (RF-122) esperando en la campanita.
      void queryClient.invalidateQueries({ queryKey: CLAVE_SERIES });
      void queryClient.invalidateQueries({ queryKey: CLAVE_VERSIONES });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
      void queryClient.invalidateQueries({ queryKey: ['notificaciones'] });
    }
  });
}

// --- M-12: versiones y bitácora -----------------------------------------------

export function useSeriesDeDatasets() {
  return useQuery({ queryKey: CLAVE_SERIES, queryFn: analisisDatosService.listarSeries });
}

// RF-22: mover una carga de serie (también: confirmar la sugerencia al cargar).
export function useMoverCarga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ datasetId, destino }: { datasetId: string; destino: DestinoDeCarga }) => analisisDatosService.moverCarga(datasetId, destino),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CLAVE_SERIES });
    }
  });
}

// RF-22: borrar una carga con todo su árbol de limpieza.
export function useEliminarCarga() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ datasetId, confirmacion }: { datasetId: string; confirmacion: string }) =>
      analisisDatosService.eliminarCarga(datasetId, confirmacion),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CLAVE_SERIES });
      void queryClient.invalidateQueries({ queryKey: CLAVE_VERSIONES });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
    }
  });
}

export function useVersionesDeDataset(datasetId: string | null) {
  return useQuery({
    queryKey: [...CLAVE_VERSIONES, datasetId],
    queryFn: () => analisisDatosService.listarVersiones(datasetId!),
    enabled: datasetId !== null
  });
}

export function useBitacoraDeDataset(datasetId: string | null) {
  return useQuery({
    queryKey: [...CLAVE_BITACORAS, datasetId],
    queryFn: () => analisisDatosService.obtenerBitacora(datasetId!),
    enabled: datasetId !== null
  });
}

export function useAbrirDataset() {
  return useMutation({ mutationFn: (datasetId: string) => analisisDatosService.abrirDataset(datasetId) });
}

export function useExportarDataset() {
  return useMutation({ mutationFn: (datasetId: string) => analisisDatosService.exportarDataset(datasetId) });
}

// --- RF-12: plantillas de análisis --------------------------------------------

// Las plantillas son del analista, no de un dataset ni de una sesión.
const CLAVE_PLANTILLAS = ['plantillas-analisis'] as const;

export function usePlantillas() {
  return useQuery({ queryKey: CLAVE_PLANTILLAS, queryFn: analisisDatosService.listarPlantillas });
}

export function useGuardarPlantilla(sesionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nombre: string) => analisisDatosService.guardarPlantilla(sesionId, nombre),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CLAVE_PLANTILLAS });
    }
  });
}

export function useEliminarPlantilla() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plantillaId: string) => analisisDatosService.eliminarPlantilla(plantillaId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CLAVE_PLANTILLAS });
    }
  });
}

// Cuelga de la sesión: corregir un tipo o aplicar la plantilla la invalida, y
// la vista previa se vuelve a pedir mostrando solo lo que todavía falta.
export function useVistaPreviaDePlantilla(sesionId: string, plantillaId: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'plantilla-vista-previa', plantillaId],
    queryFn: () => analisisDatosService.previsualizarPlantilla(sesionId, plantillaId!),
    enabled: plantillaId !== null
  });
}

// Aplicar cambia tipos, variable objetivo y criterio: se recalculan todos los
// análisis de la sesión (igual que al corregir un tipo a mano, RF-111) y la
// bitácora tiene entradas nuevas. Si falla (por ejemplo, la vista previa ya
// no era la vigente), también se invalida la sesión: la vista previa se
// vuelve a pedir y muestra lo que de verdad falta.
export function useAplicarPlantilla(sesionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ plantillaId, huella }: { plantillaId: string; huella: string }) =>
      analisisDatosService.aplicarPlantilla(sesionId, plantillaId, huella),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['analisis-datos', sesionId] });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
    }
  });
}

// RF-135: comprobar que el archivo original no cambió.
export function useVerificarIntegridad() {
  return useMutation({
    mutationFn: ({ datasetId, archivo }: { datasetId: string; archivo: File }) => analisisDatosService.verificarIntegridad(datasetId, archivo)
  });
}

// RF-114 / RF-116 / RF-117 / RF-23: calidad con los parámetros que eligió el
// analista. Solo detecta y marca: no cambia el dataset.
export function useCalidadDataset(sesionId: string, opciones: OpcionesDeCalidad) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'calidad', opciones],
    queryFn: () => analisisDatosService.obtenerCalidad(sesionId, opciones)
  });
}

// RF-139 + RF-69/70 (camino genérico). El desempate no se guarda: es parte de
// la consulta.
export function useClasificacionDataset(datasetId: string, desempate: string | null) {
  return useQuery({
    queryKey: ['analisis-datos-guardados', datasetId, 'clasificacion', desempate],
    queryFn: () => analisisDatosService.obtenerClasificacion(datasetId, desempate),
    placeholderData: keepPreviousData
  });
}

export function useGuardarEscalaDeClasificacion(datasetId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ columna, umbrales }: { columna: string; umbrales: UmbralDeClasificacion[] }) =>
      analisisDatosService.guardarEscalaDeClasificacion(datasetId, columna, umbrales),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['analisis-datos-guardados', datasetId, 'clasificacion'] });
      void queryClient.invalidateQueries({ queryKey: CLAVE_BITACORAS });
    }
  });
}

// M-16 (RF-124 a RF-129).
export function useAptitudParaPrediccion(sesionId: string, objetivo: string | null) {
  return useQuery({
    queryKey: ['analisis-datos', sesionId, 'prediccion', objetivo],
    queryFn: () => prediccionService.obtenerAptitud(sesionId, objetivo),
    placeholderData: keepPreviousData
  });
}

export function useAjustarModelos(sesionId: string) {
  return useMutation({
    mutationFn: ({ objetivo, predictoras }: { objetivo: string; predictoras: string[] }) => prediccionService.ajustarModelos(sesionId, objetivo, predictoras)
  });
}

export function useElegirModelo(sesionId: string) {
  return useMutation({
    mutationFn: ({ objetivo, predictoras, modelo }: { objetivo: string; predictoras: string[]; modelo: TipoDeModelo }) =>
      prediccionService.elegirModelo(sesionId, objetivo, predictoras, modelo)
  });
}

export function usePredecir(sesionId: string) {
  return useMutation({ mutationFn: (valores: number[]) => prediccionService.predecir(sesionId, valores) });
}
