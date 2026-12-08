import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { authService } from '../../api/authService';
import { useAuth } from '../../hooks/useAuth';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { RUTAS } from '../../routes/paths';

// RF-15 / RF-98 (Ley 29733, derecho de cancelación): baja definitiva de la
// propia cuenta, confirmada con la contraseña. El registro de auditoría se
// conserva. El único administrador no puede darse de baja (RF-04): el backend
// responde con el motivo y se muestra tal cual.
export function EliminarCuentaSeccion() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [confirmando, setConfirmando] = useState(false);
  const [contrasena, setContrasena] = useState('');
  const eliminar = useMutation({ mutationFn: (clave: string) => authService.eliminarCuenta(clave) });

  const cerrar = () => {
    setConfirmando(false);
    setContrasena('');
    eliminar.reset();
  };

  const onConfirmar = () =>
    eliminar.mutate(contrasena, {
      onSuccess: () => {
        logout();
        navigate(RUTAS.login, { replace: true, state: { mensaje: 'Tu cuenta fue eliminada.' } });
      }
    });

  return (
    <section
      aria-labelledby="titulo-eliminar-cuenta"
      className="space-y-3 rounded-lg border border-red-200 bg-white p-6 shadow-sm dark:border-red-900/50 dark:bg-slate-800"
    >
      <h2 id="titulo-eliminar-cuenta" className="text-base font-semibold text-slate-900 dark:text-slate-100">
        Eliminar mi cuenta
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Borra tu cuenta y tus datos personales de forma definitiva (Ley 29733, derecho de cancelación). No se puede deshacer. El registro
        de auditoría se conserva.
      </p>
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
      >
        Eliminar mi cuenta
      </button>

      {confirmando && (
        <ConfirmModal
          titulo="¿Eliminar tu cuenta para siempre?"
          mensaje={
            <div className="space-y-2">
              <p>Para confirmar, escribí tu contraseña actual.</p>
              <label className="block">
                <span className="sr-only">Contraseña actual</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  aria-label="Contraseña actual"
                  value={contrasena}
                  onChange={(e) => setContrasena(e.target.value)}
                  className="campo-formulario w-full"
                />
              </label>
              {eliminar.isError && <MensajeError mensaje={mensajeDeError(eliminar.error)} />}
            </div>
          }
          textoConfirmar="Sí, eliminar mi cuenta"
          confirmando={eliminar.isPending}
          confirmarDeshabilitado={contrasena.length === 0}
          onConfirmar={onConfirmar}
          onCancelar={cerrar}
        />
      )}
    </section>
  );
}
