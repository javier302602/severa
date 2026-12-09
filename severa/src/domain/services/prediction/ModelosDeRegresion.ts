import { AjusteImposibleError, ajustarMCO, correlacionDePearson } from './MinimosCuadrados';

// M-16, RF-127: los seis modelos del material académico (sección 5), todos
// ajustados por MCO sobre el modelo linealizado. Ningún otro método.
export type TipoDeModelo = 'lineal' | 'multiple' | 'logaritmico' | 'exponencial' | 'potencial' | 'parabolico';

export const TIPOS_DE_MODELO: readonly TipoDeModelo[] = ['lineal', 'multiple', 'logaritmico', 'exponencial', 'potencial', 'parabolico'];
// Los que se ofrecen con una sola predictora, en el orden de la tabla
// comparativa de [F1].
export const MODELOS_DE_UNA_PREDICTORA: readonly TipoDeModelo[] = ['lineal', 'logaritmico', 'exponencial', 'potencial', 'parabolico'];

export function esTipoDeModelo(valor: unknown): valor is TipoDeModelo {
  return typeof valor === 'string' && (TIPOS_DE_MODELO as readonly string[]).includes(valor);
}

interface Definicion {
  nombre: string;
  ecuacion: string;
  linealizado: string;
  restriccion: 'ninguna' | 'x' | 'y' | 'xy';
  // Fila de la matriz de diseño (sin la columna de unos) a partir de las x.
  disenio: (x: number[]) => number[];
  transformaY: boolean;
  // Nombres de los coeficientes y su valor en la ecuación del modelo (no la
  // linealizada) a partir de los coeficientes del MCO.
  nombres: (predictoras: string[]) => string[];
  aEscalaDelModelo: (b: number[]) => number[];
}

const identidad = (b: number[]) => b;

const DEFINICIONES: Record<TipoDeModelo, Definicion> = {
  lineal: {
    nombre: 'Lineal simple',
    ecuacion: 'Y = A + B·X',
    linealizado: 'Y = A + B·X',
    restriccion: 'ninguna',
    disenio: (x) => [x[0]],
    transformaY: false,
    nombres: () => ['A', 'B'],
    aEscalaDelModelo: identidad
  },
  multiple: {
    nombre: 'Lineal múltiple',
    ecuacion: 'Y = A + B1·X1 + … + Bk·Xk',
    linealizado: 'Y = A + B1·X1 + … + Bk·Xk',
    restriccion: 'ninguna',
    disenio: (x) => x,
    transformaY: false,
    nombres: (predictoras) => ['A', ...predictoras.map((_, i) => `B${i + 1}`)],
    aEscalaDelModelo: identidad
  },
  logaritmico: {
    nombre: 'Logarítmico',
    ecuacion: 'Y = A + B·ln X',
    linealizado: "Y = A + B·X', con X' = ln X",
    restriccion: 'x',
    disenio: (x) => [Math.log(x[0])],
    transformaY: false,
    nombres: () => ['A', 'B'],
    aEscalaDelModelo: identidad
  },
  exponencial: {
    nombre: 'Exponencial',
    ecuacion: 'Y = A·B^X',
    linealizado: 'ln Y = ln A + X·ln B',
    restriccion: 'y',
    disenio: (x) => [x[0]],
    transformaY: true,
    nombres: () => ['A', 'B'],
    aEscalaDelModelo: (b) => [Math.exp(b[0]), Math.exp(b[1])]
  },
  potencial: {
    nombre: 'Potencial',
    ecuacion: 'Y = A·X^b',
    linealizado: 'ln Y = ln A + b·ln X',
    restriccion: 'xy',
    disenio: (x) => [Math.log(x[0])],
    transformaY: true,
    nombres: () => ['A', 'b'],
    aEscalaDelModelo: (b) => [Math.exp(b[0]), b[1]]
  },
  parabolico: {
    nombre: 'Parabólico',
    ecuacion: 'Y = A + B·X + C·X²',
    linealizado: 'Y = A + B·X + C·X², con X² como segunda columna (I(X^2) en R)',
    restriccion: 'ninguna',
    disenio: (x) => [x[0], x[0] * x[0]],
    transformaY: false,
    nombres: () => ['A', 'B', 'C'],
    aEscalaDelModelo: identidad
  }
};

export interface CoeficienteEstimado {
  nombre: string;
  // En la ecuación del modelo (A = e^(ln A) en el exponencial y el potencial).
  valor: number;
  // Lo que estimó el MCO sobre el modelo linealizado; t y p son de esta.
  estimacionLinealizada: number;
  errorEstandar: number;
  t: number;
  p: number;
}

