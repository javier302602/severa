import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EliminarCuentaSeccion } from '../../../src/pages/perfil/EliminarCuentaSeccion';
import { authService } from '../../../src/api/authService';
import { HttpError } from '../../../src/api/httpClient';
import { EnvoltorioQueryConRutas } from '../../testUtils';

const logout = vi.fn();
vi.mock('../../../src/api/authService', () => ({ authService: { eliminarCuenta: vi.fn() } }));
vi.mock('../../../src/hooks/useAuth', () => ({ useAuth: () => ({ logout }) }));

// RF-15 / RF-98 (Ley 29733): baja de la propia cuenta, con confirmación.
describe('EliminarCuentaSeccion — RF-15 / RF-98', () => {
  afterEach(() => vi.clearAllMocks());

  test('pide confirmar con la contraseña; al eliminar cierra la sesión', async () => {
    vi.mocked(authService.eliminarCuenta).mockResolvedValue(undefined);
    render(<EliminarCuentaSeccion />, { wrapper: EnvoltorioQueryConRutas });
    const usuario = userEvent.setup();

    await usuario.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByRole('button', { name: 'Sí, eliminar mi cuenta' })).toBeDisabled();
    await usuario.type(within(dialogo).getByLabelText('Contraseña actual'), 'MiClave2026');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, eliminar mi cuenta' }));

    await waitFor(() => expect(authService.eliminarCuenta).toHaveBeenCalledWith('MiClave2026'));
    expect(logout).toHaveBeenCalled();
  });

  test('si es el único administrador, muestra el motivo y no cierra la sesión', async () => {
    vi.mocked(authService.eliminarCuenta).mockRejectedValue(
      new HttpError(409, 'No podés eliminar tu cuenta porque sos el único administrador: el sistema no puede quedarse sin administrador.')
    );
    render(<EliminarCuentaSeccion />, { wrapper: EnvoltorioQueryConRutas });
    const usuario = userEvent.setup();

    await usuario.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    await usuario.type(screen.getByLabelText('Contraseña actual'), 'MiClave2026');
    await usuario.click(screen.getByRole('button', { name: 'Sí, eliminar mi cuenta' }));

    expect(await screen.findByText(/sos el único administrador/)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  test('cancelar no elimina nada', async () => {
    render(<EliminarCuentaSeccion />, { wrapper: EnvoltorioQueryConRutas });
    const usuario = userEvent.setup();

    await usuario.click(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(authService.eliminarCuenta).not.toHaveBeenCalled();
  });
});
