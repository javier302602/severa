import { AuditoriaRepository } from '../../../ports/out/persistencia/repositorios/AuditoriaRepository';
import {
  GuardarEscalaDeClasificacionUseCase,
  RestablecerEscalaDeClasificacionUseCase,
  ResultadoCambioDeEscala
} from '../../../ports/in/module_priorizacion_clasificacion/EscalaDeClasificacionUseCases';
import { CortesDeClasificacion } from '../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { DiasPorNivel } from '../../../../domain/shared/value-objects/PlazosDeRemediacion';

// RF-28 / RF-69: cambiar la escala cambia cómo se clasifica todo el catálogo
// del analista (filtros, ranking, plazos, informes), así que queda en la
// auditoría con la escala anterior y la nueva. RF-71 / RF-100: lo mismo con
// los plazos de remediación, que deciden qué se avisa como vencido. El
// detalle nombra solo lo que cambió. Un pedido que no cambia nada no se
// audita.
function auditar(auditoriaRepository: AuditoriaRepository, analistaId: string, accion: string, resultado: ResultadoCambioDeEscala) {
  const { anterior } = resultado;
  const cambios: string[] = [];
  if (!anterior.escala.esIgualA(resultado.escala)) cambios.push(`${anterior.escala.describir()} → ${resultado.escala.describir()}`);
  if (!anterior.plazos.esIgualA(resultado.plazos)) cambios.push(`${anterior.plazos.describir()} → ${resultado.plazos.describir()}`);
  return auditoriaRepository.registrar({ usuario: analistaId, accion, detalle: cambios.join('; ') });
}

export class GuardarEscalaDeClasificacionConAuditoria implements GuardarEscalaDeClasificacionUseCase {
  constructor(
    private readonly usecase: GuardarEscalaDeClasificacionUseCase,
    private readonly auditoriaRepository: AuditoriaRepository
  ) {}

  async ejecutar(analistaId: string, cortes: CortesDeClasificacion, plazos?: DiasPorNivel): Promise<ResultadoCambioDeEscala> {
    const resultado = await this.usecase.ejecutar(analistaId, cortes, plazos);
    if (resultado.huboCambio) await auditar(this.auditoriaRepository, analistaId, 'ConfigurarEscalaDeClasificacion', resultado);
    return resultado;
  }
}

export class RestablecerEscalaDeClasificacionConAuditoria implements RestablecerEscalaDeClasificacionUseCase {
  constructor(
    private readonly usecase: RestablecerEscalaDeClasificacionUseCase,
    private readonly auditoriaRepository: AuditoriaRepository
  ) {}

  async ejecutar(analistaId: string): Promise<ResultadoCambioDeEscala> {
    const resultado = await this.usecase.ejecutar(analistaId);
    if (resultado.huboCambio) await auditar(this.auditoriaRepository, analistaId, 'RestablecerEscalaDeClasificacion', resultado);
    return resultado;
  }
}
