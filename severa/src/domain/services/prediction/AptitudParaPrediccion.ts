import {
  CorreccionesDeTipo,
  TipoColumnaDetallado,
  esNumerico,
  resolverTipoColumnaDetallado
} from '../variable-detection/DetectorDeTipoDeColumna';
import { esAptaComoVariableObjetivo } from '../variable-detection/VariableObjetivoGenerico';
import { correlacionDePearson } from './MinimosCuadrados';

// M-16, material académico secciones 2 a 4:
//   RF-126  qué tipo de problema plantea la objetivo (solo regresión),
//   RF-124  si el dataset es potencialmente apto (orientación, sin garantía),
//   RF-125  predictoras numéricas ordenadas por |r| con la objetivo.
export type TipoDeProblema = 'regresion' | 'clasificacion' | 'serie_de_tiempo';

export const MENSAJE_CLASIFICACION_NO_DISPONIBLE = 'Clasificación no disponible: no hay método autorizado en el material académico';
export const MENSAJE_SERIE_NO_DISPONIBLE =
  'Serie de tiempo no disponible: no hay método autorizado en el material académico (no hay ARIMA ni suavizado en el material)';

// Se recomienda n ≥ 30; con menos se advierte.
export const MUESTRA_RECOMENDADA = 30;

const NUMERICOS: readonly TipoColumnaDetallado[] = ['numerica_continua', 'numerica_discreta'];

export function esNumericaParaPrediccion(tipo: TipoColumnaDetallado): boolean {
  return NUMERICOS.includes(tipo);
}

// Sección 2. Una objetivo de fecha es el eje de una serie de tiempo.
export function tipoDeProblema(tipo: TipoColumnaDetallado): TipoDeProblema | null {
  if (esNumericaParaPrediccion(tipo)) return 'regresion';
  if (tipo === 'fecha' || tipo === 'fecha_hora') return 'serie_de_tiempo';
  if (tipo === 'categorica_nominal' || tipo === 'categorica_ordinal' || tipo === 'binaria') return 'clasificacion';
  return null;
}

export interface PredictoraCandidata {
  nombre: string;
  // Pearson con la objetivo sobre los pares completos; null si no se puede
  // calcular (menos de 2 pares, o una de las dos no varía).
  r: number | null;
  n: number;
}

export interface CondicionDeAptitud {
  texto: string;
  cumple: boolean;
}

export interface AptitudParaPrediccion {
  objetivo: string | null;
  tipoObjetivo: TipoColumnaDetallado | null;
  tipoDeProblema: TipoDeProblema | null;
  mensajeNoDisponible: string | null;
  columnasElegiblesComoObjetivo: string[];
  predictoras: PredictoraCandidata[];
  condiciones: CondicionDeAptitud[];
  avisos: string[];
  totalRegistros: number;
}

export interface RegistrosCompletos {
  x: number[][];
  y: number[];
  descartados: number;
}

// Sección 3: solo las filas con número en todas las columnas elegidas
// (use = "pairwise.complete.obs" de [F1]). No se imputa nada.
export function registrosCompletos(filas: Array<Record<string, unknown>>, objetivo: string, predictoras: string[]): RegistrosCompletos {
  const x: number[][] = [];
  const y: number[] = [];
  for (const fila of filas) {
    if (!esNumerico(fila[objetivo]) || predictoras.some((columna) => !esNumerico(fila[columna]))) continue;
    y.push(Number(fila[objetivo]));
    x.push(predictoras.map((columna) => Number(fila[columna])));
  }
  return { x, y, descartados: filas.length - y.length };
}

export function evaluarAptitud(
  columnas: string[],
  filas: Array<Record<string, unknown>>,
  objetivo: string | null,
  correcciones?: CorreccionesDeTipo
): AptitudParaPrediccion {
  const tipos = new Map(
    columnas.map((columna) => [
      columna,
      resolverTipoColumnaDetallado(
        columna,
        filas.map((fila) => fila[columna]),
        correcciones
      )
    ])
  );
  const columnasElegiblesComoObjetivo = columnas.filter((columna) => esAptaComoVariableObjetivo(tipos.get(columna)!));
  const numericas = columnas.filter((columna) => esNumericaParaPrediccion(tipos.get(columna)!));
  const tipoObjetivo = objetivo ? tipos.get(objetivo) ?? null : null;
  const problema = tipoObjetivo ? tipoDeProblema(tipoObjetivo) : null;

  const predictoras: PredictoraCandidata[] =
    objetivo && problema === 'regresion'
      ? numericas
          .filter((columna) => columna !== objetivo)
          .map((nombre) => {
            const { x, y } = registrosCompletos(filas, objetivo, [nombre]);
            return {
              nombre,
              r: correlacionDePearson(
                x.map((fila) => fila[0]),
                y
              ),
              n: y.length
            };
          })
          .sort((a, b) => Number(a.r === null) - Number(b.r === null) || Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0))
      : [];

  const mejor = predictoras.find((predictora) => predictora.r !== null && predictora.r !== 0);
  const nMejor = mejor?.n ?? 0;
  const condiciones: CondicionDeAptitud[] = [
    { texto: 'Existe al menos una variable objetivo numérica candidata (RF-110).', cumple: numericas.length > 0 },
    {
      texto: 'Hay al menos una variable predictora numérica con correlación de Pearson |r| > 0 calculable.',
      cumple: mejor !== undefined
    },
    {
      texto:
        'Hay n ≥ p + 2 registros completos en las columnas usadas (p = número de coeficientes), para que existan R² ajustado y el error estándar' +
        (mejor ? ` (regresión simple con «${mejor.nombre}», p = 2: n = ${nMejor}).` : '.'),
      cumple: nMejor >= 4
    }
  ];

  const avisos = ['Es una orientación: que el dataset sea potencialmente apto no garantiza la calidad del resultado.'];
  if (mejor && nMejor < MUESTRA_RECOMENDADA) {
    avisos.push(`La muestra es pequeña: n = ${nMejor} registros completos, y se recomienda n ≥ ${MUESTRA_RECOMENDADA}.`);
  }
  avisos.push('Se usan solo los registros completos en las columnas elegidas: se informa cuántos se descartaron y no se imputa nada.');

  return {
    objetivo,
    tipoObjetivo,
    tipoDeProblema: problema,
    mensajeNoDisponible: problema === 'clasificacion' ? MENSAJE_CLASIFICACION_NO_DISPONIBLE : problema === 'serie_de_tiempo' ? MENSAJE_SERIE_NO_DISPONIBLE : null,
    columnasElegiblesComoObjetivo,
    predictoras,
    condiciones,
    avisos,
    totalRegistros: filas.length
  };
}
