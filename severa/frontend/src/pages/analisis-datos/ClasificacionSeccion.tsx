import { useState, type FormEvent } from 'react';
import { useClasificacionDataset, useGuardarEscalaDeClasificacion } from '../../hooks/useAnalisisDatos';
import type { ResultadoDeClasificacion } from '../../api/analisisDatosService';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import {
  CLASE_AVISO_DE_EXITO,
  CLASE_AVISO_INFORMATIVO,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_CABECERA_DE_TABLA,
  CLASE_SELECTOR
} from './estilos';

// Nombres por defecto, de menor a mayor. Los cortes los pone el analista:
// solo el primero arranca en el mínimo de la columna.
const NIVELES_POR_DEFECTO = ['Bajo', 'Medio', 'Alto', 'Crítico'];

interface NivelEnEdicion {
  etiqueta: string;
  desde: string;
}

function nivelesIniciales(datos: ResultadoDeClasificacion, columna: string): NivelEnEdicion[] {
  const { criterio } = datos;
  if (criterio?.tipo === 'numerica' && criterio.nombreColumna === columna && criterio.umbrales) {
    return [...criterio.umbrales].sort((a, b) => a.minimo - b.minimo).map((umbral) => ({ etiqueta: umbral.etiqueta, desde: String(umbral.minimo) }));
  }
  const minimo = datos.columnasNumericas.find((columnaNumerica) => columnaNumerica.nombre === columna)?.minimo;
  return NIVELES_POR_DEFECTO.map((etiqueta, indice) => ({ etiqueta, desde: indice === 0 && minimo != null ? String(minimo) : '' }));
}

function porcentaje(cantidad: number, total: number): string {
  return total === 0 ? '0.0 %' : `${((cantidad / total) * 100).toFixed(1)} %`;
}

// RF-139 + RF-69/70 (camino genérico): el analista elige la columna numérica
// que clasifica y arma la escala (cortes y nombres); se ve cuántas filas caen
// en cada nivel y el ranking de mayor a menor, con desempate opcional por otra
// columna (si no, orden original). El ponderado 70/30 es solo del catálogo.
export function ClasificacionSeccion({ datasetId }: { datasetId: string }) {
  const [desempate, setDesempate] = useState<string | null>(null);
  const { data, isLoading, isError, error } = useClasificacionDataset(datasetId, desempate);

  if (isLoading) return <Spinner etiqueta="Cargando la clasificación…" />;
  if (isError) return <MensajeError mensaje={mensajeDeError(error)} />;
  if (!data) return null;
  if (data.columnasNumericas.length === 0) {
    return <p className={CLASE_AVISO_INFORMATIVO}>Este dataset no tiene columnas numéricas: no hay con qué clasificar.</p>;
  }

  return (
    <div className="space-y-6">
      <EditorDeEscala key={JSON.stringify(data.criterio)} datasetId={datasetId} datos={data} />
      {data.criterio?.tipo === 'ordinal' && (
        <p className={CLASE_AVISO_INFORMATIVO}>
          El criterio guardado ordena categorías de «{data.criterio.nombreColumna}» (lo aplicó una plantilla). Para el ranking, guardá una
          escala sobre una columna numérica.
        </p>
      )}
      {data.criterio?.tipo === 'numerica' && data.clasificacion && (
        <Resultado datos={data} desempate={desempate} onDesempate={setDesempate} />
      )}
    </div>
  );
}

