import { randomUUID } from 'crypto';
import {
  EliminarCargaDeDatasetConAuditoria,
  MoverCargaDeSerieConAuditoria
} from '../../../../src/application/usecases/module_seguridad_auditoria/decoradores/SeriesDeDatasetsConAuditoria';
import { EliminarCargaDeDataset, MoverCargaDeSerie } from '../../../../src/application/usecases/module_carga_gestion_datasets/SeriesDeDatasets';
import { AuditoriaRepository } from '../../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { DatasetGenerico, LINAJE_DE_ORIGINAL, VARIABLE_OBJETIVO_PENDIENTE } from '../../../../src/domain/entities/DatasetGenerico';
import { ConfirmacionDeBorradoIncorrectaError } from '../../../../src/domain/errors/SeriesDeDatasetsErrors';
import { DatasetGenericoRepositoryEnMemoria } from '../../../dobles/DatasetGenericoRepositoryEnMemoria';
import { SerieDeDatasetsRepositoryEnMemoria } from '../../../dobles/SerieDeDatasetsRepositoryEnMemoria';

// RF-22 + RF-138: mover una carga de serie y borrar una carga quedan en la
// auditoría central, con el id de la carga. Sobre los casos de uso reales.
const A = 'analista-A';

function auditoriaFalsa(): jest.Mocked<AuditoriaRepository> {
  return { registrar: jest.fn().mockResolvedValue(undefined), listar: jest.fn().mockResolvedValue([]) };
}

async function preparar() {
  const datasets = new DatasetGenericoRepositoryEnMemoria();
  const series = new SerieDeDatasetsRepositoryEnMemoria(datasets);
  const auditoria = auditoriaFalsa();

  async function cargar(nombre: string, fecha: string, serieId?: string): Promise<{ carga: DatasetGenerico; serieId: string }> {
    const carga = new DatasetGenerico(
      randomUUID(), A, nombre, ['X'], 'archivo', null, 0, new Date(fecha), null, null, null, LINAJE_DE_ORIGINAL, {}, VARIABLE_OBJETIVO_PENDIENTE, 5
    );
    await datasets.guardar(carga);
    const id = serieId ?? randomUUID();
    if (!serieId) await series.crear({ id, analistaId: A, nombre, fechaCreacion: carga.fechaCarga });
    await series.asignarCarga(carga.id, id, A);
    return { carga, serieId: id };
  }

  return {
    datasets,
    auditoria,
    cargar,
    mover: new MoverCargaDeSerieConAuditoria(new MoverCargaDeSerie(datasets, series), auditoria),
    eliminar: new EliminarCargaDeDatasetConAuditoria(new EliminarCargaDeDataset(datasets, series), auditoria)
  };
}

describe('MoverCargaDeSerieConAuditoria', () => {
  test('audita de qué serie a cuál pasó la carga, con el id de la carga', async () => {
    const { cargar, mover, auditoria } = await preparar();
    const marzo = await cargar('marzo.csv', '2026-03-01T00:00:00Z');
    const abril = await cargar('abril.csv', '2026-04-01T00:00:00Z');

    await mover.ejecutar(A, abril.carga.id, { serieId: marzo.serieId });

    expect(auditoria.registrar).toHaveBeenCalledWith({
      usuario: A,
      accion: 'MoverCargaDeSerie',
      detalle: '"abril.csv" pasa de la serie «abril.csv» a la serie «marzo.csv»; la serie anterior quedó vacía y se descartó',
      datasetId: abril.carga.id
    });
  });

  test('a una serie nueva lo dice; si no hubo cambio, no audita nada', async () => {
    const { cargar, mover, auditoria } = await preparar();
    const enero = await cargar('enero.csv', '2026-01-01T00:00:00Z');
    await cargar('febrero.csv', '2026-02-01T00:00:00Z', enero.serieId);

    await mover.ejecutar(A, enero.carga.id, { serieId: enero.serieId });
    expect(auditoria.registrar).not.toHaveBeenCalled();

    await mover.ejecutar(A, enero.carga.id, { nuevaSerie: 'Encuesta' });
    expect(auditoria.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ detalle: '"enero.csv" pasa de la serie «enero.csv» a la serie «Encuesta» (serie nueva)' })
    );
  });
});

describe('EliminarCargaDeDatasetConAuditoria', () => {
  test('audita el borrado con lo que se fue, con el id de la carga', async () => {
    const { cargar, datasets, eliminar, auditoria } = await preparar();
    const { carga } = await cargar('ventas.csv', '2026-01-01T00:00:00Z');
    await datasets.crearVersionProcesada({
      base: carga,
      columnas: ['X'],
      filas: [{ X: 1 }],
      filasDuplicadas: 0,
      tiposCorregidos: {},
      operaciones: [],
      fecha: new Date('2026-01-02T00:00:00Z')
    });

    await eliminar.ejecutar(A, carga.id, 'ventas.csv');

    expect(auditoria.registrar).toHaveBeenCalledWith({
      usuario: A,
      accion: 'EliminarDatasetGenerico',
      detalle:
        '"ventas.csv" borrado con todo su árbol de limpieza: 5 fila(s), 1 versión(es) procesada(s); ' +
        'era de la serie «ventas.csv», que quedó vacía y se descartó',
      datasetId: carga.id
    });
  });

  test('si la confirmación no coincide, no se borra ni se audita nada', async () => {
    const { cargar, datasets, eliminar, auditoria } = await preparar();
    const { carga } = await cargar('ventas.csv', '2026-01-01T00:00:00Z');

    await expect(eliminar.ejecutar(A, carga.id, 'ventas')).rejects.toThrow(ConfirmacionDeBorradoIncorrectaError);
    expect(auditoria.registrar).not.toHaveBeenCalled();
    expect(await datasets.buscarPorId(carga.id, A)).not.toBeNull();
  });
});
