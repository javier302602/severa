import { EscalaDeClasificacion } from '../../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { PlazosDeRemediacion } from '../../../../../domain/shared/value-objects/PlazosDeRemediacion';

// Lo que el analista configuró en la sección "Escala de niveles de riesgo"
// de su perfil: dónde empieza cada nivel (RF-28 / RF-69) y en cuántos días
// se remedia cada uno (RF-71 / RF-100).
export interface ConfiguracionDeClasificacion {
  escala: EscalaDeClasificacion;
  plazos: PlazosDeRemediacion;
}

// Migraciones 019 y 020: una fila por analista con los cortes y los plazos.
// Sin fila, rigen la escala CVSS y los plazos recomendados.
export interface EscalaDeClasificacionRepository {
  // null si el analista no configuró nada (usa la escala CVSS y los plazos
  // recomendados).
  obtener(analistaId: string): Promise<ConfiguracionDeClasificacion | null>;
  guardar(analistaId: string, configuracion: ConfiguracionDeClasificacion): Promise<void>;
  // Vuelve a la escala CVSS y a los plazos recomendados.
  eliminar(analistaId: string): Promise<void>;
}
