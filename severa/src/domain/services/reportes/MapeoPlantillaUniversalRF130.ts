// RF-130 (M-10): plantilla universal de 20 secciones. Esta ronda NO construye
// la plantilla completa (eso implica decidir cómo se ve cada sección nueva y
// agregar los placeholders "No aplicable"/"Pendiente" al documento real —
// alcance de una ronda futura). Esto es solo el mapeo auditable de qué
// sección de los dos informes que existen HOY (informe CVSS de 12 secciones,
// informe de dataset genérico de 10 secciones — ver GeneradorInformePDF.ts)
// cubre cuál de las 20 secciones de RF-130, y qué falta.
//
// Verificado por MapeoPlantillaUniversalRF130.test.ts: para cada entrada con
// estado distinto de 'no-existe', el test lee como texto
// GeneradorInformePDF.ts (donde sigue viviendo el CVSS completo y RF-82,
// código vivo sin tocar) e InformeUniversalRF130.ts (donde vive el pipeline
// genérico desde el cutover de RF-130, Pasada 2-C) y confirma que los
// títulos citados en `cubiertaPor` existen literalmente en al menos uno de
// los dos — si alguien renombra una sección sin actualizar este mapeo, el
// test lo detecta.
export type EstadoSeccionRF130 = 'cubierta' | 'parcial' | 'no-existe';

export interface MapeoSeccionRF130 {
  numero: number;
  nombreRF130: string;
  estado: EstadoSeccionRF130;
  // Títulos/fragmentos EXACTOS tal como aparecen hoy en GeneradorInformePDF.ts
  // (CVSS/RF-82) o InformeUniversalRF130.ts (genérico, desde el cutover) — no
  // paráfrasis. El campo no distingue de cuál de los dos archivos viene cada
  // cita: el test verifica cada una contra el contenido combinado de ambos.
  cubiertaPor: string[];
  nota?: string;
}

export const MAPEO_PLANTILLA_UNIVERSAL_RF130: MapeoSeccionRF130[] = [
  {
    numero: 1,
    nombreRF130: 'Portada',
    estado: 'cubierta',
    cubiertaPor: ['Informe SIADE — Análisis de Datos General', 'Generado por SIADE para']
  },
  {
    numero: 2,
    nombreRF130: 'Resumen ejecutivo',
    estado: 'parcial',
    cubiertaPor: ['Resumen Ejecutivo SIADE'],
    nota: 'RF-82: implementado como documento PDF aparte (GenerarResumenEjecutivo.ts), no como sección dentro del informe completo — no existe versión "resumen ejecutivo" del informe de dataset genérico.'
  },
  {
    numero: 3,
    nombreRF130: 'Descripción del dataset',
    estado: 'cubierta',
    cubiertaPor: ['Tipo detectado', 'Organización de los datos']
  },
  {
    numero: 4,
    nombreRF130: 'Número de registros/variables',
    estado: 'cubierta',
    cubiertaPor: ['variable(s) (columnas).'],
    nota: 'Embebido en la prosa de interpretarComposicionDataset() ("El dataset contiene N fila(s) y M columna(s)") y en la portada del informe genérico — no es una sección numerada propia.'
  },
  {
    numero: 5,
    nombreRF130: 'Tipos de variables',
    estado: 'parcial',
    cubiertaPor: ['Composición por tipo detectado:'],
    nota: 'Columna "Tipo detectado" de la tabla de §3 del informe genérico; si el analista corrigió algún tipo (RF-111) la columna pasa a llamarse "Tipo" y la sección lista las variables corregidas con el tipo que se había detectado. El informe CVSS no aplica: esquema fijo conocido de antemano (CVE, CVSS Score, etc.), no hay "tipos" que detectar.'
  },
  {
    numero: 6,
    nombreRF130: 'Calidad de datos',
    estado: 'cubierta',
    cubiertaPor: ['% faltante = (valores faltantes de la columna / total de filas) × 100', 'Origen y calidad de los datos', 'Valores atípicos (outliers)'],
    nota: 'La tabla de valores atípicos por columna (informe genérico) vive acá como subsección: RF-130 no le da número propio y es un diagnóstico de calidad del dato, igual que faltantes y duplicados.'
  },
  {
    numero: 7,
    nombreRF130: 'Valores faltantes',
    estado: 'cubierta',
    cubiertaPor: ['Faltantes', '% faltante'],
    nota: 'Columnas "Faltantes"/"% faltante" de la tabla de §3, y la narrativa de "columna con más valores faltantes" en §4 del informe genérico. No aplica al informe CVSS (esquema fijo, sin valores faltantes por diseño).'
  },
  {
    numero: 8,
    nombreRF130: 'Limpieza realizada',
    estado: 'cubierta',
    cubiertaPor: ['no se le aplicó ninguna limpieza ni transformación', 'operación(es) de limpieza, todas elegidas y confirmadas por el analista'],
    nota: 'Informe genérico: dice sobre qué versión del dataset se calculó. Si es el original, que no se le aplicó ninguna limpieza; si es una versión procesada (M-15, RF-120/121), la tabla de operaciones que la produjeron tomada de la bitácora (RF-123) y cómo afectan la lectura del resto del informe. No aplica al informe CVSS: SIADE no transforma datos de vulnerabilidades.'
  },
  {
    numero: 9,
    nombreRF130: 'Estadística descriptiva',
    estado: 'cubierta',
    cubiertaPor: ['Medidas de tendencia central', 'Medidas de variabilidad', 'Resumen por columna:']
  },
  {
    numero: 10,
    nombreRF130: 'Análisis individual de variables',
    estado: 'parcial',
    cubiertaPor: ['Este dataset no tiene columnas numéricas para analizar individualmente.'],
    nota: 'Solo columnas numéricas, una por una, en el informe genérico. El informe CVSS no tiene un análisis "por variable" separado — CVSS Score es la única variable continua y ya se cubre en tendencia central/variabilidad.'
  },
  {
    numero: 11,
    nombreRF130: 'Distribuciones',
    estado: 'cubierta',
    cubiertaPor: ['Distribución de los datos', 'Este dataset no tiene columnas numéricas para calcular distribuciones.']
  },
  {
    numero: 12,
    nombreRF130: 'Visualizaciones',
    estado: 'cubierta',
    cubiertaPor: ['Gráficos explicados en detalle']
  },
  {
    numero: 13,
    nombreRF130: 'Relaciones entre variables',
    estado: 'cubierta',
    cubiertaPor: ['Relación entre CVSS Score y Días para Parche', 'Ver Heatmap de correlación de Pearson en la sección de Visualizaciones.']
  },
  {
    numero: 14,
    nombreRF130: 'Análisis inferencial',
    estado: 'parcial',
    cubiertaPor: ['Inferencial'],
    nota: 'RF-81/RF-134 (M-10 Ronda 2, Pasada 1): el informe CVSS etiqueta explícitamente "Inferencial" la comparación de medias Remoto/Local (antes "Comparación entre grupos", RF-131) — sigue siendo una comparación descriptiva de medias SIN prueba de hipótesis formal, aclarado en el propio texto de esa sección (Fundamento estadístico + el párrafo de Aplicación práctica). El informe de dataset genérico no ejecuta ningún análisis de este tipo hoy — muestra "Pendiente" explícitamente en su sección "Análisis inferencial" (Conclusiones) en vez de omitirlo en silencio.'
  },
  {
    numero: 15,
    nombreRF130: 'Predicción',
    estado: 'parcial',
    cubiertaPor: ['Predicciones'],
    nota: 'M-16 (RF-129), desbloqueado con el material académico: en el informe genérico, el modelo que eligió el analista (variables, método y ecuación, n y descartados, dispersión con la curva ajustada y las predicciones con su marca de extrapolación). El informe CVSS no tiene modelos: la predicción se hace sobre un dataset.'
  },
  {
    numero: 16,
    nombreRF130: 'Evaluación de modelos',
    estado: 'parcial',
    cubiertaPor: ['Tabla comparativa de modelos', 'Parámetros estimados'],
    nota: 'M-16 (RF-128/RF-129): tabla comparativa, parámetros con t y p, R², R² ajustado, error estándar residual, ECM, F global, residuos estandarizados, interpretación y limitaciones fijas. Solo en el informe genérico, como la sección 15.'
  },
  {
    numero: 17,
    nombreRF130: 'Interpretación',
    estado: 'cubierta',
    cubiertaPor: ['Conclusiones']
  },
  {
    numero: 18,
    nombreRF130: 'Conclusiones',
    estado: 'cubierta',
    cubiertaPor: ['Conclusiones']
  },
  {
    numero: 19,
    nombreRF130: 'Recomendaciones',
    estado: 'parcial',
    cubiertaPor: ['Recomendaciones'],
    nota: 'Existe como subsección dentro de "Conclusiones" en el informe CVSS únicamente — el informe de dataset genérico no tiene ninguna subsección de recomendaciones (decisión ya documentada: no aplica a un dataset arbitrario sin caso de uso conocido).'
  },
  {
    numero: 20,
    nombreRF130: 'Referencias/anexos',
    estado: 'cubierta',
    cubiertaPor: ['Referencias', 'Anexos'],
    nota: 'El informe genérico solo tiene Anexos, no Referencias (decisión ya documentada en el código: las referencias citadas son específicas de CVSS/NVD).'
  }
];

