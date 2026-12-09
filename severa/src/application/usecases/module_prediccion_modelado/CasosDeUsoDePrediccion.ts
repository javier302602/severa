import {
  AjustarModelosDePrediccionUseCase,
  ElegirModeloDePrediccionUseCase,
  EvaluarAptitudParaPrediccionUseCase,
  PredecirConModeloUseCase,
  ResultadoDeAjuste,
  ResultadoDeAptitud,
  ResultadoDePrediccion,
  SeleccionDeVariables
} from '../../ports/in/module_prediccion_modelado/PrediccionUseCases';
import { DatosDataset, PrediccionDeSesion, SesionAnalisisStore } from '../../ports/out/dataset/SesionAnalisisStore';
import { DatasetGenericoRepository } from '../../ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { obtenerSesion } from '../../utils/ResolverDatasetDeSesion';
import {
  evaluarAptitud,
  esNumericaParaPrediccion,
  registrosCompletos,
  tipoDeProblema,
  MENSAJE_CLASIFICACION_NO_DISPONIBLE,
  MENSAJE_SERIE_NO_DISPONIBLE
} from '../../../domain/services/prediction/AptitudParaPrediccion';
import {
  ajustarModelo,
  compararModelos,
  motivoDeValorInvalido,
  predecir,
  valoresFueraDeRango,
  ModeloAjustado,
  TipoDeModelo
} from '../../../domain/services/prediction/ModelosDeRegresion';
import { sugerirVariablesObjetivo } from '../../../domain/services/variable-detection/VariableObjetivoGenerico';
import { resolverTipoColumnaDetallado } from '../../../domain/services/variable-detection/DetectorDeTipoDeColumna';
import { PrediccionNoDisponibleError, SinModeloDePrediccionElegidoError } from '../../../domain/errors/PrediccionErrors';
import { ColumnaDeDatasetInvalidaError } from '../../../domain/errors/ColumnaDeDatasetInvalidaError';

// Tope de predicciones que se guardan para el informe: las últimas.
export const MAXIMO_DE_PREDICCIONES_GUARDADAS = 20;

function tipoDe(datos: DatosDataset, columna: string) {
  return resolverTipoColumnaDetallado(
    columna,
    datos.filas.map((fila) => fila[columna]),
    datos.tiposCorregidos
  );
}

// RF-125/RF-126: la selección tiene que ser una objetivo numérica y
// predictoras numéricas distintas de ella. Devuelve los registros completos.
export function prepararSeleccion(datos: DatosDataset, { objetivo, predictoras }: SeleccionDeVariables) {
  if (!datos.columnas.includes(objetivo)) throw new ColumnaDeDatasetInvalidaError(`La columna "${objetivo}" no existe en este dataset`);
  const problema = tipoDeProblema(tipoDe(datos, objetivo));
  if (problema === 'clasificacion') throw new PrediccionNoDisponibleError(MENSAJE_CLASIFICACION_NO_DISPONIBLE);
  if (problema === 'serie_de_tiempo') throw new PrediccionNoDisponibleError(MENSAJE_SERIE_NO_DISPONIBLE);
  if (problema !== 'regresion') throw new PrediccionNoDisponibleError(`La columna "${objetivo}" no es apta como variable objetivo`);

  if (predictoras.length === 0) throw new ColumnaDeDatasetInvalidaError('Elegí al menos una predictora');
  if (new Set(predictoras).size !== predictoras.length) throw new ColumnaDeDatasetInvalidaError('Hay predictoras repetidas');
  for (const predictora of predictoras) {
    if (predictora === objetivo) throw new ColumnaDeDatasetInvalidaError('La objetivo no puede ser también predictora');
    if (!datos.columnas.includes(predictora)) throw new ColumnaDeDatasetInvalidaError(`La columna "${predictora}" no existe en este dataset`);
    if (!esNumericaParaPrediccion(tipoDe(datos, predictora))) {
      throw new ColumnaDeDatasetInvalidaError(`La predictora "${predictora}" no es numérica`);
    }
  }
  return registrosCompletos(datos.filas, objetivo, predictoras);
}

export function ajustarComparacion(datos: DatosDataset, seleccion: SeleccionDeVariables): ResultadoDeAjuste {
  const { x, y, descartados } = prepararSeleccion(datos, seleccion);
  return { ...compararModelos(x, y, seleccion.objetivo, seleccion.predictoras), ...seleccion, n: y.length, descartados, x, y };
}

export function ajustarElegido(datos: DatosDataset, seleccion: SeleccionDeVariables & { modelo: TipoDeModelo }): ModeloAjustado {
  const { x, y } = prepararSeleccion(datos, seleccion);
  const resultado = ajustarModelo(seleccion.modelo, x, y, seleccion.objetivo, seleccion.predictoras);
  if (!resultado.aplicable) throw new PrediccionNoDisponibleError(`${resultado.nombre}: No aplicable — ${resultado.motivo}`);
  return resultado;
}

