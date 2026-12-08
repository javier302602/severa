import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { authService } from '../../api/authService';
import { RUTAS } from '../../routes/paths';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';

const esquema = z.object({
  correo: z.string().min(1, 'El correo es obligatorio').email('Correo inválido')
});

type Datos = z.infer<typeof esquema>;

// RF-03: pedir el enlace de recuperación. La respuesta es la misma exista o no
// el correo (el backend no revela qué correos están registrados).
export function RecuperarContrasenaPage() {
  const [respuesta, setRespuesta] = useState<string | null>(null);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<Datos>({ resolver: zodResolver(esquema) });

  const onSubmit = async ({ correo }: Datos) => {
    setErrorEnvio(null);
    try {
      setRespuesta((await authService.pedirRecuperacion(correo)).mensaje);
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
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Recuperar contraseña</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Escribí el correo de tu cuenta y te mandamos un enlace para elegir una contraseña nueva. El enlace vale 30 minutos.
        </p>

        {respuesta && (
          <p role="status" className="rounded-md bg-green-50 px-4 py-2 text-sm text-green-700 dark:bg-green-900/30 dark:text-green-300">
            {respuesta}.
          </p>
        )}
        {errorEnvio && <MensajeError mensaje={errorEnvio} />}

        <div>
          <label htmlFor="correo" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            Correo
          </label>
          <input id="correo" type="email" autoComplete="email" {...register('correo')} className="campo-formulario mt-1 w-full" />
          {errors.correo && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{errors.correo.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300 disabled:opacity-50"
        >
          {isSubmitting ? 'Enviando…' : 'Enviarme el enlace'}
        </button>

        <p className="text-center text-sm text-slate-600 dark:text-slate-400">
          <Link to={RUTAS.login} className="text-slate-900 dark:text-slate-100 underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </form>
    </div>
  );
}
