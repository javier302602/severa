import { Vulnerabilidad } from '../../../../domain/entities/Vulnerabilidad';
import { EntradaRanking } from '../../../../domain/services/classification/MotorDePriorizacion';
import { DiasPorNivel, PlazosDeRemediacion } from '../../../../domain/shared/value-objects/PlazosDeRemediacion';
import { EscalaVigente } from './EscalaDeClasificacionUseCases';

// RF-73: pesos opcionales por llamada (default 0.7/0.3).
//
// RF-71: `plazosDeConsulta` son plazos de prueba que llegan en la petición
// ("¿cómo se vería con estos plazos?"). Son SOLO de consulta: cambian el
// plazo que se muestra de cada entrada, pero nunca deciden qué se avisa
// como vencido ni se registran en alertas_emitidas. Eso lo deciden solo los
// plazos guardados del analista (EscalaVigente.plazos). Pueden venir solo
// algunos niveles: los demás se completan con los guardados, y el conjunto
// se valida con las mismas reglas (PlazosDeRemediacionInvalidosError).
export interface OpcionesGenerarRankingUrgencia {
  plazosDeConsulta?: Partial<DiasPorNivel>;
  pesoCriterio?: number;
  pesoUrgencia?: number;
}

// RF-70 + RF-28/RF-69: el ranking viene con la escala con la que se armaron
// sus niveles, y RF-71 con los plazos con los que se calculó el plazo de
// cada entrada, para que la pantalla diga cuáles fueron.
export interface RankingDeUrgencia {
  escala: EscalaVigente;
  entradas: EntradaRanking[];
  // Los plazos de consulta si vinieron; si no, los guardados.
  plazos: PlazosDeRemediacion;
  plazosDeConsulta: boolean;
}

export interface GenerarRankingUrgenciaUseCase {
  // analistaId cumple doble función: (1) aísla el ranking al catálogo del
  // analista que lo pide (multi-tenancy), y (2) es el destinatario de las
  // alertas de plazo excedido que dispare esta llamada (RF-76).
  // nivel ("carga por etapas"): opcional — si viene, el ranking se genera
  // SOLO sobre ese nivel de riesgo (Bajo, Moderado, Alto, Crítico; se aceptan
  // los nombres viejos), filtrado en SQL por el rango de CVSS que le da la
  // escala del analista, en vez de traer todo el catálogo de una vez.
  ejecutar(
    analistaId: string,
    vulnerabilidades?: Vulnerabilidad[],
    nivel?: string,
    opciones?: OpcionesGenerarRankingUrgencia
  ): Promise<RankingDeUrgencia>;
}
