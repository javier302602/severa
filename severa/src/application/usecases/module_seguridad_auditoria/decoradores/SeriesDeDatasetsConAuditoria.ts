import { AuditoriaRepository } from '../../../ports/out/persistencia/repositorios/AuditoriaRepository';
import {
  DestinoDeCarga,
  EliminarCargaDeDatasetUseCase,
  MoverCargaDeSerieUseCase,
  ResultadoDeEliminarCarga,
  ResultadoDeMoverCarga
} from '../../../ports/in/module_carga_gestion_datasets/SeriesDeDatasetsUseCases';

// RF-22 + RF-138: mover una carga de serie y borrar una carga quedan en la
// auditoría central, con el id de la carga en `datasetId` — el mismo id con
// el que se auditó su carga, sus limpiezas y sus exportaciones. El registro
// de auditoría no tiene clave foránea al dataset (migración 016): sobrevive
// al borrado, que es lo que pidió Angel.

export class MoverCargaDeSerieConAuditoria implements MoverCargaDeSerieUseCase {
  constructor(
    private readonly usecase: MoverCargaDeSerieUseCase,
    private readonly auditoriaRepository: AuditoriaRepository
  ) {}

  async ejecutar(analistaId: string, datasetId: string, destino: DestinoDeCarga): Promise<ResultadoDeMoverCarga> {
    const resultado = await this.usecase.ejecutar(analistaId, datasetId, destino);

    if (resultado.huboCambio) {
      const desde = resultado.serieAnterior ? `de la serie «${resultado.serieAnterior.nombre}»` : 'sin serie';
      const nueva = 'nuevaSerie' in destino ? ' (serie nueva)' : '';
      await this.auditoriaRepository.registrar({
        usuario: analistaId,
        accion: 'MoverCargaDeSerie',
        detalle:
          `"${resultado.nombreArchivo}" pasa ${desde} a la serie «${resultado.serieNueva.nombre}»${nueva}` +
          (resultado.serieAnteriorDescartada ? '; la serie anterior quedó vacía y se descartó' : ''),
        datasetId: resultado.datasetId
      });
    }

    return resultado;
  }
}

export class EliminarCargaDeDatasetConAuditoria implements EliminarCargaDeDatasetUseCase {
  constructor(
    private readonly usecase: EliminarCargaDeDatasetUseCase,
    private readonly auditoriaRepository: AuditoriaRepository
  ) {}

  async ejecutar(analistaId: string, datasetId: string, confirmacion: string): Promise<ResultadoDeEliminarCarga> {
    const resultado = await this.usecase.ejecutar(analistaId, datasetId, confirmacion);

    await this.auditoriaRepository.registrar({
      usuario: analistaId,
      accion: 'EliminarDatasetGenerico',
      detalle:
        `"${resultado.nombreArchivo}" borrado con todo su árbol de limpieza: ` +
        `${resultado.totalFilas ?? 'sin dato de'} fila(s), ${resultado.versionesProcesadasEliminadas} versión(es) procesada(s)` +
        (resultado.serie ? `; era de la serie «${resultado.serie.nombre}»` : '') +
        (resultado.serieDescartada ? ', que quedó vacía y se descartó' : ''),
      datasetId: resultado.datasetId
    });

    return resultado;
  }
}
