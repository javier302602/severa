import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMarcarEstado, useRanking } from '../../hooks/usePriorizacion';
import { type NivelDeRiesgo, type PesosDelRanking, type RelacionPlazoReal } from '../../api/priorizacionService';
import { RotuloEscala } from '../../components/ui/RotuloEscala';
import { BadgeNivelRiesgo } from '../../components/ui/BadgeNivelRiesgo';
import { BadgeEstadoRemediacion } from '../../components/ui/BadgeEstadoRemediacion';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { EstadoVacio } from '../../components/ui/EstadoVacio';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { RUTAS } from '../../routes/paths';

// Carga por etapas (2026-07-19): antes esta pantalla siempre traía TODO el
// catálogo del analista de una sola llamada — con datasets grandes (cientos
// de miles de filas), eso significa una respuesta enorme y una espera larga
// antes de mostrar nada. Ahora se pide un nivel de riesgo por vez; cambiar
// de pestaña no bloquea ni reinicia las demás (cada una tiene su propio
// cache y su propio spinner, ver useRanking). RF-28 / RF-69: qué entra en
// cada nivel lo decide la escala del analista.
const NIVELES: readonly NivelDeRiesgo[] = ['Crítico', 'Alto', 'Moderado', 'Bajo'];

function claseDePestana(activa: boolean): string {
  return `rounded-md px-3 py-1.5 text-sm ${activa ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-600'}`;
}

// Renderizado en tandas (2026-07-19): la posición/orden del ranking depende
// del riesgo calculado sobre el catálogo COMPLETO del nivel (no se
// puede paginar en la base sin romper la numeración), así que la llamada al
// backend sigue trayendo todo — lo que se acota acá es cuántas filas se
// montan en el DOM de una sola vez, para no congelar el navegador si un
// nivel tiene miles de filas.
const TAMANO_TANDA = 200;

// RF-73: los de por defecto del backend (MotorDePriorizacion.ts).
const PESOS_POR_DEFECTO: PesosDelRanking = { pesoCriterio: 0.7, pesoUrgencia: 0.3 };

function porcentaje(peso: number, total: number): string {
  return `${Math.round((peso / total) * 100)} %`;
}

