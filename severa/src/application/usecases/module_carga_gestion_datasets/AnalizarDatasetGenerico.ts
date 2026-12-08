import { randomUUID } from 'crypto';
import { LectorDatasetGenerico } from '../../../infrastructure/adapters/out/dataset/parsers/LectorDatasetGenerico';
import { resumirLectura } from '../../../infrastructure/adapters/out/dataset/parsers/LecturaDeTextoDelimitado';
import { AnalizarDatasetGenericoUseCase, ResultadoAnalisisDataset } from '../../ports/in/module_carga_gestion_datasets/AnalizarDatasetGenericoUseCase';
import { analizarDataset } from '../../../domain/services/data-cleaning/CalidadDeDatosGenerico';
import { calcularEstadisticasDescriptivas } from '../../../domain/services/descriptive-statistics/EstadisticasDescriptivasGenerico';
import { SesionAnalisisStore } from '../../ports/out/dataset/SesionAnalisisStore';
import { DatasetGenericoRepository } from '../../ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { DatasetGenerico, LINAJE_DE_ORIGINAL, VARIABLE_OBJETIVO_PENDIENTE } from '../../../domain/entities/DatasetGenerico';
import { RegistroDatasetGenerico } from '../../../domain/entities/RegistroDatasetGenerico';
import { calcularHashSha256Archivo } from '../../utils/CalcularHashSha256Archivo';
import { SerieDeDatasetsRepository } from '../../ports/out/persistencia/repositorios/SerieDeDatasetsRepository';
import { SerieParaSugerir, SugerenciaDeSerie, sugerirSerie } from '../../../domain/services/series-de-datasets/SeriesDeDatasets';

// Tamaño de lote para guardarRegistros() — mismo criterio que ImportarDataset.ts
// (TAMANO_DE_LOTE): con JSONB por fila hay incluso más margen (5 parámetros
// por fila acá vs. 10 en vulnerabilidades), pero se mantiene el mismo número
// por consistencia, no por necesidad de ajustarlo.
const TAMANO_DE_LOTE = 1000;

// Mejora 4 — Fase 2, generalizada para persistir (M-03). Sin persistencia
// en base de datos era la decisión de v1: ahora además de crear la sesión
// efímera (Fase 3/4/5 siguen leyendo de ahí sin cambios) también persiste el
// dataset completo en datasets_genericos/registros_datasets_genericos, para
// que sobreviva más allá de los 30 minutos de TTL y pueda exportarse
// (RF-24) o quedar en un historial futuro.
export class AnalizarDatasetGenerico implements AnalizarDatasetGenericoUseCase {
  constructor(
    private readonly lectorDatasetGenerico: LectorDatasetGenerico,
    private readonly sesionAnalisisStore: SesionAnalisisStore,
    private readonly datasetGenericoRepository: DatasetGenericoRepository,
    private readonly serieDeDatasetsRepository: SerieDeDatasetsRepository
  ) {}

  // RF-22: la serie que más se parece a la carga nueva, entre las que el
  // analista ya tiene (todavía sin la serie propia de esta carga). Solo una
  // sugerencia: la carga no se mueve hasta que el analista la confirme.
  private async sugerirSerie(analistaId: string, nombreArchivo: string, columnas: string[]): Promise<SugerenciaDeSerie | null> {
    const [series, todos] = await Promise.all([this.serieDeDatasetsRepository.listar(analistaId), this.datasetGenericoRepository.listarTodos(analistaId)]);
    const originales = new Map(todos.filter((dataset) => dataset.esOriginal).map((dataset) => [dataset.id, dataset]));

    const candidatas: Array<SerieParaSugerir & { ultima: number }> = series.map((serie) => {
      const cargas = serie.cargas.map((id) => originales.get(id)).filter((carga): carga is DatasetGenerico => carga !== undefined);
      return {
        serieId: serie.id,
        nombre: serie.nombre,
        cargas: cargas.map((carga) => ({ nombreArchivo: carga.nombreArchivo, columnas: carga.columnas })),
        ultima: Math.max(0, ...cargas.map((carga) => carga.fechaCarga.getTime()))
      };
    });
    // Ante un empate gana la serie con la carga más reciente.
    return sugerirSerie({ nombreArchivo, columnas }, candidatas.sort((a, b) => b.ultima - a.ultima));
  }

  async ejecutar(rutaArchivo: string, analistaId: string, nombreArchivoOriginal: string): Promise<ResultadoAnalisisDataset> {
    // RF-135: se calcula ANTES de parsear, sobre el archivo tal como llegó —
    // el controller solo borra rutaArchivo en su finally, después de que este
    // método termina, así que el archivo sigue existiendo en disco acá.
    const hashOriginalSha256 = await calcularHashSha256Archivo(rutaArchivo);
    const { columnas, filas, lectura } = this.lectorDatasetGenerico.leerArchivo(rutaArchivo);
    const diagnostico = analizarDataset(columnas, filas);
    // RF-112: mismo cálculo que ya corría GET /estadisticas-descriptivas, acá
    // se hace con las mismas columnas/filas ya en memoria (sin releer nada)
    // para consolidarlo en la respuesta de /analizar.
    const perfilVariables = calcularEstadisticasDescriptivas(columnas, filas);

    const sugerenciaDeSerie = await this.sugerirSerie(analistaId, nombreArchivoOriginal, columnas);

    const datasetId = randomUUID();
    const fechaCarga = new Date();
    await this.datasetGenericoRepository.guardar(
      new DatasetGenerico(
        datasetId, analistaId, nombreArchivoOriginal, columnas, 'archivo', null, diagnostico.filasDuplicadas,
        fechaCarga, null, null, hashOriginalSha256, LINAJE_DE_ORIGINAL, {}, VARIABLE_OBJETIVO_PENDIENTE, filas.length
      )
    );

    // RF-22: toda carga nueva entra en una serie propia, con el nombre del
    // archivo. Pasar a la serie sugerida es una decisión del analista (PUT
    // /analisis-datos/:datasetId/serie), nunca automática.
    const serie = { serieId: randomUUID(), nombre: nombreArchivoOriginal };
    await this.serieDeDatasetsRepository.crear({ id: serie.serieId, analistaId, nombre: serie.nombre, fechaCreacion: fechaCarga });
    await this.serieDeDatasetsRepository.asignarCarga(datasetId, serie.serieId, analistaId);

    // `posicion` conserva el orden del archivo: es el orden en que el dataset
    // se exporta y se vuelve a abrir (antes salía ordenado por un id al azar).
    for (let inicio = 0; inicio < filas.length; inicio += TAMANO_DE_LOTE) {
      const lote = filas
        .slice(inicio, inicio + TAMANO_DE_LOTE)
        .map((valores, indice) => new RegistroDatasetGenerico(randomUUID(), datasetId, analistaId, valores, new Date(), inicio + indice));
      await this.datasetGenericoRepository.guardarRegistros(lote);
    }

    // La sesión se crea al final y sabe a qué dataset persistido corresponde:
    // es lo que permite que corregir un tipo o limpiar los datos desde la
    // sesión quede guardado y en la bitácora de ese dataset (M-14/M-15,
    // Ronda 2).
    const sesionId = this.sesionAnalisisStore.crear(analistaId, { columnas, filas, datasetId });

    return {
      diagnostico,
      perfilVariables,
      sesionId,
      datasetId,
      lectura: lectura ? resumirLectura(lectura) : null,
      serie,
      sugerenciaDeSerie
    };
  }
}
