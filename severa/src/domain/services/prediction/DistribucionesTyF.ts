// M-16 (RF-128): p-valores de las pruebas t (por coeficiente) y F (global),
// "igual que summary(lm) en R" — material académico M-16, sección 6, con las
// distribuciones t y F de [F1] Prácticas 6-7 y [F2] cap. 4. Las dos colas se
// calculan con la beta incompleta regularizada I_x(a, b):
//   t con gl grados:   p = I_{gl/(gl+t²)}(gl/2, 1/2)            (dos colas)
//   F con (d1, d2):    p = I_{d2/(d2+d1·F)}(d2/2, d1/2)          (cola superior)
// La beta incompleta se evalúa con la fracción continua de Lentz y ln Γ con
// la aproximación de Lanczos (g = 7, 9 términos): cálculo numérico de esas
// distribuciones, no un método de predicción.

const COEFICIENTES_LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
];

export function lnGamma(x: number): number {
  if (x < 0.5) {
    // Reflexión: Γ(x)Γ(1−x) = π / sen(πx).
    return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  }
  const z = x - 1;
  let suma = COEFICIENTES_LANCZOS[0];
  for (let i = 1; i < COEFICIENTES_LANCZOS.length; i++) suma += COEFICIENTES_LANCZOS[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(suma);
}

const EPSILON = 1e-15;
const MINIMO = 1e-300;
const MAXIMO_DE_ITERACIONES = 500;

function fraccionContinuaBeta(x: number, a: number, b: number): number {
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < MINIMO) d = MINIMO;
  d = 1 / d;
  let resultado = d;
  for (let m = 1; m <= MAXIMO_DE_ITERACIONES; m++) {
    const m2 = 2 * m;
    let paso = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + paso * d;
    if (Math.abs(d) < MINIMO) d = MINIMO;
    c = 1 + paso / c;
    if (Math.abs(c) < MINIMO) c = MINIMO;
    d = 1 / d;
    resultado *= d * c;
    paso = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + paso * d;
    if (Math.abs(d) < MINIMO) d = MINIMO;
    c = 1 + paso / c;
    if (Math.abs(c) < MINIMO) c = MINIMO;
    d = 1 / d;
    const delta = d * c;
    resultado *= delta;
    if (Math.abs(delta - 1) < EPSILON) break;
  }
  return resultado;
}

// I_x(a, b), la función beta incompleta regularizada.
export function betaIncompletaRegularizada(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnFactor = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const factor = Math.exp(lnFactor);
  // La fracción continua converge rápido de un lado de (a+1)/(a+b+2); del
  // otro se usa la simetría I_x(a,b) = 1 − I_{1−x}(b,a).
  return x < (a + 1) / (a + b + 2) ? (factor * fraccionContinuaBeta(x, a, b)) / a : 1 - (factor * fraccionContinuaBeta(1 - x, b, a)) / b;
}

// P(|T| ≥ |t|) con T ~ t de Student con `gradosDeLibertad`.
export function pValorT(t: number, gradosDeLibertad: number): number {
  if (!Number.isFinite(t)) return 0;
  return betaIncompletaRegularizada(gradosDeLibertad / (gradosDeLibertad + t * t), gradosDeLibertad / 2, 0.5);
}

// P(F ≥ f) con F ~ F(gl1, gl2).
export function pValorF(f: number, gl1: number, gl2: number): number {
  if (!Number.isFinite(f)) return 0;
  if (f <= 0) return 1;
  return betaIncompletaRegularizada(gl2 / (gl2 + gl1 * f), gl2 / 2, gl1 / 2);
}
