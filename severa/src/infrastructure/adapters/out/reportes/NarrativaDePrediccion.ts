import { DatosInformeDataset, PrediccionEnInforme } from '../../../../application/ports/out/reportes/GeneradorDeInformes';

// M-16 (RF-129): secciones 15 (Predicción) y 16 (Evaluación de modelos) del
// informe genérico, según la sección 8 del material académico. Los mismos
// textos y tablas para el PDF y para Word/HTML/LaTeX.

export const ALFA = 0.05;

export const LIMITACIONES_DE_PREDICCION = [
  'La relación que muestra el modelo no es causal: que una variable prediga a otra no significa que la provoque.',
  'Las predicciones solo son válidas dentro del rango observado de cada predictora; fuera de él son extrapolaciones no fiables.',
  'En los modelos con ln (logarítmico, exponencial y potencial), R² se calcula en la escala transformada; para compararlos en la escala de Y se usa el ECM.',
  'El modelo no se validó con datos externos: se ajustó y se evaluó con los mismos registros.',
  'Los métodos se limitan a los del material académico autorizado (regresión lineal simple y múltiple, y los modelos logarítmico, exponencial, potencial y parabólico, por mínimos cuadrados ordinarios).'
];

export const TEXTO_SIN_MODELO =
  'No se eligió ningún modelo de predicción en esta sesión. La predicción se hace en Análisis de Datos › Predicción: allí se elige la variable objetivo, las predictoras y el modelo.';

export const TEXTO_PREDICCION_CVSS =
  'La predicción (M-16) se hace sobre un dataset en Análisis de Datos › Predicción; este informe del catálogo no incluye modelos de predicción.';

export const MARCA_EXTRAPOLACION = 'Extrapolación: no fiable';

export function numero(valor: number, decimales = 4): string {
  if (!Number.isFinite(valor)) return valor > 0 ? 'Inf' : valor < 0 ? '-Inf' : '—';
  return valor.toFixed(decimales);
}

export function pValor(valor: number): string {
  return valor < 0.0001 ? '< 0.0001' : valor.toFixed(4);
}

export interface TablaNarrada {
  encabezados: string[];
  filas: string[][];
}

export interface PrediccionNarrada {
  variables: string;
  metodo: string;
  ecuacion: string;
  registros: string;
  rangos: string;
  predicciones: TablaNarrada | null;
  sinPredicciones: string;
}

export function narrarSeccionPrediccion(prediccion: PrediccionEnInforme): PrediccionNarrada {
  const { modelo, predicciones } = prediccion;
  return {
    variables: `Variable objetivo: «${prediccion.objetivo}». Predictora(s): ${prediccion.predictoras.map((p) => `«${p}»`).join(', ')}.`,
    metodo:
      `Método: ${modelo.nombre} (${modelo.ecuacion}), elegido por el analista. Se ajustó por mínimos cuadrados ordinarios, ` +
      `b = (X'X)^-1 X'Y, sobre el modelo linealizado: ${modelo.linealizado}.`,
    ecuacion: `Ecuación estimada: ${modelo.ecuacionEstimada}`,
    registros: `Registros usados: n = ${prediccion.n} (se descartaron ${prediccion.descartados} incompletos en estas columnas; no se imputó nada).`,
    rangos: `Rango observado: ${modelo.rangos.map((r) => `«${r.predictora}» de ${numero(r.minimo)} a ${numero(r.maximo)}`).join('; ')}.`,
    predicciones:
      predicciones.length === 0
        ? null
        : {
            encabezados: [...prediccion.predictoras, `Y estimada (${prediccion.objetivo})`, 'Marca'],
            filas: predicciones.map((hecha) => [
              ...hecha.valores.map((valor) => numero(valor)),
              numero(hecha.yEstimado),
              hecha.extrapolacion ? MARCA_EXTRAPOLACION : 'Dentro del rango observado'
            ])
          },
    sinPredicciones: 'No se hicieron predicciones con este modelo.'
  };
}

