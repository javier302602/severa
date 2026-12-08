import { ConfigurarUmbralCriticoUseCase, UmbralCriticoVigente } from '../../ports/in/module_notificaciones_alertas/ConfigurarUmbralCriticoUseCase';
import { AnalistaRepository } from '../../ports/out/persistencia/repositorios/AnalistaRepository';
import { EscalaDeClasificacionRepository } from '../../ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { VariableNumericaVulnerabilidad, esVariableNumericaValida } from '../../../domain/services/classification/VariablesVulnerabilidad';
import { criterioDeCriticas } from '../../../domain/services/DetectorDeEventosNotificables';
import { VariableDeConsultaInvalidaError } from '../../../domain/errors/VariableDeConsultaInvalidaError';
import { escalaVigente } from '../module_priorizacion_clasificacion/EscalaDeClasificacion';

// RF-99 (M-13, retoma): valida contra VariableNumericaVulnerabilidad (M-04)
// tal cual — mismo conjunto que ya usa FiltrarPorRangoDeVariable, sin
// inventar una tercera unión de variables válidas.
export class ConfigurarUmbralCritico implements ConfigurarUmbralCriticoUseCase {
  constructor(
    private readonly analistaRepository: AnalistaRepository,
    private readonly escalaRepository: EscalaDeClasificacionRepository
  ) {}

  async ejecutar(analistaId: string, variable: string, valor: number): Promise<void> {
    if (!esVariableNumericaValida(variable)) {
      throw new VariableDeConsultaInvalidaError(`"${variable}" no es una variable numérica válida (cvssScore, diasParaParche)`);
    }
    if (!Number.isFinite(valor)) {
      throw new VariableDeConsultaInvalidaError(`"${valor}" no es un umbral numérico válido`);
    }

    await this.analistaRepository.actualizarUmbralCritico(analistaId, variable as VariableNumericaVulnerabilidad, valor);
  }

  async quitar(analistaId: string): Promise<void> {
    await this.analistaRepository.actualizarUmbralCritico(analistaId, null, null);
  }

  // La misma regla que aplica la importación (ImportarDatasetConAuditoria.
  // criterioDeCriticas), para que la pantalla diga exactamente la que se usa.
  async consultar(analistaId: string): Promise<UmbralCriticoVigente> {
    const umbralPropio = await this.analistaRepository.obtenerUmbralCritico(analistaId);
    const { escala } = await escalaVigente(this.escalaRepository, analistaId);
    return { umbralPropio, corteDeLaEscala: escala.cortes.critico, descripcion: criterioDeCriticas(umbralPropio, escala).descripcion };
  }
}
