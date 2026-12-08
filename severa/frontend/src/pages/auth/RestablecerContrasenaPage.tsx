import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authService } from '../../api/authService';
import { RUTAS } from '../../routes/paths';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';

// La misma regla que Contrasena.ts en el backend (que vuelve a validar).
const esquema = z
  .object({
    nuevaContrasena: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
    repetida: z.string()
  })
  .refine((datos) => datos.nuevaContrasena === datos.repetida, { message: 'Las contraseñas no coinciden', path: ['repetida'] });

type Datos = z.infer<typeof esquema>;

// RF-03: la pantalla a la que lleva el enlace del correo
// (/restablecer-contrasena?token=…). El token vale 30 minutos y una sola vez.
export function RestablecerContrasenaPage() {
  const [parametros] = useSearchParams();
  const token = parametros.get('token') ?? '';
  const navigate = useNavigate();
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<Datos>({ resolver: zodResolver(esquema) });

  const onSubmit = async ({ nuevaContrasena }: Datos) => {
    setErrorEnvio(null);
    try {
      await authService.restablecerContrasena(token, nuevaContrasena);
      navigate(RUTAS.login, { replace: true, state: { mensaje: 'Listo: ya podés ingresar con tu contraseña nueva.' } });
    } catch (error) {
      setErrorEnvio(mensajeDeError(error));
    }
  };

  return (
    <div className="flex h-screen items-center justify-center bg-slate-100 dark:bg-slate-950">
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="w-full max-w-sm space-y-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-8 shadow-sm"
      >
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Elegí una contraseña nueva</h1>

        {!token ? (
          <MensajeError mensaje="Este enlace no tiene el código de recuperación. Pedí uno nuevo." />
        ) : (
          <>
            {errorEnvio && <MensajeError mensaje={errorEnvio} />}
            <div>
              <label htmlFor="nuevaContrasena" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Contraseña nueva
              </label>
              <input
                id="nuevaContrasena"
                type="password"
                autoComplete="new-password"
                {...register('nuevaContrasena')}
                className="campo-formulario mt-1 w-full"
              />
              {errors.nuevaContrasena && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.nuevaContrasena.message}</p>}
            </div>
            <div>
              <label htmlFor="repetida" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Repetí la contraseña
              </label>
              <input id="repetida" type="password" autoComplete="new-password" {...register('repetida')} className="campo-formulario mt-1 w-full" />
              {errors.repetida && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.repetida.message}</p>}
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300 disabled:opacity-50"
            >
              {isSubmitting ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </>
        )}

        <p className="text-center text-sm text-slate-600 dark:text-slate-400">
          <Link to={RUTAS.recuperarContrasena} className="text-slate-900 dark:text-slate-100 underline">
            Pedir otro enlace
          </Link>
        </p>
      </form>
    </div>
  );
}
