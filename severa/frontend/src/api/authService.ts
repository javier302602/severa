import { httpClient } from './httpClient';
import type { Analista, RolAnalista } from '../types/Analista';

export interface CredencialesLogin {
  correo: string;
  contrasena: string;
}

export interface RespuestaLogin {
  token: string;
  analista: Analista;
}

export interface DatosRegistro {
  id: string;
  nombre: string;
  correo: string;
  contrasena: string;
  rol: RolAnalista;
}

// Contratos verificados contra AuthController.ts: POST /auth/login y
// POST /auth/register son las únicas rutas públicas (montadas antes del
// middleware de autenticación en app.ts).
export const authService = {
  login: (credenciales: CredencialesLogin): Promise<RespuestaLogin> => httpClient.post('/auth/login', credenciales),
  registrar: (datos: DatosRegistro): Promise<Analista> => httpClient.post('/auth/register', datos),
  // RF-03: siempre responde lo mismo, exista o no el correo (anti-enumeración).
  pedirRecuperacion: (correo: string): Promise<{ mensaje: string }> => httpClient.post('/auth/recuperar-contrasena', { correo }),
  restablecerContrasena: (token: string, nuevaContrasena: string): Promise<{ mensaje: string }> =>
    httpClient.post('/auth/restablecer-contrasena', { token, nuevaContrasena }),
  // RF-15 / RF-98: baja definitiva de la propia cuenta, con la contraseña actual.
  eliminarCuenta: (contrasena: string): Promise<void> =>
    httpClient.delete('/analistas/me', { contrasena }, { elDe401EsLaContrasena: true })
};
