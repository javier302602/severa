import { randomUUID } from 'crypto';
import {
  DestinoDeCarga,
  EliminarCargaDeDatasetUseCase,
  ListarSeriesDeDatasetsUseCase,
  MoverCargaDeSerieUseCase,
  ResultadoDeEliminarCarga,
  ResultadoDeMoverCarga,
  ResumenDeCarga,
  ResumenDeSerie
} from '../../ports/in/module_carga_gestion_datasets/SeriesDeDatasetsUseCases';
import { DatasetGenericoRepository } from '../../ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { SerieDeDatasetsRepository } from '../../ports/out/persistencia/repositorios/SerieDeDatasetsRepository';
import { DatasetGenerico } from '../../../domain/entities/DatasetGenerico';
import { DatasetGenericoNoEncontradoError } from '../../../domain/errors/DatasetGenericoNoEncontradoError';
import {
  ConfirmacionDeBorradoIncorrectaError,
  OperacionSobreCargaInvalidaError,
  SerieDeDatasetsNoEncontradaError
} from '../../../domain/errors/SeriesDeDatasetsErrors';
import { diferenciasEntreCargas } from '../../../domain/services/series-de-datasets/SeriesDeDatasets';

// RF-22 (M-03): las cargas sucesivas de un mismo dataset, juntas y con sus
// diferencias. "Restaurar" una carga anterior es abrirla (POST
// /analisis-datos/:datasetId/abrir, que ya existía): no hay carga "vigente"
// que cambiar (decisión de Angel).

// Las cargas originales del analista que no estén en ninguna serie (no
// debería haber: la migración 021 y cada carga nueva les dan una) se muestran
// solas, como una serie de una, en vez de desaparecer de la lista.
const PREFIJO_SIN_SERIE = 'sin-serie:';

async function cargaDelAnalista(datasets: DatasetGenericoRepository, analistaId: string, datasetId: string): Promise<DatasetGenerico> {
  const dataset = await datasets.buscarPorId(datasetId, analistaId);
  if (!dataset) throw new DatasetGenericoNoEncontradoError();
  return dataset;
}

export class ListarSeriesDeDatasets implements ListarSeriesDeDatasetsUseCase {
  constructor(
    private readonly datasets: DatasetGenericoRepository,
    private readonly series: SerieDeDatasetsRepository
  ) {}

  async ejecutar(analistaId: string): Promise<ResumenDeSerie[]> {
    const [todos, series] = await Promise.all([this.datasets.listarTodos(analistaId), this.series.listar(analistaId)]);

    const familias = new Map<string, DatasetGenerico[]>();
    todos.forEach((dataset) => familias.set(dataset.idDelOriginal, [...(familias.get(dataset.idDelOriginal) ?? []), dataset]));
    const originales = new Map(todos.filter((dataset) => dataset.esOriginal).map((dataset) => [dataset.id, dataset]));

    const agrupadas: Array<{ serieId: string; nombre: string; cargas: DatasetGenerico[] }> = series.map((serie) => ({
      serieId: serie.id,
      nombre: serie.nombre,
      cargas: serie.cargas.map((id) => originales.get(id)).filter((carga): carga is DatasetGenerico => carga !== undefined)
    }));
    const enAlgunaSerie = new Set(series.flatMap((serie) => serie.cargas));
    originales.forEach((carga) => {
      if (!enAlgunaSerie.has(carga.id)) {
        agrupadas.push({ serieId: `${PREFIJO_SIN_SERIE}${carga.id}`, nombre: carga.nombreArchivo, cargas: [carga] });
      }
    });

    const resumenes = agrupadas
      .filter((serie) => serie.cargas.length > 0)
      .map((serie) => {
        const cargas = [...serie.cargas].sort((a, b) => a.fechaCarga.getTime() - b.fechaCarga.getTime() || a.id.localeCompare(b.id));
        return {
          serieId: serie.serieId,
          nombre: serie.nombre,
          cargas: cargas.map((carga, indice): ResumenDeCarga => {
            const familia = familias.get(carga.id) ?? [carga];
            const ultima = familia.reduce((mayor, dataset) => (dataset.version > mayor.version ? dataset : mayor));
            const anterior = indice > 0 ? cargas[indice - 1] : null;
            return {
              datasetId: carga.id,
              numero: indice + 1,
              nombreArchivo: carga.nombreArchivo,
              fechaCarga: carga.fechaCarga,
              totalFilas: carga.totalFilas,
              columnas: carga.columnas,
              versionesProcesadas: familia.length - 1,
              ultimaVersion: { datasetId: ultima.id, version: ultima.version, fecha: ultima.fechaCarga },
              diferencias: anterior ? diferenciasEntreCargas(anterior, carga) : null
            };
          })
        };
      });

    const masReciente = (serie: ResumenDeSerie) => serie.cargas[serie.cargas.length - 1].fechaCarga.getTime();
    return resumenes.sort((a, b) => masReciente(b) - masReciente(a));
  }
}