interface Identificacion {
  tipo: TipoDeModelo;
  nombre: string;
  ecuacion: string;
  linealizado: string;
}

export interface ModeloNoAplicable extends Identificacion {
  aplicable: false;
  motivo: string;
}

export interface ModeloAjustado extends Identificacion {
  aplicable: true;
  objetivo: string;
  predictoras: string[];
  ecuacionEstimada: string;
  coeficientes: CoeficienteEstimado[];
  n: number;
  // Cantidad de coeficientes.
  p: number;
  // En la escala del modelo linealizado, como en [F1].
  r2: number;
  r2Ajustado: number;
  errorEstandarResidual: number;
  // Media de (Y − Ŷ)² en la escala original de Y.
  ecm: number;
  f: number;
  pF: number;
  glResiduos: number;
  // Escala original de Y.
  ajustados: number[];
  // Del modelo linealizado: el gráfico de residuos va contra estos.
  ajustadosLinealizados: number[];
  residuosEstandarizados: Array<number | null>;
  rangos: Array<{ predictora: string; minimo: number; maximo: number }>;
}

export type ResultadoDeModelo = ModeloAjustado | ModeloNoAplicable;

function formatear(valor: number): string {
  return Number.isFinite(valor) ? valor.toFixed(4) : String(valor);
}

function termino(coeficiente: number, sufijo: string): string {
  return `${coeficiente < 0 ? '-' : '+'} ${formatear(Math.abs(coeficiente))}${sufijo}`;
}

function ecuacionEstimada(tipo: TipoDeModelo, c: number[], objetivo: string, predictoras: string[]): string {
  const x = predictoras[0];
  switch (tipo) {
    case 'lineal':
      return `${objetivo} = ${formatear(c[0])} ${termino(c[1], `·${x}`)}`;
    case 'multiple':
      return `${objetivo} = ${formatear(c[0])} ${predictoras.map((nombre, i) => termino(c[i + 1], `·${nombre}`)).join(' ')}`;
    case 'logaritmico':
      return `${objetivo} = ${formatear(c[0])} ${termino(c[1], `·ln(${x})`)}`;
    case 'exponencial':
      return `${objetivo} = ${formatear(c[0])}·${formatear(c[1])}^${x}`;
    case 'potencial':
      return `${objetivo} = ${formatear(c[0])}·${x}^${formatear(c[1])}`;
    case 'parabolico':
      return `${objetivo} = ${formatear(c[0])} ${termino(c[1], `·${x}`)} ${termino(c[2], `·${x}²`)}`;
  }
}

function motivoDeRestriccion(definicion: Definicion, x: number[][], y: number[], objetivo: string, predictora: string): string | null {
  const xNoPositiva = x.some((fila) => fila[0] <= 0);
  const yNoPositiva = y.some((valor) => valor <= 0);
  if ((definicion.restriccion === 'x' || definicion.restriccion === 'xy') && xNoPositiva) {
    return `requiere X > 0 y «${predictora}» tiene valores menores o iguales a 0`;
  }
  if ((definicion.restriccion === 'y' || definicion.restriccion === 'xy') && yNoPositiva) {
    return `requiere Y > 0 y «${objetivo}» tiene valores menores o iguales a 0`;
  }
  return null;
}

