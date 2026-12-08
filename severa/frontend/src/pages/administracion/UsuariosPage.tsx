import { useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usuariosService, type UsuarioListado } from '../../api/usuariosService';
import type { RolAnalista } from '../../types/Analista';
import { useAuth } from '../../hooks/useAuth';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { EstadoVacio } from '../../components/ui/EstadoVacio';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { mensajeDeError } from '../../utils/mensajeDeError';

const ETIQUETA_ROL: Record<RolAnalista, string> = { analista: 'Analista', administrador: 'Administrador' };

function fecha(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString() : 'Sin dato';
}

// RF-04 (M-01): el administrador ve las cuentas (nombre, correo, rol y fecha
// de alta), las busca por nombre o correo y cambia su rol. No puede quitarse
// su propio rol, y el sistema nunca se queda sin administrador: lo valida el
// backend, y la pantalla muestra el motivo. Solo aparece en el menú de los
// administradores; la protección real es requiereRol en el backend.
export function UsuariosPage() {
  const { analista: yo } = useAuth();
  const queryClient = useQueryClient();
  const [texto, setTexto] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [cambio, setCambio] = useState<{ usuario: UsuarioListado; rol: RolAnalista } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['usuarios', busqueda],
    queryFn: () => usuariosService.listar(busqueda),
    placeholderData: keepPreviousData
  });
  const cambiarRol = useMutation({
    mutationFn: ({ usuario, rol }: { usuario: UsuarioListado; rol: RolAnalista }) => usuariosService.cambiarRol(usuario.id, rol),
    onSuccess: (actualizado) => {
      setAviso(`${actualizado.nombre} ahora es ${ETIQUETA_ROL[actualizado.rol].toLowerCase()}.`);
      setCambio(null);
      void queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    }
  });

  const onBuscar = (evento: FormEvent) => {
    evento.preventDefault();
    setBusqueda(texto.trim());
  };

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Usuarios</h1>

      <form onSubmit={onBuscar} className="flex flex-wrap items-end gap-2" role="search">
        <label className="text-sm text-slate-700 dark:text-slate-300">
          <span className="mb-1 block font-medium">Buscar por nombre o correo</span>
          <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} className="campo-formulario w-72" />
        </label>
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300"
        >
          Buscar
        </button>
      </form>

      {aviso && (
        <p
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          {aviso}
        </p>
      )}
      {isLoading && <Spinner etiqueta="Cargando usuarios…" />}
      {isError && <MensajeError mensaje={mensajeDeError(error)} />}
      {data && data.length === 0 && <EstadoVacio mensaje={busqueda ? `Ninguna cuenta coincide con "${busqueda}".` : 'No hay cuentas.'} />}
      {data && data.length > 0 && (
        <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-sm dark:border-slate-700 dark:bg-slate-800">
          <thead className="bg-slate-50 text-left text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="px-4 py-2">Nombre</th>
              <th className="px-4 py-2">Correo</th>
              <th className="px-4 py-2">Rol</th>
              <th className="px-4 py-2">Fecha de alta</th>
            </tr>
          </thead>
          <tbody>
            {data.map((usuario) => {
              const soyYo = usuario.id === yo?.id;
              return (
                <tr key={usuario.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                    {usuario.nombre}
                    {soyYo && <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">(vos)</span>}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{usuario.correo}</td>
                  <td className="px-4 py-2">
                    <select
                      aria-label={`Rol de ${usuario.nombre}`}
                      value={usuario.rol}
                      disabled={soyYo || cambiarRol.isPending}
                      title={soyYo ? 'No podés cambiar tu propio rol.' : undefined}
                      onChange={(e) => {
                        setAviso(null);
                        cambiarRol.reset();
                        setCambio({ usuario, rol: e.target.value as RolAnalista });
                      }}
                      className="campo-formulario"
                    >
                      <option value="analista">Analista</option>
                      <option value="administrador">Administrador</option>
                    </select>
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{fecha(usuario.creadoEn)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Tu propio rol no se puede cambiar desde acá, y siempre tiene que quedar al menos un administrador. "Sin dato": la cuenta es de
        antes de que se guardara la fecha de alta.
      </p>

      {cambio && (
        <ConfirmModal
          titulo={`¿Cambiar el rol de ${cambio.usuario.nombre}?`}
          mensaje={
            <div className="space-y-2">
              <p>
                Pasa de {ETIQUETA_ROL[cambio.usuario.rol].toLowerCase()} a {ETIQUETA_ROL[cambio.rol].toLowerCase()}.
                {cambio.rol === 'administrador' && ' Va a poder ver la auditoría y administrar usuarios.'}
              </p>
              {cambiarRol.isError && <MensajeError mensaje={mensajeDeError(cambiarRol.error)} />}
            </div>
          }
          textoConfirmar="Sí, cambiar el rol"
          confirmando={cambiarRol.isPending}
          onConfirmar={() => cambiarRol.mutate(cambio)}
          onCancelar={() => {
            setCambio(null);
            cambiarRol.reset();
          }}
        />
      )}
    </div>
  );
}
