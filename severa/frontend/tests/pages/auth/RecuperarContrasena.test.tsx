import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RecuperarContrasenaPage } from '../../../src/pages/auth/RecuperarContrasenaPage';
import { RestablecerContrasenaPage } from '../../../src/pages/auth/RestablecerContrasenaPage';
import { LoginPage } from '../../../src/pages/auth/LoginPage';
import { authService } from '../../../src/api/authService';
import { HttpError } from '../../../src/api/httpClient';

vi.mock('../../../src/api/authService', () => ({
  authService: { pedirRecuperacion: vi.fn(), restablecerContrasena: vi.fn() }
}));
vi.mock('../../../src/hooks/useAuth', () => ({ useAuth: () => ({ login: vi.fn() }) }));
vi.mock('../../../src/contexts/ThemeContext', () => ({ useTheme: () => ({ tema: 'light' }) }));

function MensajeDeLogin() {
  const estado = useLocation().state as { mensaje?: string } | null;
  return <p>Login: {estado?.mensaje}</p>;
}

function en(ruta: string) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/login" element={ruta === '/login' ? <LoginPage /> : <MensajeDeLogin />} />
        <Route path="/recuperar-contrasena" element={<RecuperarContrasenaPage />} />
        <Route path="/restablecer-contrasena" element={<RestablecerContrasenaPage />} />
      </Routes>
    </MemoryRouter>
  );
}

// RF-03 (M-01): recuperar la contraseña desde la interfaz.
describe('Recuperación de contraseña — RF-03', () => {
  afterEach(() => vi.clearAllMocks());

  test('el login ofrece "¿Olvidaste tu contraseña?" y lleva a pedir el enlace', async () => {
    en('/login');
    await userEvent.setup().click(screen.getByRole('link', { name: '¿Olvidaste tu contraseña?' }));
    expect(screen.getByRole('heading', { name: 'Recuperar contraseña' })).toBeInTheDocument();
  });

  test('pedir el enlace muestra la respuesta del backend (la misma exista o no el correo)', async () => {
    vi.mocked(authService.pedirRecuperacion).mockResolvedValue({ mensaje: 'Si el correo está registrado, se enviará un enlace de recuperación' });
    en('/recuperar-contrasena');
    const usuario = userEvent.setup();

    await usuario.type(screen.getByLabelText('Correo'), 'ana@example.com');
    await usuario.click(screen.getByRole('button', { name: 'Enviarme el enlace' }));

    expect(authService.pedirRecuperacion).toHaveBeenCalledWith('ana@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent('Si el correo está registrado, se enviará un enlace de recuperación.');
  });

  test('restablecer con el token del enlace guarda la contraseña y vuelve al login con aviso', async () => {
    vi.mocked(authService.restablecerContrasena).mockResolvedValue({ mensaje: 'Contraseña actualizada correctamente' });
    en('/restablecer-contrasena?token=abc123');
    const usuario = userEvent.setup();

    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'NuevaClave2026');
    await usuario.type(screen.getByLabelText('Repetí la contraseña'), 'NuevaClave2026');
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    await waitFor(() => expect(authService.restablecerContrasena).toHaveBeenCalledWith('abc123', 'NuevaClave2026'));
    expect(await screen.findByText('Login: Listo: ya podés ingresar con tu contraseña nueva.')).toBeInTheDocument();
  });

  test('valida largo y coincidencia, y muestra el error de un token vencido', async () => {
    vi.mocked(authService.restablecerContrasena).mockRejectedValue(new HttpError(400, 'El token de recuperación no es válido o ya expiró'));
    en('/restablecer-contrasena?token=viejo');
    const usuario = userEvent.setup();

    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'corta');
    await usuario.type(screen.getByLabelText('Repetí la contraseña'), 'otra');
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('La contraseña debe tener al menos 8 caracteres')).toBeInTheDocument();
    expect(screen.getByText('Las contraseñas no coinciden')).toBeInTheDocument();
    expect(authService.restablecerContrasena).not.toHaveBeenCalled();

    await usuario.clear(screen.getByLabelText('Contraseña nueva'));
    await usuario.type(screen.getByLabelText('Contraseña nueva'), 'NuevaClave2026');
    await usuario.clear(screen.getByLabelText('Repetí la contraseña'));
    await usuario.type(screen.getByLabelText('Repetí la contraseña'), 'NuevaClave2026');
    await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('El token de recuperación no es válido o ya expiró')).toBeInTheDocument();
  });

  test('sin token en el enlace, lo dice y ofrece pedir otro', () => {
    en('/restablecer-contrasena');
    expect(screen.getByText('Este enlace no tiene el código de recuperación. Pedí uno nuevo.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir otro enlace' })).toBeInTheDocument();
  });
});
