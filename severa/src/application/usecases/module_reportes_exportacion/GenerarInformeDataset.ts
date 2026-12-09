import { GenerarInformeDatasetUseCase } from '../../ports/in/module_reportes_exportacion/GenerarInformeDatasetUseCase';
import { SesionAnalisisStore } from '../../ports/out/dataset/SesionAnalisisStore';
import {
  GeneradorDeInformes,
  ArchivoGenerado,
  FormatoDeInforme,
  OpcionesDeInforme,
  OperacionDeLimpiezaEnInforme,
  ProcedenciaDeDatasetEnInforme,
  ClasificacionEnInforme,
  PrediccionEnInforme
} from '../../ports/out/reportes/GeneradorDeInformes';
import { DatasetGenericoRepository } from '../../ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { versionesEnElCamino } from '../../../domain/services/data-cleaning/LinajeDeVersiones';
import { AnalistaRepository } from '../../ports/out/persistencia/repositorios/AnalistaRepository';
import { recopilarDatosDeInformeDataset } from './RecopilarDatosDeInformeDataset';
import { SesionAnalisisNoEncontradaError } from '../../../domain/errors/SesionAnalisisNoEncontradaError';
import { resolverNombreAnalistaParaInforme } from '../../utils/ResolverNombreAnalistaParaInforme';
import { DatasetGenerico } from '../../../domain/entities/DatasetGenerico';
import { clasificarYOrdenar } from '../../../domain/services/classification/ClasificadorDeRiesgoGenerico';
import { ajustarComparacion, ajustarElegido } from '../module_prediccion_modelado/CasosDeUsoDePrediccion';
import { datosDeGraficosDePrediccion } from '../../../domain/services/prediction/GraficosDePrediccion';
import { DatosDataset } from '../../ports/out/dataset/SesionAnalisisStore';

// RF-139: cuántos puestos del ranking van al informe (el resto, en pantalla).
export const PUESTOS_DEL_RANKING_EN_INFORME = 10;

// Mejora 4 (Análisis de Datos General) — Fase 5.
export class GenerarInformeDataset implements GenerarInformeDatasetUseCase {
  constructor(
    private readonly sesionAnalisisStore: SesionAnalisisStore,
    private readonly geradorDeInformes: GeneradorDeInformes,
    private readonly analistaRepository: AnalistaRepository,
    private readonly datasetGenericoRepository: DatasetGenericoRepository
  ) {}

  async ejecutar(analistaId: string, sesionId: string, formato: FormatoDeInforme, opciones: OpcionesDeInforme = {}): Promise<ArchivoGenerado> {
    const datosSesion = this.sesionAnalisisStore.obtener(analistaId, sesionId);
    if (!datosSesion) {
      throw new SesionAnalisisNoEncontradaError();
    }

    const generadoPara = await resolverNombreAnalistaParaInforme(this.analistaRepository, analistaId);
    const datos = recopilarDatosDeInformeDataset(datosSesion.columnas, datosSesion.filas, generadoPara, datosSesion.tiposCorregidos);
    const dataset = datosSesion.datasetId ? await this.datasetGenericoRepository.buscarPorId(datosSesion.datasetId, analistaId) : null;
    const procedencia = dataset ? await this.resolverProcedencia(analistaId, dataset) : undefined;
    const clasificacion = dataset ? resumirClasificacion(dataset, datosSesion.filas) : undefined;
    const prediccion = resumirPrediccion(datosSesion);

    return this.geradorDeInformes.generarInformeEnFormato(
      {
        pipeline: 'generico',
        datos: { ...datos, ...(procedencia ? { procedencia } : {}), ...(clasificacion ? { clasificacion } : {}), ...(prediccion ? { prediccion } : {}) }
      },
      formato,
      opciones
    );
  }

