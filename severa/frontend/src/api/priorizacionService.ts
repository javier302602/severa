import { httpClient } from './httpClient';
import type { EstadoRemediacion } from '../types/EstadoRemediacion';

// Contrato verificado contra PriorizacionController.ts.
export type NivelDeRiesgo = 'Bajo' | 'Moderado' | 'Alto' | 'Crítico';

export interface EntradaRanking {
  posicion: number;
  cve: string;
  cvssScore: number;
  // RF-28 / RF-69: con la escala vigente del analista.
  nivelDeRiesgo: NivelDeRiesgo;
  // RF-71: el plazo (en días) para su nivel, con los plazos de la respuesta.
  plazoRecomendado: number;
  diasParaParche: number | null;
  estado: EstadoRemediacion;
}

// RF-28 / RF-69 y RF-71: el ranking dice con qué escala se armaron sus
// niveles y con qué plazos se calculó el plazo de cada entrada.
export interface RankingDeUrgencia {
  escala: string;
  plazos: {
    critico: number;
    alto: number;
    moderado: number;
    bajo: number;
    descripcion: string;
    // true: plazos de consulta pedidos en la URL (no emiten alertas).
    deConsulta: boolean;
  };
  entradas: EntradaRanking[];
}

export interface ResultadoCambioEstado {
  cve: string;
  estado: EstadoRemediacion;
  fechaRemediacion: string | null;
}

export const priorizacionService = {
  // nivel ("carga por etapas", 2026-07-19): un nivel de riesgo por vez; el
  // backend lo resuelve con la escala del analista (rango de CVSS). Sin nivel,
  // el ranking completo del catálogo.
  obtenerRanking: (nivel?: NivelDeRiesgo): Promise<RankingDeUrgencia> =>
    httpClient.get('/priorizacion/ranking', nivel ? { nivel } : undefined),
  // Transición lineal Pendiente -> EnProceso -> Remediada (EstadoRemediacion.ts,
  // backend): pedir un salto inválido responde 409, no 400.
  marcarEstado: (cve: string, estado: 'EnProceso' | 'Remediada'): Promise<ResultadoCambioEstado> =>
    httpClient.patch(`/vulnerabilidades/${encodeURIComponent(cve)}/estado`, { estado })
};
