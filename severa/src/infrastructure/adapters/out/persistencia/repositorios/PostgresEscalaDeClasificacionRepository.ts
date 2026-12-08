import { Pool } from 'pg';
import {
  ConfiguracionDeClasificacion,
  EscalaDeClasificacionRepository
} from '../../../../../application/ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { EscalaDeClasificacion } from '../../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { PlazosDeRemediacion } from '../../../../../domain/shared/value-objects/PlazosDeRemediacion';

interface FilaDeEscala {
  corte_moderado: string;
  corte_alto: string;
  corte_critico: string;
  plazo_critico: number;
  plazo_alto: number;
  plazo_moderado: number;
  plazo_bajo: number;
}

// RF-28 / RF-69 y RF-71 / RF-100, migraciones 019 y 020. NUMERIC llega de pg
// como texto: se convierte a número acá. Los plazos son INTEGER (llegan como
// número).
export class PostgresEscalaDeClasificacionRepository implements EscalaDeClasificacionRepository {
  constructor(private readonly pool: Pool) {}

  async obtener(analistaId: string): Promise<ConfiguracionDeClasificacion | null> {
    const resultado = await this.pool.query<FilaDeEscala>(
      `SELECT corte_moderado, corte_alto, corte_critico, plazo_critico, plazo_alto, plazo_moderado, plazo_bajo
         FROM escalas_clasificacion WHERE analista_id = $1`,
      [analistaId]
    );
    const fila = resultado.rows[0];
    if (!fila) return null;
    return {
      escala: EscalaDeClasificacion.personalizada({
        moderado: Number(fila.corte_moderado),
        alto: Number(fila.corte_alto),
        critico: Number(fila.corte_critico)
      }),
      plazos: PlazosDeRemediacion.personalizados({
        Crítico: Number(fila.plazo_critico),
        Alto: Number(fila.plazo_alto),
        Moderado: Number(fila.plazo_moderado),
        Bajo: Number(fila.plazo_bajo)
      })
    };
  }

  async guardar(analistaId: string, { escala, plazos }: ConfiguracionDeClasificacion): Promise<void> {
    const { moderado, alto, critico } = escala.cortes;
    await this.pool.query(
      `INSERT INTO escalas_clasificacion
         (analista_id, corte_moderado, corte_alto, corte_critico, plazo_critico, plazo_alto, plazo_moderado, plazo_bajo, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (analista_id) DO UPDATE
         SET corte_moderado = EXCLUDED.corte_moderado,
             corte_alto = EXCLUDED.corte_alto,
             corte_critico = EXCLUDED.corte_critico,
             plazo_critico = EXCLUDED.plazo_critico,
             plazo_alto = EXCLUDED.plazo_alto,
             plazo_moderado = EXCLUDED.plazo_moderado,
             plazo_bajo = EXCLUDED.plazo_bajo,
             actualizado_en = now()`,
      [analistaId, moderado, alto, critico, plazos.dias.Crítico, plazos.dias.Alto, plazos.dias.Moderado, plazos.dias.Bajo]
    );
  }

  async eliminar(analistaId: string): Promise<void> {
    await this.pool.query('DELETE FROM escalas_clasificacion WHERE analista_id = $1', [analistaId]);
  }
}
