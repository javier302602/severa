import {
  DeshacerImportacionesUseCase,
  ImportacionesDeshacibles,
  ListarImportacionesDeshaciblesUseCase,
  ResultadoDeDeshacerImportaciones
} from '../../ports/in/module_carga_gestion_datasets/ImportacionesDelCatalogoUseCases';
import {
  IMPORTACIONES_DESHACIBLES,
  ImportacionesDelCatalogoRepository
} from '../../ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';

// RF-22 (M-03): las últimas importaciones del catálogo que se pueden
// deshacer, y deshacerlas. Restaurar el catálogo a como estaba antes de una
// importación = deshacer esa y todas las posteriores, de la más nueva a la
// más vieja (decisión de Angel). El estado y la fecha de remediación actuales
// se conservan.

export class ListarImportacionesDeshacibles implements ListarImportacionesDeshaciblesUseCase {
  constructor(private readonly importaciones: ImportacionesDelCatalogoRepository) {}

  async ejecutar(analistaId: string): Promise<ImportacionesDeshacibles> {
    // Una importación que falló a mitad de camino queda registrada (lo que
    // alcanzó a guardar se puede deshacer) aunque no haya pasado por el
    // recorte; por eso se recorta también acá.
    const importaciones = (await this.importaciones.listar(analistaId)).slice(0, IMPORTACIONES_DESHACIBLES);
    return {
      importaciones,
      maximo: IMPORTACIONES_DESHACIBLES,
      alImportarSeDescarta: importaciones.length >= IMPORTACIONES_DESHACIBLES ? importaciones[importaciones.length - 1] : null
    };
  }
}

export class DeshacerImportaciones implements DeshacerImportacionesUseCase {
  constructor(private readonly importaciones: ImportacionesDelCatalogoRepository) {}

  async ejecutar(analistaId: string, importacionId: number): Promise<ResultadoDeDeshacerImportaciones> {
    return { deshechas: await this.importaciones.deshacerDesde(analistaId, importacionId) };
  }
}
