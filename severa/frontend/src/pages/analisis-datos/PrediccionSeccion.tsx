import { useState, type FormEvent } from 'react';
import { useAjustarModelos, useAptitudParaPrediccion, useElegirModelo, usePredecir } from '../../hooks/useAnalisisDatos';
import type { AptitudParaPrediccion, ComparacionDeModelos, ModeloAjustado, TipoDeModelo } from '../../api/prediccionService';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { AvisoErrorSeccion } from './AvisoErrorSeccion';
import {
  CLASE_AVISO_DE_ATENCION,
  CLASE_AVISO_DE_EXITO,
  CLASE_AVISO_INFORMATIVO,
  CLASE_BOTON_PRIMARIO,
  CLASE_CABECERA_DE_TABLA,
  CLASE_SELECTOR
} from './estilos';

const MARCA_EXTRAPOLACION = 'Extrapolación: no fiable';

function numero(valor: number | null, decimales = 4): string {
  if (valor === null) return '—';
  return Number.isFinite(valor) ? valor.toFixed(decimales) : '∞';
}

function pValor(valor: number): string {
  return valor < 0.0001 ? '< 0.0001' : valor.toFixed(4);
}

// El SVG lo genera el backend (SvgDibujoDeGraficos), igual que TarjetaGrafico.
function Grafico({ svg, titulo }: { svg: string; titulo: string }) {
  return <div role="img" aria-label={titulo} className="[&_svg]:mx-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

// M-16 (Predicción y Modelado), RF-124 a RF-129: solo los métodos del
// material académico (regresión por MCO). El sistema sugiere, el analista
// elige la objetivo, las predictoras y el modelo.
export function PrediccionSeccion({ sesionId, onReiniciar }: { sesionId: string; onReiniciar: () => void }) {
  const [objetivo, setObjetivo] = useState<string | null>(null);
  const { data, isLoading, isError, error } = useAptitudParaPrediccion(sesionId, objetivo);

  if (isLoading) return <Spinner etiqueta="Evaluando si el dataset es apto para predecir…" />;
  if (isError) return <AvisoErrorSeccion error={error} onReiniciar={onReiniciar} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="titulo-aptitud">
        <h3 id="titulo-aptitud" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Aptitud del dataset
        </h3>
        <label className="block text-sm text-slate-700 dark:text-slate-300">
          <span className="mr-2">Variable objetivo</span>
          <select value={data.objetivo ?? ''} onChange={(e) => setObjetivo(e.target.value || null)} className={CLASE_SELECTOR}>
            {data.objetivo === null && <option value="">Elegí una variable</option>}
            {data.columnasElegiblesComoObjetivo.map((columna) => (
              <option key={columna} value={columna}>
                {columna}
                {columna === data.objetivoSugerida ? ' (sugerida)' : ''}
              </option>
            ))}
          </select>
        </label>
        <ul className="space-y-1 text-sm">
          {data.condiciones.map((condicion) => (
            <li key={condicion.texto} className={condicion.cumple ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}>
              {condicion.cumple ? '✓' : '✗'} {condicion.texto}
            </li>
          ))}
        </ul>
        {data.avisos.map((aviso) => (
          <p key={aviso} className="text-xs text-slate-500 dark:text-slate-400">
            {aviso}
          </p>
        ))}
      </section>

      {data.mensajeNoDisponible && <p className={CLASE_AVISO_DE_ATENCION}>{data.mensajeNoDisponible}</p>}
      {data.tipoDeProblema === 'regresion' && <Modelado key={data.objetivo} sesionId={sesionId} aptitud={data} />}
    </div>
  );
}

