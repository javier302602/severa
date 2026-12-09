import { httpClient } from './httpClient';

// M-16 (Predicción y Modelado), RF-124 a RF-129. Contrato de
// PrediccionController.ts. Solo los métodos del material académico.
export type TipoDeModelo = 'lineal' | 'multiple' | 'logaritmico' | 'exponencial' | 'potencial' | 'parabolico';
export type TipoDeProblema = 'regresion' | 'clasificacion' | 'serie_de_tiempo';

export interface PrediccionHecha {
  valores: number[];
  yEstimado: number;
  extrapolacion: boolean;
}

export interface ModeloElegido {
  objetivo: string;
  predictoras: string[];
  modelo: TipoDeModelo;
  predicciones: PrediccionHecha[];
}

export interface AptitudParaPrediccion {
  objetivo: string | null;
  objetivoSugerida: string | null;
  tipoDeProblema: TipoDeProblema | null;
  mensajeNoDisponible: string | null;
  columnasElegiblesComoObjetivo: string[];
  predictoras: Array<{ nombre: string; r: number | null; n: number }>;
  condiciones: Array<{ texto: string; cumple: boolean }>;
  avisos: string[];
  totalRegistros: number;
  modeloElegido: ModeloElegido | null;
}

export interface CoeficienteEstimado {
  nombre: string;
  valor: number;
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
  p: number;
  r2: number;
  r2Ajustado: number;
  errorEstandarResidual: number;
  ecm: number;
  f: number;
  pF: number;
  glResiduos: number;
  rangos: Array<{ predictora: string; minimo: number; maximo: number }>;
  graficos?: { dispersion: string | null; residuos: string };
}

export type ResultadoDeModelo = ModeloAjustado | ModeloNoAplicable;

export interface ComparacionDeModelos {
  objetivo: string;
  predictoras: string[];
  n: number;
  descartados: number;
  correlacion: number | null;
  modelos: ResultadoDeModelo[];
  sugerido: TipoDeModelo | null;
}

export interface ResultadoDePrediccion {
  yEstimado: number;
  extrapolacion: boolean;
  fueraDeRango: Array<{ predictora: string; valor: number; minimo: number; maximo: number }>;
  predicciones: PrediccionHecha[];
}

export const prediccionService = {
  obtenerAptitud: (sesionId: string, objetivo: string | null): Promise<AptitudParaPrediccion> =>
    httpClient.get(`/analisis-datos/${sesionId}/prediccion`, { objetivo: objetivo ?? undefined }),
  ajustarModelos: (sesionId: string, objetivo: string, predictoras: string[]): Promise<ComparacionDeModelos> =>
    httpClient.post(`/analisis-datos/${sesionId}/prediccion/modelos`, { objetivo, predictoras }),
  elegirModelo: (sesionId: string, objetivo: string, predictoras: string[], modelo: TipoDeModelo): Promise<ModeloAjustado> =>
    httpClient.put(`/analisis-datos/${sesionId}/prediccion/modelo`, { objetivo, predictoras, modelo }),
  predecir: (sesionId: string, valores: number[]): Promise<ResultadoDePrediccion> =>
    httpClient.post(`/analisis-datos/${sesionId}/prediccion/predecir`, { valores })
};
