import { describe, test, expect, vi, afterEach } from 'vitest';
import { configurarHttpClient, httpClient, HttpError } from '../../src/api/httpClient';

// RF-15: la contraseña de confirmación incorrecta responde 401, pero no es una
// sesión vencida: no tiene que cerrar la sesión.
describe('httpClient — 401', () => {
  afterEach(() => vi.unstubAllGlobals());

  function responder401() {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Contraseña incorrecta' }), { status: 401 })));
    const alRecibirNoAutorizado = vi.fn();
    configurarHttpClient({ obtenerToken: () => 't', alRecibirNoAutorizado });
    return alRecibirNoAutorizado;
  }

  test('un 401 normal cierra la sesión', async () => {
    const alRecibirNoAutorizado = responder401();
    await expect(httpClient.get('/x')).rejects.toBeInstanceOf(HttpError);
    expect(alRecibirNoAutorizado).toHaveBeenCalled();
  });

  test('el 401 de una contraseña de confirmación no la cierra y trae el mensaje del backend', async () => {
    const alRecibirNoAutorizado = responder401();
    await expect(httpClient.delete('/analistas/me', { contrasena: 'mala' }, { elDe401EsLaContrasena: true })).rejects.toThrow(
      'Contraseña incorrecta'
    );
    expect(alRecibirNoAutorizado).not.toHaveBeenCalled();
  });
});