// RF-73: cómo se ordena dentro de cada nivel (MotorDePriorizacion.ts) y con
// qué pesos. Los pesos son de consulta: cambian el orden en pantalla, no se
// guardan.
function OrdenDentroDelNivel({ pesos, onAplicar }: { pesos: PesosDelRanking; onAplicar: (pesos: PesosDelRanking) => void }) {
  const [criterio, setCriterio] = useState(String(pesos.pesoCriterio));
  const [urgencia, setUrgencia] = useState(String(pesos.pesoUrgencia));
  const pc = Number(criterio.replace(',', '.'));
  const pu = Number(urgencia.replace(',', '.'));
  const error =
    criterio.trim() === '' || urgencia.trim() === '' || !Number.isFinite(pc) || !Number.isFinite(pu) || pc < 0 || pu < 0
      ? 'Los pesos son números de 0 en adelante.'
      : pc + pu === 0
        ? 'Al menos uno de los dos pesos tiene que ser mayor que 0.'
        : null;
  const total = pesos.pesoCriterio + pesos.pesoUrgencia;
  const sonLosDeDefecto = pesos.pesoCriterio === PESOS_POR_DEFECTO.pesoCriterio && pesos.pesoUrgencia === PESOS_POR_DEFECTO.pesoUrgencia;

  const onSubmit = (evento: FormEvent) => {
    evento.preventDefault();
    if (!error) onAplicar({ pesoCriterio: pc, pesoUrgencia: pu });
  };

  return (
    <section aria-labelledby="titulo-orden" className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <h2 id="titulo-orden" className="font-semibold text-slate-900 dark:text-slate-100">
        Cómo se ordena
      </h2>
      <p className="text-slate-600 dark:text-slate-400" data-testid="explicacion-del-orden">
        Primero va el nivel de riesgo: una vulnerabilidad Crítica siempre queda antes que una Alta. Dentro de cada nivel, el orden
        combina el CVSS ({porcentaje(pesos.pesoCriterio, total)}) y los días para parche ({porcentaje(pesos.pesoUrgencia, total)}):
        para cada una se mide cuánto se aparta su CVSS, y cuánto se apartan sus días, del promedio de su nivel (en desvíos estándar), y
        se suman con esos pesos. Más CVSS y más días para parche la suben. Si dos quedan iguales, va primero la de CVSS más alto y
        después la de más días.
      </p>
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3" noValidate>
        <label className="block text-slate-700 dark:text-slate-300">
          <span className="mb-1 block font-medium">Peso del CVSS</span>
          <input type="number" step="0.1" min="0" value={criterio} onChange={(e) => setCriterio(e.target.value)} className="campo-formulario w-28" />
        </label>
        <label className="block text-slate-700 dark:text-slate-300">
          <span className="mb-1 block font-medium">Peso de los días para parche</span>
          <input type="number" step="0.1" min="0" value={urgencia} onChange={(e) => setUrgencia(e.target.value)} className="campo-formulario w-28" />
        </label>
        <button
          type="submit"
          disabled={error !== null}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300"
        >
          Aplicar pesos
        </button>
        {!sonLosDeDefecto && (
          <button
            type="button"
            onClick={() => {
              setCriterio(String(PESOS_POR_DEFECTO.pesoCriterio));
              setUrgencia(String(PESOS_POR_DEFECTO.pesoUrgencia));
              onAplicar(PESOS_POR_DEFECTO);
            }}
            className="rounded-md bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600 dark:hover:bg-slate-700"
          >
            Volver a 70 % / 30 %
          </button>
        )}
      </form>
      {error && (
        <p className="text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Los pesos cambian solo el orden que ves; no se guardan.</p>
    </section>
  );
}

// RF-72: plazo recomendado frente al tiempo real que tomó (Días para Parche).
function PlazoFrenteAlReal({ relacion }: { relacion?: RelacionPlazoReal }) {
  if (!relacion || !relacion.aplicable) {
    return (
      <span className="text-slate-500 dark:text-slate-400" title={relacion && !relacion.aplicable ? relacion.motivo : undefined}>
        Sin dato
      </span>
    );
  }
  const { diferenciaDias, cumplioPlazo } = relacion;
  return (
    <span className={cumplioPlazo ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}>
      {cumplioPlazo
        ? `Dentro del plazo (${diferenciaDias === 0 ? 'justo' : `${-diferenciaDias} días antes`})`
        : `Excedió el plazo por ${diferenciaDias} días`}
    </span>
  );
}

// M-09 (RF-69 a RF-76). Los botones de acción respetan la transición lineal
// del backend (Pendiente -> EnProceso -> Remediada, EstadoRemediacion.ts):
// solo se ofrece el SIGUIENTE estado válido, nunca un salto, para no
// depender de que el backend rechace un 409.
export function RankingPage() {
  const [nivel, setNivel] = useState<NivelDeRiesgo>('Crítico');
  const [cantidadVisible, setCantidadVisible] = useState(TAMANO_TANDA);
  const [pesos, setPesos] = useState<PesosDelRanking>(PESOS_POR_DEFECTO);
  const { data, isLoading, isError, error } = useRanking(nivel, pesos === PESOS_POR_DEFECTO ? undefined : pesos);
  const mutacion = useMarcarEstado();
  const entradas = data?.entradas;
  const visibles = entradas?.slice(0, cantidadVisible) ?? [];

  const onCambiarNivel = (valor: NivelDeRiesgo) => {
    setNivel(valor);
    setCantidadVisible(TAMANO_TANDA);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Priorización</h1>
        {/* RF-28 / RF-69: con qué escala se arman los niveles. RF-71: con qué
            plazos se calculó el plazo de cada fila (los de la respuesta). */}
        <RotuloEscala descripcion={data?.escala} />
        {data && (
          <p className="text-xs text-slate-600 dark:text-slate-400" data-testid="plazos-del-ranking">
            {data.plazos.descripcion}
          </p>
        )}
      </div>

      <OrdenDentroDelNivel
        pesos={pesos}
        onAplicar={(nuevos) => {
          setPesos(
            nuevos.pesoCriterio === PESOS_POR_DEFECTO.pesoCriterio && nuevos.pesoUrgencia === PESOS_POR_DEFECTO.pesoUrgencia ? PESOS_POR_DEFECTO : nuevos
          );
          setCantidadVisible(TAMANO_TANDA);
        }}
      />

      <div className="flex gap-2" role="tablist" aria-label="Nivel de riesgo">
        {NIVELES.map((valor) => (
          <button
            key={valor}
            type="button"
            role="tab"
            aria-selected={nivel === valor}
            onClick={() => onCambiarNivel(valor)}
            className={claseDePestana(nivel === valor)}
          >
            {valor}
          </button>
        ))}
      </div>

      {isLoading && <Spinner etiqueta={`Generando ranking (${nivel})…`} />}
      {isError && <MensajeError mensaje={mensajeDeError(error)} />}
      {entradas && entradas.length === 0 && (
        <EstadoVacio
          mensaje={
            <>
              No hay vulnerabilidades de nivel de riesgo "{nivel}" en tu catálogo.{' '}
              <Link to={RUTAS.dataset} className="underline">
                Importá un dataset
              </Link>{' '}
              o probá con otro nivel arriba.
            </>
          }
        />
      )}

      {mutacion.isError && <MensajeError mensaje={mensajeDeError(mutacion.error)} />}

      {entradas && entradas.length > 0 && (
        <>
        <table className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-4 py-2">#</th>
              <th className="px-4 py-2">CVE</th>
              <th className="px-4 py-2">CVSS</th>
              <th className="px-4 py-2">Nivel de riesgo</th>
              <th className="px-4 py-2">Plazo de remediación</th>
              <th className="px-4 py-2">Días para parche</th>
              <th className="px-4 py-2">Plazo frente al tiempo real</th>
              <th className="px-4 py-2">Estado</th>
              <th className="px-4 py-2">Acción</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((item) => {
              const enCurso = mutacion.isPending && mutacion.variables?.cve === item.cve;

              return (
                <tr key={item.cve} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{item.posicion}</td>
                  <td className="px-4 py-2">
                    <Link to={RUTAS.vulnerabilidadDetalle(item.cve)} className="font-medium text-slate-900 dark:text-slate-100 underline">
                      {item.cve}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{item.cvssScore.toFixed(1)}</td>
                  <td className="px-4 py-2">
                    <BadgeNivelRiesgo nivel={item.nivelDeRiesgo} />
                  </td>
                  <td className="px-4 py-2">{item.plazoRecomendado} días</td>
                  <td className="px-4 py-2">{item.diasParaParche ?? '—'}</td>
                  <td className="px-4 py-2">
                    <PlazoFrenteAlReal relacion={item.relacionPlazoReal} />
                  </td>
                  <td className="px-4 py-2">
                    <BadgeEstadoRemediacion estado={item.estado} />
                  </td>
                  <td className="px-4 py-2">
                    {item.estado === 'Pendiente' && (
                      <button
                        type="button"
                        disabled={enCurso}
                        onClick={() => mutacion.mutate({ cve: item.cve, estado: 'EnProceso' })}
                        className="rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                      >
                        {enCurso ? 'Guardando…' : 'Marcar en proceso'}
                      </button>
                    )}
                    {item.estado === 'EnProceso' && (
                      <button
                        type="button"
                        disabled={enCurso}
                        onClick={() => mutacion.mutate({ cve: item.cve, estado: 'Remediada' })}
                        className="rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                      >
                        {enCurso ? 'Guardando…' : 'Marcar remediada'}
                      </button>
                    )}
                    {item.estado === 'Remediada' && <span className="text-xs text-slate-500 dark:text-slate-400">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {cantidadVisible < entradas.length && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setCantidadVisible((actual) => actual + TAMANO_TANDA)}
              className="rounded-md border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {`Mostrar más (${visibles.length} de ${entradas.length})`}
            </button>
          </div>
        )}
        </>
      )}
    </div>
  );
}