function EditorDeEscala({ datasetId, datos }: { datasetId: string; datos: ResultadoDeClasificacion }) {
  const inicial = datos.criterio?.tipo === 'numerica' ? datos.criterio.nombreColumna : datos.columnasNumericas[0].nombre;
  const [columna, setColumna] = useState(inicial);
  const [niveles, setNiveles] = useState<NivelEnEdicion[]>(() => nivelesIniciales(datos, inicial));
  const [aviso, setAviso] = useState<string | null>(null);
  const guardar = useGuardarEscalaDeClasificacion(datasetId);
  const rango = datos.columnasNumericas.find((columnaNumerica) => columnaNumerica.nombre === columna);
  const incompleta = niveles.some((nivel) => nivel.etiqueta.trim() === '' || nivel.desde.trim() === '' || !Number.isFinite(Number(nivel.desde)));

  const cambiarNivel = (indice: number, campo: keyof NivelEnEdicion, valor: string) =>
    setNiveles((actuales) => actuales.map((nivel, i) => (i === indice ? { ...nivel, [campo]: valor } : nivel)));

  const onGuardar = (evento: FormEvent) => {
    evento.preventDefault();
    setAviso(null);
    guardar.mutate(
      { columna, umbrales: niveles.map((nivel) => ({ minimo: Number(nivel.desde), etiqueta: nivel.etiqueta.trim() })) },
      { onSuccess: () => setAviso(`Escala guardada sobre «${columna}».`) }
    );
  };

  return (
    <form onSubmit={onGuardar} className="space-y-3" aria-label="Escala de clasificación">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Escala</h3>
      <label className="block text-sm text-slate-700 dark:text-slate-300">
        <span className="mr-2">Columna que clasifica</span>
        <select
          value={columna}
          onChange={(e) => {
            setColumna(e.target.value);
            setNiveles(nivelesIniciales(datos, e.target.value));
          }}
          className={CLASE_SELECTOR}
        >
          {datos.columnasNumericas.map((columnaNumerica) => (
            <option key={columnaNumerica.nombre} value={columnaNumerica.nombre}>
              {columnaNumerica.nombre}
            </option>
          ))}
        </select>
      </label>
      {rango && rango.minimo != null && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Valores de «{columna}»: de {rango.minimo} a {rango.maximo}.
        </p>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Cada nivel empieza en su corte («desde») y llega hasta el corte del siguiente. Lo que queda debajo del primer corte, o sin valor,
        queda sin clasificar.
      </p>
      <table className="text-sm">
        <thead className={CLASE_CABECERA_DE_TABLA}>
          <tr>
            <th className="px-2 py-1 text-left">Nombre</th>
            <th className="px-2 py-1 text-left">Desde</th>
            <th className="px-2 py-1" />
          </tr>
        </thead>
        <tbody>
          {niveles.map((nivel, indice) => (
            <tr key={indice}>
              <td className="px-2 py-1">
                <input
                  aria-label={`Nombre del nivel ${indice + 1}`}
                  value={nivel.etiqueta}
                  onChange={(e) => cambiarNivel(indice, 'etiqueta', e.target.value)}
                  className="campo-formulario w-36"
                />
              </td>
              <td className="px-2 py-1">
                <input
                  aria-label={`Desde (nivel ${indice + 1})`}
                  type="number"
                  step="any"
                  value={nivel.desde}
                  onChange={(e) => cambiarNivel(indice, 'desde', e.target.value)}
                  className="campo-formulario w-28"
                />
              </td>
              <td className="px-2 py-1">
                <button
                  type="button"
                  className={CLASE_BOTON_SECUNDARIO}
                  disabled={niveles.length === 1}
                  onClick={() => setNiveles((actuales) => actuales.filter((_, i) => i !== indice))}
                >
                  Quitar
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={CLASE_BOTON_SECUNDARIO} onClick={() => setNiveles((actuales) => [...actuales, { etiqueta: '', desde: '' }])}>
          Agregar nivel
        </button>
        <button type="submit" className={CLASE_BOTON_PRIMARIO} disabled={incompleta || guardar.isPending}>
          {guardar.isPending ? 'Guardando…' : 'Guardar escala'}
        </button>
      </div>
      {incompleta && <p className="text-xs text-slate-500 dark:text-slate-400">Completá el nombre y el corte de cada nivel.</p>}
      {guardar.isError && <MensajeError mensaje={mensajeDeError(guardar.error)} />}
      {aviso && !guardar.isError && (
        <p role="status" className={CLASE_AVISO_DE_EXITO}>
          {aviso}
        </p>
      )}
    </form>
  );
}

function Resultado({
  datos,
  desempate,
  onDesempate
}: {
  datos: ResultadoDeClasificacion;
  desempate: string | null;
  onDesempate: (columna: string | null) => void;
}) {
  const clasificacion = datos.clasificacion!;
  const columna = datos.criterio!.nombreColumna;
  const conValor = clasificacion.total - clasificacion.sinClasificar;
  const candidatasDeDesempate = datos.columnasNumericas.filter((columnaNumerica) => columnaNumerica.nombre !== columna);

  return (
    <>
      <section className="space-y-2" aria-labelledby="titulo-niveles">
        <h3 id="titulo-niveles" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Filas por nivel ({clasificacion.total} en total)
        </h3>
        <table className="w-full text-sm">
          <thead className={CLASE_CABECERA_DE_TABLA}>
            <tr>
              <th className="px-3 py-2 text-left">Nivel</th>
              <th className="px-3 py-2 text-left">Rango de «{columna}»</th>
              <th className="px-3 py-2 text-right">Filas</th>
              <th className="px-3 py-2 text-right">%</th>
            </tr>
          </thead>
          <tbody>
            {clasificacion.niveles.map((nivel, indice) => (
              <tr key={nivel.etiqueta} className="border-t border-slate-100 dark:border-slate-700">
                <td className="px-3 py-2 font-medium">{nivel.etiqueta}</td>
                <td className="px-3 py-2">
                  {indice === 0 ? `${nivel.desde} o más` : `${nivel.desde} a menos de ${clasificacion.niveles[indice - 1].desde}`}
                </td>
                <td className="px-3 py-2 text-right">{nivel.cantidad}</td>
                <td className="px-3 py-2 text-right">{porcentaje(nivel.cantidad, clasificacion.total)}</td>
              </tr>
            ))}
            {clasificacion.sinClasificar > 0 && (
              <tr className="border-t border-slate-100 text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <td className="px-3 py-2">Sin clasificar</td>
                <td className="px-3 py-2">sin valor o debajo del primer corte</td>
                <td className="px-3 py-2 text-right">{clasificacion.sinClasificar}</td>
                <td className="px-3 py-2 text-right">{porcentaje(clasificacion.sinClasificar, clasificacion.total)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="space-y-2" aria-labelledby="titulo-ranking">
        <h3 id="titulo-ranking" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Ranking por «{columna}», de mayor a menor
        </h3>
        <label className="block text-sm text-slate-700 dark:text-slate-300">
          <span className="mr-2">Desempate</span>
          <select value={desempate ?? ''} onChange={(e) => onDesempate(e.target.value || null)} className={CLASE_SELECTOR}>
            <option value="">Ninguno (orden original)</option>
            {candidatasDeDesempate.map((columnaNumerica) => (
              <option key={columnaNumerica.nombre} value={columnaNumerica.nombre}>
                {columnaNumerica.nombre} (de mayor a menor)
              </option>
            ))}
          </select>
        </label>
        {clasificacion.ranking.length < conValor && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Se muestran los primeros {clasificacion.ranking.length} de {conValor}.
          </p>
        )}
        <table className="w-full text-sm">
          <thead className={CLASE_CABECERA_DE_TABLA}>
            <tr>
              <th className="px-3 py-2 text-right">#</th>
              <th className="px-3 py-2 text-right">Fila</th>
              {datos.columnaClave && <th className="px-3 py-2 text-left">{datos.columnaClave}</th>}
              <th className="px-3 py-2 text-right">{columna}</th>
              <th className="px-3 py-2 text-left">Nivel</th>
              {desempate && <th className="px-3 py-2 text-right">{desempate}</th>}
            </tr>
          </thead>
          <tbody>
            {clasificacion.ranking.map((puesto) => (
              <tr key={puesto.fila} className="border-t border-slate-100 dark:border-slate-700">
                <td className="px-3 py-2 text-right">{puesto.puesto}</td>
                <td className="px-3 py-2 text-right">{puesto.fila}</td>
                {datos.columnaClave && <td className="px-3 py-2">{String(puesto.valores[datos.columnaClave] ?? '')}</td>}
                <td className="px-3 py-2 text-right">{puesto.valor}</td>
                <td className="px-3 py-2">{puesto.nivel}</td>
                {desempate && <td className="px-3 py-2 text-right">{puesto.valorDesempate ?? '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