// Cómo se nombra una sección de la plantilla cuando OTRA sección la cita
// ("...coinciden con las calculadas en la sección 9 (Estadística
// descriptiva)"). Número y nombre salen del mapeo: si la plantilla se
// reordena, las citas siguen apuntando a la sección correcta sin tocar la
// prosa de cada gráfico.
export function referenciaASeccionRF130(numero: number): string {
  const entrada = MAPEO_PLANTILLA_UNIVERSAL_RF130.find((candidata) => candidata.numero === numero);
  if (!entrada) throw new Error(`La plantilla RF-130 no tiene una sección ${numero}`);
  return `la sección ${entrada.numero} (${entrada.nombreRF130})`;
}

// Las cuatro secciones que la explicación de los gráficos del informe CVSS
// cita ("Relación con secciones anteriores"). Bug real: esas citas estaban
// escritas con la numeración del informe viejo de 12 secciones ("la sección
// 5", "la sección 7", "Aplicación práctica") y se copiaron tal cual a la
// plantilla de 20 — donde la sección 5 es "Tipos de variables" y la 7
// "Valores faltantes", ninguna de las dos con contenido para CVSS, y
// "Aplicación práctica" ya no existe. El informe mandaba al lector a
// secciones que no tenían lo que prometía.
export interface ReferenciasDeSeccionInforme {
  estadisticaDescriptiva: string;
  distribuciones: string;
  indicadoresDePriorizacion: string;
  comparacionPorAcceso: string;
  // RF-28 / RF-69: dónde el documento describe la escala de clasificación.
  escalaDeClasificacion: string;
}

export const REFERENCIAS_DE_SECCION_RF130: ReferenciasDeSeccionInforme = {
  estadisticaDescriptiva: referenciaASeccionRF130(9),
  distribuciones: referenciaASeccionRF130(11),
  indicadoresDePriorizacion: referenciaASeccionRF130(18),
  comparacionPorAcceso: referenciaASeccionRF130(14),
  escalaDeClasificacion: referenciaASeccionRF130(3)
};