export interface EvaluacionNarrada {
  comparacion: TablaNarrada | null;
  eleccion: string | null;
  coeficientes: TablaNarrada;
  metricas: TablaNarrada;
  interpretacion: string[];
}

export function narrarSeccionEvaluacion(prediccion: PrediccionEnInforme): EvaluacionNarrada {
  const { modelo } = prediccion;
  const comparacion = prediccion.comparacion
    ? {
        encabezados: ['Modelo', 'Ecuación', 'Linealizado', 'R²', 'R² ajustado', 'ECM'],
        filas: prediccion.comparacion.map((m) =>
          m.aplicable
            ? [m.nombre, m.ecuacionEstimada, m.linealizado, numero(m.r2), numero(m.r2Ajustado), numero(m.ecm)]
            : [m.nombre, m.ecuacion, m.linealizado, `No aplicable: ${m.motivo}`, '—', '—']
        )
      }
    : null;
  const nombreDe = (tipo: string | null) => prediccion.comparacion?.find((m) => m.tipo === tipo)?.nombre ?? modelo.nombre;

  const metricas: string[][] = [];
  if (prediccion.correlacion !== null) metricas.push(['r de Pearson', numero(prediccion.correlacion)]);
  metricas.push(
    ['R² (escala del modelo linealizado)', numero(modelo.r2)],
    ['R² ajustado', numero(modelo.r2Ajustado)],
    ['Error estándar residual', numero(modelo.errorEstandarResidual)],
    [`ECM (escala original de «${prediccion.objetivo}»)`, numero(modelo.ecm)],
    [`F global (${modelo.p - 1} y ${modelo.glResiduos} gl)`, numero(modelo.f)],
    ['p-valor de F', pValor(modelo.pF)]
  );

  const explicadas = prediccion.predictoras.length === 1 ? `«${prediccion.predictoras[0]}» explica` : 'Las predictoras explican';
  const interpretacion = [
    `${explicadas} el ${(modelo.r2 * 100).toFixed(1)} % de la variabilidad de «${prediccion.objetivo}» (R², en la escala del modelo linealizado).`,
    modelo.pF < ALFA
      ? `El modelo en su conjunto es significativo: F = ${numero(modelo.f)}, p = ${pValor(modelo.pF)} < ${ALFA}.`
      : `El modelo en su conjunto no es significativo: F = ${numero(modelo.f)}, p = ${pValor(modelo.pF)} >= ${ALFA}.`,
    ...modelo.coeficientes.slice(1).map(
      (c) => `Coeficiente ${c.nombre}: p = ${pValor(c.p)}, ${c.p < ALFA ? 'significativo' : 'no significativo'} con alfa = ${ALFA}.`
    ),
    `El error cuadrático medio es ${numero(modelo.ecm)} en la escala original de «${prediccion.objetivo}».`,
    'Si los residuos estandarizados muestran un patrón frente a los valores ajustados, el poder predictivo del modelo es dudoso.'
  ];

  return {
    comparacion,
    eleccion: prediccion.comparacion
      ? `Sugerido por el sistema (mayor R² ajustado): ${nombreDe(prediccion.sugerido)}. Elegido por el analista: ${modelo.nombre}.`
      : null,
    coeficientes: {
      encabezados: ['Coeficiente', 'Valor', 'Error estándar', 't', 'p-valor'],
      filas: modelo.coeficientes.map((c) => [c.nombre, numero(c.valor), numero(c.errorEstandar), numero(c.t), pValor(c.p)])
    },
    metricas: { encabezados: ['Métrica', 'Valor'], filas: metricas },
    interpretacion
  };
}

export function prediccionDelInforme(datos: DatosInformeDataset): PrediccionEnInforme | null {
  return datos.prediccion ?? null;
}

export const NOTA_T_LINEALIZADO =
  'Los valores t y p de cada coeficiente son los del modelo linealizado (en el exponencial y el potencial, de ln A y ln B), igual que summary(lm) en R.';
