import { CortesDeClasificacion, EscalaDeClasificacion } from '../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { Vulnerabilidad } from '../../../../domain/entities/Vulnerabilidad';
import { NivelDeRiesgo } from '../../../../domain/shared/value-objects/NivelDeRiesgo';
import { DiasPorNivel, PlazosDeRemediacion } from '../../../../domain/shared/value-objects/PlazosDeRemediacion';

// RF-28 / RF-69 (Modo B): la escala con la que se clasifica el catálogo del
// analista, y RF-71 / RF-100: los plazos de remediación por nivel. Se
// configuran juntos, en la misma sección del perfil.
export interface EscalaVigente {
  escala: EscalaDeClasificacion;
  // false: rigen los cortes de CVSS.
  personalizada: boolean;
  plazos: PlazosDeRemediacion;
  // false: rigen los plazos recomendados (7 / 30 / 90 / 180 días).
  plazosPropios: boolean;
}

export interface ObtenerEscalaDeClasificacionUseCase {
  ejecutar(analistaId: string): Promise<EscalaVigente>;
}

// `anterior` es la que regía antes del cambio, para la auditoría.
export interface ResultadoCambioDeEscala extends EscalaVigente {
  anterior: EscalaVigente;
  huboCambio: boolean;
}

export interface GuardarEscalaDeClasificacionUseCase {
  // Lanza EscalaDeClasificacionInvalidaError si los cortes no sirven, y
  // PlazosDeRemediacionInvalidosError si los plazos no sirven. Sin `plazos`,
  // se conservan los que regían.
  ejecutar(analistaId: string, cortes: CortesDeClasificacion, plazos?: DiasPorNivel): Promise<ResultadoCambioDeEscala>;
}

export interface RestablecerEscalaDeClasificacionUseCase {
  // Vuelve a la escala CVSS y a los plazos recomendados.
  ejecutar(analistaId: string): Promise<ResultadoCambioDeEscala>;
}

// Un listado del catálogo con el nivel de riesgo de cada vulnerabilidad,
// calculado con la misma escala con la que se filtró (y que viaja junto, para
// que la pantalla diga cuál fue).
export interface VulnerabilidadClasificada {
  vulnerabilidad: Vulnerabilidad;
  nivelDeRiesgo: NivelDeRiesgo;
}

export interface CatalogoClasificado {
  escala: EscalaVigente;
  vulnerabilidades: VulnerabilidadClasificada[];
}