// RF-124 / RF-125 / RF-126.
export class EvaluarAptitudParaPrediccion implements EvaluarAptitudParaPrediccionUseCase {
  constructor(
    private readonly sesionAnalisisStore: SesionAnalisisStore,
    private readonly datasetGenericoRepository: DatasetGenericoRepository
  ) {}

  async ejecutar(analistaId: string, sesionId: string, objetivo?: string): Promise<ResultadoDeAptitud> {
    const datos = obtenerSesion(this.sesionAnalisisStore, analistaId, sesionId);
    if (objetivo !== undefined && !datos.columnas.includes(objetivo)) {
      throw new ColumnaDeDatasetInvalidaError(`La columna "${objetivo}" no existe en este dataset`);
    }
    const dataset = datos.datasetId ? await this.datasetGenericoRepository.buscarPorId(datos.datasetId, analistaId) : null;
    const confirmada = dataset?.variableObjetivo.estado === 'confirmada' ? dataset.variableObjetivo.columna : null;
    const objetivoSugerida = confirmada ?? sugerirVariablesObjetivo(datos.columnas, datos.filas, datos.tiposCorregidos).candidatas[0]?.columna ?? null;

    return {
      ...evaluarAptitud(datos.columnas, datos.filas, objetivo ?? objetivoSugerida, datos.tiposCorregidos),
      objetivoSugerida,
      modeloElegido: datos.prediccion ?? null
    };
  }
}

// RF-127 / RF-128: con una predictora, los cinco modelos; con más, la múltiple.
export class AjustarModelosDePrediccion implements AjustarModelosDePrediccionUseCase {
  constructor(private readonly sesionAnalisisStore: SesionAnalisisStore) {}

  async ejecutar(analistaId: string, sesionId: string, seleccion: SeleccionDeVariables): Promise<ResultadoDeAjuste> {
    return ajustarComparacion(obtenerSesion(this.sesionAnalisisStore, analistaId, sesionId), seleccion);
  }
}

// RF-127: la elección final es del analista. Cambiar de modelo empieza una
// lista de predicciones nueva.
export class ElegirModeloDePrediccion implements ElegirModeloDePrediccionUseCase {
  constructor(private readonly sesionAnalisisStore: SesionAnalisisStore) {}

  async ejecutar(analistaId: string, sesionId: string, seleccion: SeleccionDeVariables & { modelo: TipoDeModelo }): Promise<ModeloAjustado> {
    const modelo = ajustarElegido(obtenerSesion(this.sesionAnalisisStore, analistaId, sesionId), seleccion);
    this.sesionAnalisisStore.actualizarPrediccion(analistaId, sesionId, {
      objetivo: seleccion.objetivo,
      predictoras: [...seleccion.predictoras],
      modelo: seleccion.modelo,
      predicciones: []
    });
    return modelo;
  }
}

// Sección 7: Ŷ con el modelo elegido; fuera de [mín, máx] de alguna
// predictora → «Extrapolación: no fiable».
export class PredecirConModelo implements PredecirConModeloUseCase {
  constructor(private readonly sesionAnalisisStore: SesionAnalisisStore) {}

  async ejecutar(analistaId: string, sesionId: string, valores: number[]): Promise<ResultadoDePrediccion> {
    const datos = obtenerSesion(this.sesionAnalisisStore, analistaId, sesionId);
    const elegido: PrediccionDeSesion | undefined = datos.prediccion;
    if (!elegido) throw new SinModeloDePrediccionElegidoError();
    if (valores.length !== elegido.predictoras.length || valores.some((valor) => !Number.isFinite(valor))) {
      throw new ColumnaDeDatasetInvalidaError(`Ingresá un número para cada predictora: ${elegido.predictoras.join(', ')}`);
    }

    const modelo = ajustarElegido(datos, elegido);
    const invalido = motivoDeValorInvalido(modelo, valores);
    if (invalido) throw new PrediccionNoDisponibleError(`No se puede predecir: ${invalido}`);

    const yEstimado = predecir(modelo, valores);
    const fueraDeRango = valoresFueraDeRango(modelo, valores);
    const predicciones = [...elegido.predicciones, { valores: [...valores], yEstimado, extrapolacion: fueraDeRango.length > 0 }].slice(
      -MAXIMO_DE_PREDICCIONES_GUARDADAS
    );
    this.sesionAnalisisStore.actualizarPrediccion(analistaId, sesionId, { ...elegido, predicciones });

    return { modelo, yEstimado, extrapolacion: fueraDeRango.length > 0, fueraDeRango, predicciones };
  }
}
