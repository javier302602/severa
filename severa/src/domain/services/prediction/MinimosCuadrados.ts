import { pValorF, pValorT } from './DistribucionesTyF';

// M-16 (RF-127/RF-128): mínimos cuadrados ordinarios en forma matricial,
// b = (X'X)⁻¹X'Y [F2, Ej. 35], y lo que summary(lm) de R informa sobre el
// ajuste. X ya trae la columna de unos (la ordenada) y las columnas del
// modelo linealizado; acá no se sabe nada de transformaciones.
export class AjusteImposibleError extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'AjusteImposibleError';
  }
}

export interface AjusteMCO {
  coeficientes: number[];
  erroresEstandar: number[];
  t: number[];
  p: number[];
  ajustados: number[];
  residuos: number[];
  sce: number;
  sct: number;
  r2: number;
  r2Ajustado: number;
  errorEstandarResidual: number;
  glResiduos: number;
  // F global con (p − 1, n − p) grados de libertad.
  f: number;
  pF: number;
  // rstandard() de R: e_i / (s·√(1 − h_ii)). null si h_ii = 1 o s = 0.
  residuosEstandarizados: Array<number | null>;
}

const TOLERANCIA_SINGULAR = 1e-10;

// (X'X)⁻¹ por Gauss-Jordan con pivoteo parcial.
function invertir(matriz: number[][]): number[][] {
  const n = matriz.length;
  const a = matriz.map((fila, i) => [...fila, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  const escala = Math.max(...matriz.map((fila, i) => Math.abs(fila[i])), 1);
  for (let columna = 0; columna < n; columna++) {
    let pivote = columna;
    for (let fila = columna + 1; fila < n; fila++) if (Math.abs(a[fila][columna]) > Math.abs(a[pivote][columna])) pivote = fila;
    if (Math.abs(a[pivote][columna]) < TOLERANCIA_SINGULAR * escala) {
      throw new AjusteImposibleError('las predictoras son constantes o están en relación lineal exacta entre sí (X\'X no es invertible)');
    }
    [a[columna], a[pivote]] = [a[pivote], a[columna]];
    const valorPivote = a[columna][columna];
    for (let k = 0; k < 2 * n; k++) a[columna][k] /= valorPivote;
    for (let fila = 0; fila < n; fila++) {
      if (fila === columna) continue;
      const factor = a[fila][columna];
      if (factor === 0) continue;
      for (let k = 0; k < 2 * n; k++) a[fila][k] -= factor * a[columna][k];
    }
  }
  return a.map((fila) => fila.slice(n));
}

export function ajustarMCO(x: number[][], y: number[]): AjusteMCO {
  const n = y.length;
  const p = x[0]?.length ?? 0;
  if (n < p + 2) throw new AjusteImposibleError(`hacen falta al menos ${p + 2} registros completos (n >= p + 2) y hay ${n}`);

  const xtx = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => x.reduce((suma, fila) => suma + fila[i] * fila[j], 0)));
  const xty = Array.from({ length: p }, (_, i) => x.reduce((suma, fila, k) => suma + fila[i] * y[k], 0));
  const inversa = invertir(xtx);
  const coeficientes = inversa.map((fila) => fila.reduce((suma, valor, j) => suma + valor * xty[j], 0));

  const ajustados = x.map((fila) => fila.reduce((suma, valor, j) => suma + valor * coeficientes[j], 0));
  const residuos = y.map((valor, i) => valor - ajustados[i]);
  const media = y.reduce((suma, valor) => suma + valor, 0) / n;
  const sce = residuos.reduce((suma, e) => suma + e * e, 0);
  const sct = y.reduce((suma, valor) => suma + (valor - media) ** 2, 0);
  if (sct === 0) throw new AjusteImposibleError('la variable objetivo no varía: todos sus valores son iguales');

  const glResiduos = n - p;
  const varianza = sce / glResiduos;
  const errorEstandarResidual = Math.sqrt(varianza);
  const erroresEstandar = inversa.map((fila, j) => Math.sqrt(Math.max(varianza * fila[j], 0)));
  const t = coeficientes.map((b, j) => (erroresEstandar[j] === 0 ? (b === 0 ? 0 : Math.sign(b) * Infinity) : b / erroresEstandar[j]));
  const r2 = 1 - sce / sct;
  const f = sce === 0 ? Infinity : (sct - sce) / (p - 1) / varianza;

  const residuosEstandarizados = x.map((fila, i) => {
    const palanca = fila.reduce((suma, valor, j) => suma + valor * inversa[j].reduce((s, v, k) => s + v * fila[k], 0), 0);
    const denominador = errorEstandarResidual * Math.sqrt(1 - palanca);
    return denominador > 0 && Number.isFinite(denominador) ? residuos[i] / denominador : null;
  });

  return {
    coeficientes,
    erroresEstandar,
    t,
    p: t.map((valor) => pValorT(valor, glResiduos)),
    ajustados,
    residuos,
    sce,
    sct,
    r2,
    r2Ajustado: 1 - ((1 - r2) * (n - 1)) / glResiduos,
    errorEstandarResidual,
    glResiduos,
    f,
    pF: pValorF(f, p - 1, glResiduos),
    residuosEstandarizados
  };
}

// r de Pearson: cov(X,Y) / (sX·sY). null si alguna de las dos no varía.
export function correlacionDePearson(x: number[], y: number[]): number | null {
  const n = x.length;
  if (n < 2) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}
