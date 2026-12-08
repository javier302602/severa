import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UsuariosPage } from '../../../src/pages/administracion/UsuariosPage';
import { usuariosService, type UsuarioListado } from '../../../src/api/usuariosService';
import { HttpError } from '../../../src/api/httpClient';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/usuariosService', () => ({ usuariosService: { listar: vi.fn(), cambiarRol: vi.fn() } }));
vi.mock('../../../src/hooks/useAuth', () => ({
  useAuth: () => ({ analista: { id: 'yo', nombre: 'Yo Admin', correo: 'yo@example.com', rol: 'administrador' } })
}));

const USUARIOS: UsuarioListado[] = [
  { id: 'yo', nombre: 'Yo Admin', correo: 'yo@example.com', rol: 'administrador', creadoEn: null },
  { id: 'ana', nombre: 'Ana', correo: 'ana@example.com', rol: 'analista', creadoEn: '2026-12-01T10:00:00.000Z' }
];

// RF-04 (M-01): administración de usuarios.
describe('UsuariosPage — RF-04', () => {
  afterEach(() => vi.clearAllMocks());

  test('lista nombre, correo, rol y fecha de alta; el propio rol no se puede cambiar', async () => {
    vi.mocked(usuariosService.listar).mockResolvedValue(USUARIOS);
    render(<UsuariosPage />, { wrapper: EnvoltorioQuery });

    const filaAna = (await screen.findByText('ana@example.com')).closest('tr') as HTMLElement;
    expect(within(filaAna).getByLabelText('Rol de Ana')).toHaveValue('analista');
    expect(within(filaAna).getByText(new Date('2026-12-01T10:00:00.000Z').toLocaleDateString())).toBeInTheDocument();
    const filaYo = screen.getByText('yo@example.com').closest('tr') as HTMLElement;
    expect(within(filaYo).getByText('Sin dato')).toBeInTheDocument();
    expect(within(filaYo).getByLabelText('Rol de Yo Admin')).toBeDisabled();
  });

  test('busca por nombre o correo', async () => {
    vi.mocked(usuariosService.listar).mockResolvedValue(USUARIOS);
    render(<UsuariosPage />, { wrapper: EnvoltorioQuery });
    const usuario = userEvent.setup();

    await usuario.type(screen.getByLabelText('Buscar por nombre o correo'), ' ana ');
    await usuario.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(usuariosService.listar).toHaveBeenLastCalledWith('ana'));
  });

  test('cambiar un rol pide confirmación; si el backend lo impide, muestra el motivo', async () => {
    vi.mocked(usuariosService.listar).mockResolvedValue(USUARIOS);
    vi.mocked(usuariosService.cambiarRol)
      .mockRejectedValueOnce(new HttpError(409, 'No se puede quitar el rol al único administrador: el sistema no puede quedarse sin administrador.'))
      .mockResolvedValueOnce({ id: 'ana', nombre: 'Ana', correo: 'ana@example.com', rol: 'administrador' });
    render(<UsuariosPage />, { wrapper: EnvoltorioQuery });
    const usuario = userEvent.setup();

    await usuario.selectOptions(await screen.findByLabelText('Rol de Ana'), 'administrador');
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('Pasa de analista a administrador.');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, cambiar el rol' }));
    expect(await within(dialogo).findByText(/el sistema no puede quedarse sin administrador/)).toBeInTheDocument();

    await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, cambiar el rol' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Ana ahora es administrador.');
    expect(usuariosService.cambiarRol).toHaveBeenLastCalledWith('ana', 'administrador');
  });
});
