import { Pool } from 'pg';
import { AnalistaListado, DirectorioDeAnalistas } from '../../../../../application/ports/out/persistencia/repositorios/DirectorioDeAnalistas';

export class PostgresDirectorioDeAnalistas implements DirectorioDeAnalistas {
  constructor(private readonly pool: Pool) {}

  async listar(busqueda?: string): Promise<AnalistaListado[]> {
    const texto = busqueda?.trim() ?? '';
    // Los comodines de LIKE que escriba el administrador se buscan literales.
    const patron = `%${texto.replace(/[\\%_]/g, (comodin) => `\\${comodin}`)}%`;
    const result = await this.pool.query(
      `SELECT id, nombre, correo, rol, creado_en FROM analistas
        WHERE $1 = '' OR nombre ILIKE $2 OR correo ILIKE $2
        ORDER BY lower(nombre), correo`,
      [texto, patron]
    );
    return result.rows.map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      correo: fila.correo,
      rol: fila.rol,
      creadoEn: fila.creado_en ?? null
    }));
  }
}
