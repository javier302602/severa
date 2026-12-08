import {
  ConfiguracionDeClasificacion,
  EscalaDeClasificacionRepository
} from '../../src/application/ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { EscalaDeClasificacion } from '../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { PlazosDeRemediacion } from '../../src/domain/shared/value-objects/PlazosDeRemediacion';

// Doble de prueba: una fila por analista con los cortes y los plazos, como la
// tabla de las migraciones 019 y 020 (ver
// tests/integration/PostgresEscalaDeClasificacionRepository.integration.test.ts).
//
// Por comodidad de las pruebas que solo cambian los cortes, `guardar` acepta
// también una escala sola: se guarda con los plazos recomendados.
export class EscalaDeClasificacionRepositoryEnMemoria implements EscalaDeClasificacionRepository {
  readonly escalas = new Map<string, ConfiguracionDeClasificacion>();

  async obtener(analistaId: string): Promise<ConfiguracionDeClasificacion | null> {
    return this.escalas.get(analistaId) ?? null;
  }

  async guardar(analistaId: string, configuracion: ConfiguracionDeClasificacion | EscalaDeClasificacion): Promise<void> {
    this.escalas.set(
      analistaId,
      configuracion instanceof EscalaDeClasificacion ? { escala: configuracion, plazos: PlazosDeRemediacion.RECOMENDADOS } : configuracion
    );
  }

  async eliminar(analistaId: string): Promise<void> {
    this.escalas.delete(analistaId);
  }
}