  // RF-123/136: de qué versión son los datos y qué limpieza la produjo. Sale
  // de lo guardado (versiones y bitácora), no de la sesión, para que el
  // informe diga lo mismo que vería el analista en la bitácora. Si el dataset
  // ya no existe se genera el informe igual, sin esa parte.
  private async resolverProcedencia(analistaId: string, dataset: DatasetGenerico): Promise<ProcedenciaDeDatasetEnInforme> {

    let operaciones: OperacionDeLimpiezaEnInforme[] = [];
    if (!dataset.esOriginal) {
      const [versiones, bitacora] = await Promise.all([
        this.datasetGenericoRepository.listarVersiones(dataset.idDelOriginal, analistaId),
        this.datasetGenericoRepository.listarBitacora(dataset.idDelOriginal, analistaId)
      ]);
      const camino = versionesEnElCamino(
        versiones.map((version) => ({ version: version.version, versionBase: version.linaje.versionBase })),
        dataset.version
      );

      // Por versión del camino, y dentro de cada una en el orden en que se
      // aplicaron (la bitácora ya viene ordenada por fecha y secuencia).
      operaciones = camino.flatMap((version) =>
        bitacora
          .filter((entrada) => entrada.versionResultado === version && esOperacionDeLimpieza(entrada.operacion) && entrada.variable !== null)
          .map((entrada) => {
            const valorImputado = entrada.detalle.valorImputado;
            const nota = entrada.detalle.nota;
            return {
              fecha: entrada.fecha,
              versionOrigen: entrada.versionOrigen,
              versionResultado: version,
              operacion: entrada.operacion as OperacionDeLimpiezaEnInforme['operacion'],
              variable: entrada.variable as string,
              registrosAfectados: entrada.registrosAfectados,
              metodo: entrada.metodo,
              ...(typeof valorImputado === 'number' || typeof valorImputado === 'string' || typeof valorImputado === 'boolean' ? { valorImputado } : {}),
              ...(typeof nota === 'string' ? { nota } : {})
            };
          })
      );
    }

    return {
      nombreArchivo: dataset.nombreArchivo,
      version: dataset.version,
      versionBase: dataset.linaje.versionBase,
      operaciones,
      variableObjetivo: dataset.variableObjetivo.estado === 'confirmada' ? dataset.variableObjetivo.columna : null
    };
  }
}

// RF-139 (resumido en el informe): la escala del analista aplicada a los datos
// del informe, sin desempate (el desempate es una elección de la pantalla).
function resumirClasificacion(dataset: DatasetGenerico, filas: Record<string, unknown>[]): ClasificacionEnInforme | undefined {
  const criterio = dataset.criterioClasificacion;
  if (criterio?.tipo !== 'numerica') return undefined;
  const { niveles, sinClasificar, total, ranking } = clasificarYOrdenar(filas, criterio);
  return {
    columna: criterio.nombreColumna,
    columnaClave: dataset.columnaClave,
    niveles,
    sinClasificar,
    total,
    primeros: ranking.slice(0, PUESTOS_DEL_RANKING_EN_INFORME).map((puesto) => ({
      puesto: puesto.puesto,
      fila: puesto.fila,
      valor: puesto.valor,
      nivel: puesto.nivel,
      ...(dataset.columnaClave ? { clave: String(puesto.valores[dataset.columnaClave] ?? '') } : {})
    }))
  };
}

// M-16 (RF-129): el modelo elegido se vuelve a ajustar con los datos de la
// sesión (es determinista). Si ya no se puede (p. ej. se corrigió el tipo de
// una predictora), el informe sale sin esa parte.
function resumirPrediccion(datos: DatosDataset): PrediccionEnInforme | undefined {
  const elegido = datos.prediccion;
  if (!elegido) return undefined;
  try {
    const comparacion = ajustarComparacion(datos, elegido);
    const modelo = ajustarElegido(datos, elegido);
    return {
      objetivo: elegido.objetivo,
      predictoras: elegido.predictoras,
      n: comparacion.n,
      descartados: comparacion.descartados,
      modelo,
      comparacion: elegido.predictoras.length === 1 ? comparacion.modelos : null,
      sugerido: comparacion.sugerido,
      correlacion: comparacion.correlacion,
      predicciones: elegido.predicciones,
      graficos: datosDeGraficosDePrediccion(modelo, comparacion.x, comparacion.y)
    };
  } catch {
    return undefined;
  }
}

function esOperacionDeLimpieza(operacion: string): boolean {
  return operacion === 'eliminar_registros' || operacion === 'eliminar_columna' || operacion === 'imputar';
}
