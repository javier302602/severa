import { UmbralCritico } from '../../../../domain/services/DetectorDeEventosNotificables';

// RF-99: qué umbral decide hoy qué registro nuevo es "crítico" para el
// analista: el propio si lo configuró; si no, el corte de Crítico de su
// escala (RF-28/RF-69).
export interface UmbralCriticoVigente {
  umbralPropio: UmbralCritico | null;
  corteDeLaEscala: number;
  descripcion: string;
}

export interface ConfigurarUmbralCriticoUseCase {
  ejecutar(analistaId: string, variable: string, valor: number): Promise<void>;
  // Vuelve a usar el corte de Crítico de la escala.
  quitar(analistaId: string): Promise<void>;
  consultar(analistaId: string): Promise<UmbralCriticoVigente>;
}