// `x`: una fila por registro completo, una columna por predictora.
export function ajustarModelo(tipo: TipoDeModelo, x: number[][], y: number[], objetivo: string, predictoras: string[]): ResultadoDeModelo {
  const definicion = DEFINICIONES[tipo];
  const identificacion: Identificacion = { tipo, nombre: definicion.nombre, ecuacion: definicion.ecuacion, linealizado: definicion.linealizado };
  const noAplicable = (motivo: string): ModeloNoAplicable => ({ ...identificacion, aplicable: false, motivo });

  if (tipo === 'multiple' && predictoras.length < 2) return noAplicable('la regresión múltiple necesita al menos dos predictoras (k ≥ 2)');
  if (tipo !== 'multiple' && predictoras.length !== 1) return noAplicable('los modelos no lineales y el lineal simple se ofrecen solo con una predictora');

  const motivo = motivoDeRestriccion(definicion, x, y, objetivo, predictoras[0]);
  if (motivo) return noAplicable(motivo);

  const disenio = x.map((fila) => [1, ...definicion.disenio(fila)]);
  const yModelo = definicion.transformaY ? y.map(Math.log) : y;
  let ajuste;
  try {
    ajuste = ajustarMCO(disenio, yModelo);
  } catch (error) {
    if (error instanceof AjusteImposibleError) return noAplicable(error.message);
    throw error;
  }

  const enEscalaDelModelo = definicion.aEscalaDelModelo(ajuste.coeficientes);
  const ajustados = definicion.transformaY ? ajuste.ajustados.map(Math.exp) : ajuste.ajustados;
  const nombres = definicion.nombres(predictoras);
  return {
    ...identificacion,
    aplicable: true,
    objetivo,
    predictoras,
    ecuacionEstimada: ecuacionEstimada(tipo, enEscalaDelModelo, objetivo, predictoras),
    coeficientes: nombres.map((nombre, j) => ({
      nombre,
      valor: enEscalaDelModelo[j],
      estimacionLinealizada: ajuste.coeficientes[j],
      errorEstandar: ajuste.erroresEstandar[j],
      t: ajuste.t[j],
      p: ajuste.p[j]
    })),
    n: y.length,
    p: ajuste.coeficientes.length,
    r2: ajuste.r2,
    r2Ajustado: ajuste.r2Ajustado,
    errorEstandarResidual: ajuste.errorEstandarResidual,
    ecm: y.reduce((suma, valor, i) => suma + (valor - ajustados[i]) ** 2, 0) / y.length,
    f: ajuste.f,
    pF: ajuste.pF,
    glResiduos: ajuste.glResiduos,
    ajustados,
    ajustadosLinealizados: ajuste.ajustados,
    residuosEstandarizados: ajuste.residuosEstandarizados,
    rangos: predictoras.map((predictora, j) => ({
      predictora,
      minimo: Math.min(...x.map((fila) => fila[j])),
      maximo: Math.max(...x.map((fila) => fila[j]))
    }))
  };
}

// Ŷ en la escala original de Y.
export function predecir(modelo: ModeloAjustado, valores: number[]): number {
  const b = modelo.coeficientes.map((coeficiente) => coeficiente.estimacionLinealizada);
  const fila = [1, ...DEFINICIONES[modelo.tipo].disenio(valores)];
  const enModelo = fila.reduce((suma, valor, j) => suma + valor * b[j], 0);
  return DEFINICIONES[modelo.tipo].transformaY ? Math.exp(enModelo) : enModelo;
}

export interface ValorFueraDeRango {
  predictora: string;
  valor: number;
  minimo: number;
  maximo: number;
}

// Sección 7: fuera de [mín, máx] observado → «Extrapolación: no fiable».
export function valoresFueraDeRango(modelo: ModeloAjustado, valores: number[]): ValorFueraDeRango[] {
  return modelo.rangos
    .map((rango, j) => ({ ...rango, valor: valores[j] }))
    .filter((rango) => rango.valor < rango.minimo || rango.valor > rango.maximo);
}

// Un valor que el modelo no puede evaluar (ln de algo ≤ 0).
export function motivoDeValorInvalido(modelo: ModeloAjustado, valores: number[]): string | null {
  const restriccion = DEFINICIONES[modelo.tipo].restriccion;
  if ((restriccion === 'x' || restriccion === 'xy') && valores[0] <= 0) {
    return `el modelo ${modelo.nombre.toLowerCase()} usa ln X: «${modelo.predictoras[0]}» tiene que ser mayor que 0`;
  }
  return null;
}

export interface ComparacionDeModelos {
  // r de Pearson entre la predictora y la objetivo (solo con una predictora).
  correlacion: number | null;
  modelos: ResultadoDeModelo[];
  // El de mayor R² ajustado entre los aplicables; el analista elige.
  sugerido: TipoDeModelo | null;
}

// RF-127: con una predictora, los cinco modelos y la sugerencia; con dos o
// más, la regresión múltiple.
export function compararModelos(x: number[][], y: number[], objetivo: string, predictoras: string[]): ComparacionDeModelos {
  const tipos: readonly TipoDeModelo[] = predictoras.length === 1 ? MODELOS_DE_UNA_PREDICTORA : ['multiple'];
  const modelos = tipos.map((tipo) => ajustarModelo(tipo, x, y, objetivo, predictoras));
  const aplicables = modelos.filter((modelo): modelo is ModeloAjustado => modelo.aplicable);
  const sugerido = aplicables.reduce<ModeloAjustado | null>((mejor, modelo) => (mejor === null || modelo.r2Ajustado > mejor.r2Ajustado ? modelo : mejor), null);
  return {
    correlacion: predictoras.length === 1 ? correlacionDePearson(x.map((fila) => fila[0]), y) : null,
    modelos,
    sugerido: sugerido?.tipo ?? null
  };
}
