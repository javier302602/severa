import { useEffect, useState, type FormEvent } from 'react';
import { useGuardarUmbralCritico, useUmbralCritico } from '../../hooks/usePerfil';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import type { UmbralCritico, VariableDeUmbral } from '../../api/perfilService';

type Modo = 'escala' | 'propio';

// Valida igual que el backend (número finito) y además el rango de cada variable.
function validar(variable: VariableDeUmbral, texto: string): { umbral: UmbralCritico } | { error: string } {
  const limpio = texto.trim().replace(',', '.');
  const valor = Number(limpio);
  if (limpio === '' || !Number.isFinite(valor)) return { error: 'Indicá un número para el umbral.' };
  if (variable === 'cvssScore' && (valor < 0 || valor > 10)) return { error: 'El CVSS va de 0 a 10.' };
  if (variable === 'diasParaParche' && (!Number.isInteger(valor) || valor < 0)) {
    return { error: 'Los días para parche son una cantidad entera, 0 o más.' };
  }
  return { umbral: { variable, valor } };
}

// RF-99 (M-13): al importar, se avisa cuántas vulnerabilidades nuevas son
// críticas. El analista elige con qué regla: el corte de Crítico de su escala
// (por defecto) o un umbral propio.
export function UmbralCriticoSeccion() {
  const { data, isLoading, isError, error } = useUmbralCritico();
  const guardar = useGuardarUmbralCritico();
  const [modo, setModo] = useState<Modo>('escala');
  const [variable, setVariable] = useState<VariableDeUmbral>('cvssScore');
  const [valor, setValor] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setModo(data.umbralPropio ? 'propio' : 'escala');
    setVariable(data.umbralPropio?.variable ?? 'cvssScore');
    setValor(String(data.umbralPropio?.valor ?? data.corteDeLaEscala));
  }, [data]);

  const validacion = modo === 'propio' ? validar(variable, valor) : null;

  const onGuardar = (evento: FormEvent) => {
    evento.preventDefault();
    if (validacion && 'error' in validacion) return;
    setAviso(null);
    guardar.mutate(validacion ? validacion.umbral : null, {
      onSuccess: () => setAviso(validacion ? 'Guardaste tu umbral de alerta.' : 'Ahora se usa el corte de Crítico de tu escala.')
    });
  };

  return (
    <section
      aria-labelledby="titulo-umbral"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800"
    >
      <div>
        <h2 id="titulo-umbral" className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Alerta de vulnerabilidad crítica nueva
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Cuando importás un dataset, te avisamos en Notificaciones cuántas vulnerabilidades nuevas son críticas. Elegí con qué regla se
          decide.
        </p>
      </div>

      {isLoading && <Spinner etiqueta="Cargando tu umbral…" />}
      {isError && <MensajeError mensaje={mensajeDeError(error)} />}

      {data && (
        <form onSubmit={onGuardar} className="space-y-3" noValidate>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200" data-testid="umbral-vigente">
            Vigente: {data.descripcion}
          </p>

          <fieldset className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <legend className="sr-only">Regla de la alerta</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="modo-umbral" checked={modo === 'escala'} onChange={() => setModo('escala')} />
              Usar el corte de Crítico de mi escala (CVSS desde {data.corteDeLaEscala.toFixed(1)})
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="modo-umbral" checked={modo === 'propio'} onChange={() => setModo('propio')} />
              Usar un umbral propio
            </label>
          </fieldset>

          {modo === 'propio' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-slate-700 dark:text-slate-300">
                <span className="mb-1 block font-medium">Variable</span>
                <select value={variable} onChange={(evento) => setVariable(evento.target.value as VariableDeUmbral)} className="campo-formulario w-full">
                  <option value="cvssScore">CVSS</option>
                  <option value="diasParaParche">Días para parche</option>
                </select>
              </label>
              <label className="block text-sm text-slate-700 dark:text-slate-300">
                <span className="mb-1 block font-medium">Crítica desde</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step={variable === 'cvssScore' ? '0.1' : '1'}
                  value={valor}
                  onChange={(evento) => {
                    setAviso(null);
                    setValor(evento.target.value);
                  }}
                  className="campo-formulario w-full"
                />
              </label>
            </div>
          )}

          {validacion && 'error' in validacion && (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {validacion.error}
            </p>
          )}
          {aviso && (
            <p
              className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
              role="status"
            >
              {aviso}
            </p>
          )}
          {guardar.isError && <MensajeError mensaje={mensajeDeError(guardar.error)} />}

          <button
            type="submit"
            disabled={(validacion !== null && 'error' in validacion) || guardar.isPending}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300"
          >
            {guardar.isPending ? 'Guardando…' : 'Guardar umbral'}
          </button>
        </form>
      )}
    </section>
  );
}