export class MoverCargaDeSerie implements MoverCargaDeSerieUseCase {
  constructor(
    private readonly datasets: DatasetGenericoRepository,
    private readonly series: SerieDeDatasetsRepository
  ) {}

  async ejecutar(analistaId: string, datasetId: string, destino: DestinoDeCarga): Promise<ResultadoDeMoverCarga> {
    const carga = await cargaDelAnalista(this.datasets, analistaId, datasetId);
    if (!carga.esOriginal) {
      throw new OperacionSobreCargaInvalidaError(
        'Las versiones procesadas van con su carga: para cambiarla de serie, mové la carga original.'
      );
    }

    const anterior = await this.series.serieDeLaCarga(carga.id, analistaId);
    const resumenAnterior = anterior ? { serieId: anterior.id, nombre: anterior.nombre } : null;

    let nueva: { serieId: string; nombre: string };
    if ('nuevaSerie' in destino) {
      const nombre = destino.nuevaSerie.trim();
      if (nombre.length === 0) {
        throw new OperacionSobreCargaInvalidaError('Poné un nombre para la serie nueva.');
      }
      nueva = { serieId: randomUUID(), nombre };
      await this.series.crear({ id: nueva.serieId, analistaId, nombre, fechaCreacion: new Date() });
    } else {
      const existente = await this.series.buscarPorId(destino.serieId, analistaId);
      if (!existente) throw new SerieDeDatasetsNoEncontradaError();
      nueva = { serieId: existente.id, nombre: existente.nombre };
      if (anterior && anterior.id === existente.id) {
        return {
          datasetId: carga.id,
          nombreArchivo: carga.nombreArchivo,
          serieAnterior: resumenAnterior,
          serieNueva: nueva,
          serieAnteriorDescartada: false,
          huboCambio: false
        };
      }
    }

    await this.series.asignarCarga(carga.id, nueva.serieId, analistaId);
    const serieAnteriorDescartada = anterior ? await this.series.descartarSiVacia(anterior.id, analistaId) : false;

    return { datasetId: carga.id, nombreArchivo: carga.nombreArchivo, serieAnterior: resumenAnterior, serieNueva: nueva, serieAnteriorDescartada, huboCambio: true };
  }
}

export class EliminarCargaDeDataset implements EliminarCargaDeDatasetUseCase {
  constructor(
    private readonly datasets: DatasetGenericoRepository,
    private readonly series: SerieDeDatasetsRepository
  ) {}

  async ejecutar(analistaId: string, datasetId: string, confirmacion: string): Promise<ResultadoDeEliminarCarga> {
    const carga = await cargaDelAnalista(this.datasets, analistaId, datasetId);
    if (!carga.esOriginal) {
      throw new OperacionSobreCargaInvalidaError(
        'Una versión procesada no se borra sola: se borra la carga original, con todas sus versiones.'
      );
    }
    // Exacto, sin recortar ni ignorar mayúsculas: es la confirmación de un
    // borrado que no se puede deshacer.
    if (confirmacion !== carga.nombreArchivo) {
      throw new ConfirmacionDeBorradoIncorrectaError(carga.nombreArchivo);
    }

    const versiones = await this.datasets.listarVersiones(carga.id, analistaId);
    const serie = await this.series.serieDeLaCarga(carga.id, analistaId);

    const borrada = await this.datasets.eliminarCarga(carga.id, analistaId);
    if (!borrada) throw new DatasetGenericoNoEncontradoError();
    const serieDescartada = serie ? await this.series.descartarSiVacia(serie.id, analistaId) : false;

    return {
      datasetId: carga.id,
      nombreArchivo: carga.nombreArchivo,
      totalFilas: carga.totalFilas,
      versionesProcesadasEliminadas: versiones.filter((version) => !version.esOriginal).length,
      serie: serie ? { serieId: serie.id, nombre: serie.nombre } : null,
      serieDescartada
    };
  }
}
