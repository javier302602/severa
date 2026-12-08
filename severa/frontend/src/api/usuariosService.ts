import { httpClient } from './httpClient';
import type { Analista, RolAnalista } from '../types/Analista';

// RF-04 (CuentaController.ts): solo administradores.
export interface UsuarioListado extends Analista {
  // null: cuenta creada antes de que se guardara la fecha de alta.
  creadoEn: string | null;
}

export const usuariosService = {
  listar: (busqueda?: string): Promise<UsuarioListado[]> => httpClient.get('/analistas', { busqueda: busqueda || undefined }),
  // 409 si deja al sistema sin administrador o si es el propio rol.
  cambiarRol: (id: string, rol: RolAnalista): Promise<Analista> => httpClient.patch(`/analistas/${encodeURIComponent(id)}/rol`, { rol })
};
