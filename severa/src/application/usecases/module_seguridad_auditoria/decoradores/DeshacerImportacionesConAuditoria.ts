import { AuditoriaRepository } from '../../../ports/out/persistencia/repositorios/AuditoriaRepository';
import {
  DeshacerImportacionesUseCase,
  ResultadoDeDeshacerImportaciones
} from '../../../ports/in/module_carga_gestion_datasets/ImportacionesDelCatalogoUseCases';

// RF-22 + RF-94: deshacer importaciones cambia el catálogo como una
// importación: queda en la auditoría, una entrada por importación deshecha,
// en el orden en que se deshicieron (de la más nueva a la más vieja).
export class DeshacerImportacionesConAuditoria implements DeshacerImportacionesUseCase {
  constructor(
    private readonly usecase: DeshacerImportacionesUseCase,
    private readonly auditoriaRepository: AuditoriaRepository
  ) {}

  async ejecutar(analistaId: string, importacionId: number): Promise<ResultadoDeDeshacerImportaciones> {
    const resultado = await this.usecase.ejecutar(analistaId, importacionId);

    for (const deshecha of resultado.deshechas) {
      await this.auditoriaRepository.registrar({
        usuario: analistaId,
        accion: 'DeshacerImportacion',
        detalle:
          `Importación de ${deshecha.fecha.toISOString()} (origen: ${deshecha.origen}) deshecha: ` +
          `${deshecha.quitadas} CVE quitado(s), ${deshecha.restauradas} CVE con sus valores anteriores; ` +
          'el estado y la fecha de remediación se conservaron'
      });
    }

    return resultado;
  }
}
