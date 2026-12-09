import { AptitudParaPrediccion } from '../../../../domain/services/prediction/AptitudParaPrediccion';
import {
  ComparacionDeModelos,
  ModeloAjustado,
  TipoDeModelo,
  ValorFueraDeRango
} from '../../../../domain/services/prediction/ModelosDeRegresion';
import { PrediccionDeSesion, PrediccionHecha } from '../../out/dataset/SesionAnalisisStore';

// M-16 (Predicción y Modelado), RF-124 a RF-129. Solo los métodos del
// material académico (docs/material/Material_academico_M16_SIADE.pdf).

export interface ResultadoDeAptitud extends AptitudParaPrediccion {
  // RF-125: la de RF-110 (confirmada por el analista o, si no, la primera
  // candidata). El analista la confirma o la cambia.
  objetivoSugerida: string | null;
  modeloElegido: PrediccionDeSesion | null;
}

export interface SeleccionDeVariables {
  objetivo: string;
  predictoras: string[];
}

export interface ResultadoDeAjuste extends ComparacionDeModelos {
  objetivo: string;
  predictoras: string[];
  n: number;
  descartados: number;
  // Registros completos usados, para los gráficos.
  x: number[][];
  y: number[];
}

export interface ResultadoDePrediccion {
  modelo: ModeloAjustado;
  yEstimado: number;
  extrapolacion: boolean;
  fueraDeRango: ValorFueraDeRango[];
  predicciones: PrediccionHecha[];
}

export interface EvaluarAptitudParaPrediccionUseCase {
  ejecutar(analistaId: string, sesionId: string, objetivo?: string): Promise<ResultadoDeAptitud>;
}

export interface AjustarModelosDePrediccionUseCase {
  ejecutar(analistaId: string, sesionId: string, seleccion: SeleccionDeVariables): Promise<ResultadoDeAjuste>;
}

export interface ElegirModeloDePrediccionUseCase {
  ejecutar(analistaId: string, sesionId: string, seleccion: SeleccionDeVariables & { modelo: TipoDeModelo }): Promise<ModeloAjustado>;
}

export interface PredecirConModeloUseCase {
  ejecutar(analistaId: string, sesionId: string, valores: number[]): Promise<ResultadoDePrediccion>;
}
