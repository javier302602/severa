import {
  EscalaVigente,
  GuardarEscalaDeClasificacionUseCase,
  ObtenerEscalaDeClasificacionUseCase,
  RestablecerEscalaDeClasificacionUseCase,
  ResultadoCambioDeEscala,
  VulnerabilidadClasificada
} from '../../ports/in/module_priorizacion_clasificacion/EscalaDeClasificacionUseCases';
import { EscalaDeClasificacionRepository } from '../../ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { CortesDeClasificacion, EscalaDeClasificacion } from '../../../domain/shared/value-objects/EscalaDeClasificacion';
import { DiasPorNivel, PlazosDeRemediacion } from '../../../domain/shared/value-objects/PlazosDeRemediacion';
import { Vulnerabilidad } from '../../../domain/entities/Vulnerabilidad';

// RF-28 / RF-69 (M-04, M-09), "Modo B": el analista define los cortes de los
// niveles de riesgo de su catálogo; por defecto rige la escala CVSS. El nivel
// se calcula siempre al consultar, a partir de cvss_score (la columna
// `severidad` se eliminó en la migración 020).
//
// RF-71 / RF-100 (tanda f): en la misma configuración, los plazos de
// remediación por nivel; por defecto, los recomendados. La fila del analista
// existe mientras tenga algo distinto de lo de por defecto (cortes o plazos).

function vigente(escala: EscalaDeClasificacion, plazos: PlazosDeRemediacion): EscalaVigente {
  const deCvss = escala.esCvss ? EscalaDeClasificacion.CVSS : escala;
  return { escala: deCvss, personalizada: !deCvss.esCvss, plazos, plazosPropios: !plazos.sonLosRecomendados };
}

const POR_DEFECTO: EscalaVigente = vigente(EscalaDeClasificacion.CVSS, PlazosDeRemediacion.RECOMENDADOS);

// La escala y los plazos con los que se clasifica y se prioriza el catálogo de
// un analista. Es lo que usan todos los casos de uso que muestran o filtran
// por nivel de riesgo, o que calculan plazos.
export async function escalaVigente(repositorio: EscalaDeClasificacionRepository, analistaId: string): Promise<EscalaVigente> {
  const guardada = await repositorio.obtener(analistaId);
  return guardada ? vigente(guardada.escala, guardada.plazos) : POR_DEFECTO;
}

export function clasificarConEscala(vulnerabilidades: Vulnerabilidad[], escala: EscalaDeClasificacion): VulnerabilidadClasificada[] {
  return vulnerabilidades.map((vulnerabilidad) => ({ vulnerabilidad, nivelDeRiesgo: escala.clasificar(vulnerabilidad.cvssScore.valor) }));
}

export class ObtenerEscalaDeClasificacion implements ObtenerEscalaDeClasificacionUseCase {
  constructor(private readonly repositorio: EscalaDeClasificacionRepository) {}

  ejecutar(analistaId: string): Promise<EscalaVigente> {
    return escalaVigente(this.repositorio, analistaId);
  }
}

export class GuardarEscalaDeClasificacion implements GuardarEscalaDeClasificacionUseCase {
  constructor(private readonly repositorio: EscalaDeClasificacionRepository) {}

  async ejecutar(analistaId: string, cortes: CortesDeClasificacion, dias?: DiasPorNivel): Promise<ResultadoCambioDeEscala> {
    const escala = EscalaDeClasificacion.personalizada(cortes);
    const anterior = await escalaVigente(this.repositorio, analistaId);
    // Sin plazos en el pedido, se conservan los que regían.
    const plazos = dias ? PlazosDeRemediacion.personalizados(dias) : anterior.plazos;

    if (anterior.escala.esIgualA(escala) && anterior.plazos.esIgualA(plazos)) {
      return { ...anterior, anterior, huboCambio: false };
    }
    // Guardar exactamente lo de por defecto (cortes de CVSS y plazos
    // recomendados) equivale a volver a eso: no se guarda una configuración
    // "propia" que no lo es.
    if (escala.esCvss && plazos.sonLosRecomendados) {
      await this.repositorio.eliminar(analistaId);
      return { ...POR_DEFECTO, anterior, huboCambio: true };
    }
    await this.repositorio.guardar(analistaId, { escala, plazos });
    return { ...vigente(escala, plazos), anterior, huboCambio: true };
  }
}

export class RestablecerEscalaDeClasificacion implements RestablecerEscalaDeClasificacionUseCase {
  constructor(private readonly repositorio: EscalaDeClasificacionRepository) {}

  // "Volver a la escala CVSS": vuelve también a los plazos recomendados.
  async ejecutar(analistaId: string): Promise<ResultadoCambioDeEscala> {
    const anterior = await escalaVigente(this.repositorio, analistaId);
    const huboCambio = anterior.personalizada || anterior.plazosPropios;
    if (huboCambio) await this.repositorio.eliminar(analistaId);
    return { ...POR_DEFECTO, anterior, huboCambio };
  }
}
