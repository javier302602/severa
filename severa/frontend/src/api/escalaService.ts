import { httpClient } from './httpClient';
import type { NivelDeRiesgo } from './priorizacionService';

// RF-28 / RF-69 (Modo B). Contrato verificado contra
// EscalaDeClasificacionController.ts: la escala es siempre la del analista
// autenticado; no se manda ningún id.

// Dónde empieza cada nivel (Bajo empieza siempre en 0.0).
export interface CortesDeClasificacion {
  moderado: number;
  alto: number;
  critico: number;
}

// Un nivel como intervalo de CVSS: desde `minimo` (incluido) hasta
// `menorQue` (excluido), o hasta 10 si `menorQue` es null.
export interface RangoDeNivel {
  nivel: NivelDeRiesgo;
  minimo: number;
  menorQue: number | null;
}

// RF-71 / RF-100: en cuántos días se remedia cada nivel. Claves sin tilde,
// como los cortes.
export interface PlazosDeRemediacion {
  critico: number;
  alto: number;
  moderado: number;
  bajo: number;
}

export interface EscalaDeClasificacion {
  // false: rigen los cortes de CVSS.
  personalizada: boolean;
  cortes: CortesDeClasificacion;
  rangos: RangoDeNivel[];
  // Cómo se nombra la escala ("Escala CVSS (por defecto)", "Escala
  // personalizada: …").
  descripcion: string;
  cortesCvss: CortesDeClasificacion;
  // false: rigen los plazos recomendados.
  plazosPropios: boolean;
  plazos: PlazosDeRemediacion;
  // "Plazos recomendados (por defecto): …" o "Plazos propios: …".
  descripcionPlazos: string;
  plazosRecomendados: PlazosDeRemediacion;
}

// Lo que se guarda desde Perfil: los cortes y los plazos, juntos.
export interface ConfiguracionDeEscala extends CortesDeClasificacion {
  plazos: PlazosDeRemediacion;
}

export const escalaService = {
  obtener: (): Promise<EscalaDeClasificacion> => httpClient.get('/escala-clasificacion'),
  guardar: (configuracion: ConfiguracionDeEscala): Promise<EscalaDeClasificacion> => httpClient.put('/escala-clasificacion', configuracion),
  volverACvss: (): Promise<EscalaDeClasificacion> => httpClient.delete('/escala-clasificacion')
};