function Modelado({ sesionId, aptitud }: { sesionId: string; aptitud: AptitudParaPrediccion }) {
  const objetivo = aptitud.objetivo!;
  const calculables = aptitud.predictoras.filter((predictora) => predictora.r !== null);
  const [predictoras, setPredictoras] = useState<string[]>(calculables.slice(0, 1).map((predictora) => predictora.nombre));
  const ajustar = useAjustarModelos(sesionId);
  const comparacion = ajustar.data;

  const alternar = (nombre: string) =>
    setPredictoras((actuales) => (actuales.includes(nombre) ? actuales.filter((p) => p !== nombre) : [...actuales, nombre]));

  if (aptitud.predictoras.length === 0) {
    return <p className={CLASE_AVISO_INFORMATIVO}>No hay otras variables numéricas para usar como predictoras.</p>;
  }

  return (
    <>
      <section className="space-y-2" aria-labelledby="titulo-predictoras">
        <h3 id="titulo-predictoras" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Predictoras (de mayor a menor |r| con «{objetivo}»)
        </h3>
        <table className="text-sm">
          <thead className={CLASE_CABECERA_DE_TABLA}>
            <tr>
              <th className="px-3 py-2">
                <span className="sr-only">Usar</span>
              </th>
              <th className="px-3 py-2 text-left">Variable</th>
              <th className="px-3 py-2 text-right">r de Pearson</th>
              <th className="px-3 py-2 text-right">Pares completos</th>
            </tr>
          </thead>
          <tbody>
            {aptitud.predictoras.map((predictora) => (
              <tr key={predictora.nombre} className="border-t border-slate-100 dark:border-slate-700">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={`Usar ${predictora.nombre}`}
                    checked={predictoras.includes(predictora.nombre)}
                    disabled={predictora.r === null}
                    onChange={() => alternar(predictora.nombre)}
                  />
                </td>
                <td className="px-3 py-2">{predictora.nombre}</td>
                <td className="px-3 py-2 text-right">{numero(predictora.r)}</td>
                <td className="px-3 py-2 text-right">{predictora.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Con una predictora se comparan los modelos lineal, logarítmico, exponencial, potencial y parabólico; con dos o más, la regresión lineal
          múltiple.
        </p>
        <button
          type="button"
          className={CLASE_BOTON_PRIMARIO}
          disabled={predictoras.length === 0 || ajustar.isPending}
          onClick={() => ajustar.mutate({ objetivo, predictoras })}
        >
          {ajustar.isPending ? 'Ajustando…' : 'Ajustar modelos'}
        </button>
        {ajustar.isError && <MensajeError mensaje={mensajeDeError(ajustar.error)} />}
      </section>

      {comparacion && <Comparacion key={comparacion.predictoras.join('|')} sesionId={sesionId} comparacion={comparacion} />}
    </>
  );
}

function Comparacion({ sesionId, comparacion }: { sesionId: string; comparacion: ComparacionDeModelos }) {
  const [seleccionado, setSeleccionado] = useState<TipoDeModelo | null>(comparacion.sugerido);
  const elegir = useElegirModelo(sesionId);
  const modelo = comparacion.modelos.find((m): m is ModeloAjustado => m.aplicable && m.tipo === seleccionado);

  return (
    <>
      <section className="space-y-2" aria-labelledby="titulo-comparacion">
        <h3 id="titulo-comparacion" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Modelos (n = {comparacion.n}; {comparacion.descartados} registro(s) incompleto(s) descartado(s))
        </h3>
        {comparacion.correlacion !== null && (
          <p className="text-sm text-slate-700 dark:text-slate-300">r de Pearson = {numero(comparacion.correlacion)}</p>
        )}
        <table className="w-full text-sm">
          <thead className={CLASE_CABECERA_DE_TABLA}>
            <tr>
              <th className="px-3 py-2">
                <span className="sr-only">Elegir</span>
              </th>
              <th className="px-3 py-2 text-left">Modelo</th>
              <th className="px-3 py-2 text-left">Ecuación</th>
              <th className="px-3 py-2 text-left">Linealizado</th>
              <th className="px-3 py-2 text-right">R²</th>
              <th className="px-3 py-2 text-right">R² ajustado</th>
              <th className="px-3 py-2 text-right">ECM</th>
            </tr>
          </thead>
          <tbody>
            {comparacion.modelos.map((m) => (
              <tr key={m.tipo} className="border-t border-slate-100 dark:border-slate-700">
                <td className="px-3 py-2">
                  <input
                    type="radio"
                    name="modelo"
                    aria-label={`Elegir ${m.nombre}`}
                    disabled={!m.aplicable}
                    checked={seleccionado === m.tipo}
                    onChange={() => {
                      setSeleccionado(m.tipo);
                      elegir.reset();
                    }}
                  />
                </td>
                <td className="px-3 py-2 font-medium">
                  {m.nombre}
                  {m.tipo === comparacion.sugerido && (
                    <span className="ml-2 rounded bg-emerald-100 px-1.5 text-xs text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">Sugerido</span>
                  )}
                </td>
                {m.aplicable ? (
                  <>
                    <td className="px-3 py-2">{m.ecuacionEstimada}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{m.linealizado}</td>
                    <td className="px-3 py-2 text-right">{numero(m.r2)}</td>
                    <td className="px-3 py-2 text-right">{numero(m.r2Ajustado)}</td>
                    <td className="px-3 py-2 text-right">{numero(m.ecm)}</td>
                  </>
                ) : (
                  <td colSpan={5} className="px-3 py-2 text-amber-800 dark:text-amber-300">
                    No aplicable: {m.motivo}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Se sugiere el de mayor R² ajustado; la elección es tuya. En los modelos con ln, R² está en la escala transformada: para comparar en la
          escala de «{comparacion.objetivo}» usá el ECM.
        </p>
      </section>

      {modelo && (
        <Detalle modelo={modelo} correlacion={comparacion.correlacion}>
          <button
            type="button"
            className={CLASE_BOTON_PRIMARIO}
            disabled={elegir.isPending}
            onClick={() => elegir.mutate({ objetivo: comparacion.objetivo, predictoras: comparacion.predictoras, modelo: modelo.tipo })}
          >
            {elegir.isPending ? 'Guardando…' : 'Usar este modelo'}
          </button>
          {elegir.isError && <MensajeError mensaje={mensajeDeError(elegir.error)} />}
        </Detalle>
      )}
      {modelo && elegir.isSuccess && <FormularioDePrediccion key={modelo.tipo} sesionId={sesionId} modelo={modelo} />}
    </>
  );
}

function Detalle({ modelo, correlacion, children }: { modelo: ModeloAjustado; correlacion: number | null; children: React.ReactNode }) {
  const metricas: Array<[string, string]> = [
    ...(correlacion !== null ? [['r de Pearson', numero(correlacion)] as [string, string]] : []),
    ['R² (escala del modelo linealizado)', numero(modelo.r2)],
    ['R² ajustado', numero(modelo.r2Ajustado)],
    ['Error estándar residual', numero(modelo.errorEstandarResidual)],
    [`ECM (escala original de «${modelo.objetivo}»)`, numero(modelo.ecm)],
    [`F global (${modelo.p - 1} y ${modelo.glResiduos} gl)`, numero(modelo.f)],
    ['p-valor de F', pValor(modelo.pF)]
  ];
  return (
    <section className="space-y-3" aria-labelledby="titulo-detalle">
      <h3 id="titulo-detalle" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        {modelo.nombre}: {modelo.ecuacionEstimada}
      </h3>
      <div className="grid gap-4 md:grid-cols-2">
        <table className="text-sm">
          <thead className={CLASE_CABECERA_DE_TABLA}>
            <tr>
              <th className="px-3 py-2 text-left">Coeficiente</th>
              <th className="px-3 py-2 text-right">Valor</th>
              <th className="px-3 py-2 text-right">Error estándar</th>
              <th className="px-3 py-2 text-right">t</th>
              <th className="px-3 py-2 text-right">p-valor</th>
            </tr>
          </thead>
          <tbody>
            {modelo.coeficientes.map((c) => (
              <tr key={c.nombre} className="border-t border-slate-100 dark:border-slate-700">
                <td className="px-3 py-2">{c.nombre}</td>
                <td className="px-3 py-2 text-right">{numero(c.valor)}</td>
                <td className="px-3 py-2 text-right">{numero(c.errorEstandar)}</td>
                <td className="px-3 py-2 text-right">{numero(c.t)}</td>
                <td className="px-3 py-2 text-right">{pValor(c.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm" aria-label="Métricas del modelo">
          {metricas.map(([nombre, valor]) => (
            <div key={nombre} className="contents">
              <dt className="text-slate-600 dark:text-slate-400">{nombre}</dt>
              <dd className="text-right font-medium text-slate-900 dark:text-slate-100">{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        t y p de cada coeficiente son los del modelo linealizado, igual que summary(lm) en R. Significativo con α = 0,05.
      </p>
      {modelo.graficos && (
        <div className="grid gap-4 md:grid-cols-2">
          {modelo.graficos.dispersion && <Grafico svg={modelo.graficos.dispersion} titulo="Dispersión con la curva ajustada" />}
          <Grafico svg={modelo.graficos.residuos} titulo="Residuos estandarizados frente a valores ajustados" />
        </div>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Si los residuos muestran un patrón, el poder predictivo es dudoso.</p>
      {children}
    </section>
  );
}

function FormularioDePrediccion({ sesionId, modelo }: { sesionId: string; modelo: ModeloAjustado }) {
  const [valores, setValores] = useState<string[]>(modelo.predictoras.map(() => ''));
  const predecir = usePredecir(sesionId);
  const completos = valores.every((valor) => valor.trim() !== '' && Number.isFinite(Number(valor)));

  const onPredecir = (evento: FormEvent) => {
    evento.preventDefault();
    predecir.mutate(valores.map(Number));
  };

  return (
    <form onSubmit={onPredecir} className="space-y-3" aria-label="Predicción">
      <p className={CLASE_AVISO_DE_EXITO}>Modelo elegido: {modelo.nombre}. Va al informe, con las predicciones que hagas.</p>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Predecir «{modelo.objetivo}»</h3>
      <div className="flex flex-wrap gap-4">
        {modelo.rangos.map((rango, j) => (
          <label key={rango.predictora} className="text-sm text-slate-700 dark:text-slate-300">
            <span className="block">{rango.predictora}</span>
            <input
              type="number"
              step="any"
              value={valores[j]}
              onChange={(e) => setValores((actuales) => actuales.map((v, i) => (i === j ? e.target.value : v)))}
              className="campo-formulario w-32"
            />
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              Observado: {numero(rango.minimo)} a {numero(rango.maximo)}
            </span>
          </label>
        ))}
      </div>
      <button type="submit" className={CLASE_BOTON_PRIMARIO} disabled={!completos || predecir.isPending}>
        Predecir
      </button>
      {predecir.isError && <MensajeError mensaje={mensajeDeError(predecir.error)} />}
      {predecir.data && (
        <div role="status" className={predecir.data.extrapolacion ? CLASE_AVISO_DE_ATENCION : CLASE_AVISO_INFORMATIVO}>
          <p className="font-medium">
            Ŷ = {numero(predecir.data.yEstimado)}
            {predecir.data.extrapolacion && ` — ${MARCA_EXTRAPOLACION}`}
          </p>
          {predecir.data.fueraDeRango.map((fuera) => (
            <p key={fuera.predictora} className="text-xs">
              «{fuera.predictora}» = {fuera.valor} está fuera del rango observado [{numero(fuera.minimo)}, {numero(fuera.maximo)}].
            </p>
          ))}
        </div>
      )}
    </form>
  );
}
