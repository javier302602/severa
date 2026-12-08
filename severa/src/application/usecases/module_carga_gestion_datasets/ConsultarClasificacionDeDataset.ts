import {
  ConsultarClasificacionDeDatasetUseCase,
  OpcionesDeClasificacion,
  ResultadoDeClasificacion,
  ColumnaNumericaDisponible
} from '../../ports/in/module_carga_gestion_datasets/ConsultarClasificacionDeDatasetUseCase';
import { DatasetGenericoRepository } from '../../ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { DatasetGenericoNoEncontradoError } from '../../../domain/errors/DatasetGenericoNoEncontradoError';
import { ColumnaDeDatasetInvalidaError } from '../../../domain/errors/ColumnaDeDatasetInvalidaError';
import { esNumerico, resolverTipoColumna } from '../../../domain/services/variable-detection/DetectorDeTipoDeColumna';
import { clasificarYOrdenar } from '../../../domain/services/classification/ClasificadorDeRiesgoGenerico';

export const LIMITE_DEL_RANKING = 100;
const LIMITE_MAXIMO_DEL_RANKING = 1000;

// RF-139 + RF-69/70 (camino genérico): aplica el criterio que el analista
// guardó (PATCH .../criterio-clasificacion) a las filas del dataset: cuántas
// caen en cada nivel y el ranking de mayor a menor. Solo lee; el desempate no
// se guarda, es una elección de la consulta.
export class ConsultarClasificacionDeDataset implements ConsultarClasificacionDeDatasetUseCase {
  constructor(private readonly datasetGenericoRepository: DatasetGenericoRepository) {}

  async ejecutar(datasetId: string, analistaId: string, opciones: OpcionesDeClasificacion = {}): Promise<ResultadoDeClasificacion> {
    const dataset = await this.datasetGenericoRepository.buscarPorId(datasetId, analistaId);
    if (!dataset) throw new DatasetGenericoNoEncontradoError();

    const registros = await this.datasetGenericoRepository.listarRegistros(datasetId, analistaId);
    const filas = registros.map((registro) => registro.valores);
    const columnasNumericas: ColumnaNumericaDisponible[] = dataset.columnas
      .filter((columna) => resolverTipoColumna(columna, filas.map((fila) => fila[columna]), dataset.tiposCorregidos) === 'numerica')
      .map((columna) => {
        const numeros = filas.map((fila) => fila[columna]).filter(esNumerico).map(Number);
        return {
          nombre: columna,
          minimo: numeros.length ? numeros.reduce((a, b) => Math.min(a, b)) : null,
          maximo: numeros.length ? numeros.reduce((a, b) => Math.max(a, b)) : null
        };
      });

    const criterio = dataset.criterioClasificacion;
    const { desempate } = opciones;
    if (desempate !== undefined) {
      if (!columnasNumericas.some((columna) => columna.nombre === desempate)) {
        throw new ColumnaDeDatasetInvalidaError(`La columna de desempate "${desempate}" no es una columna numérica de este dataset`);
      }
      if (desempate === criterio?.nombreColumna) {
        throw new ColumnaDeDatasetInvalidaError('La columna de desempate tiene que ser distinta de la que clasifica');
      }
    }

    const limite = Math.min(Math.max(Math.trunc(opciones.limite ?? LIMITE_DEL_RANKING), 1), LIMITE_MAXIMO_DEL_RANKING);
    let clasificacion = null;
    if (criterio?.tipo === 'numerica') {
      const completa = clasificarYOrdenar(filas, criterio, desempate);
      clasificacion = { ...completa, ranking: completa.ranking.slice(0, limite) };
    }

    return { criterio: criterio?.toJSON() ?? null, columnaClave: dataset.columnaClave, columnasNumericas, clasificacion };
  }
}
