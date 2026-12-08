import { useState } from 'react';
import { useEliminarCarga, useMoverCarga, useSeriesDeDatasets } from '../../hooks/useAnalisisDatos';
import type { DiferenciasConLaCargaAnterior, ResumenDeCarga, ResumenDeSerie } from '../../api/analisisDatosService';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { mensajeDeError } from '../../utils/mensajeDeError';
import {
  CLASE_AVISO_DE_EXITO,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_CABECERA_DE_TABLA,
  CLASE_SELECTOR,
  CLASE_TARJETA
} from './estilos';

interface Props {
  abriendo: boolean;
  onAbrir: (datasetId: string) => void;
}

// En palabras, en qué se diferencia una carga de la anterior de su serie.
function describirDiferencias(diferencias: DiferenciasConLaCargaAnterior | null): string[] {
  if (!diferencias) return ['Primera carga de la serie'];
  if (diferencias.contenido === 'identico') return ['Mismo archivo que la anterior (contenido idéntico)'];

  const partes: string[] = [];
  const { diferenciaDeFilas: filas } = diferencias;
  if (filas === null) partes.push('Filas: sin dato para comparar');
  else if (filas === 0) partes.push('Mismas filas');
  else partes.push(`${filas > 0 ? '+' : '−'}${Math.abs(filas)} fila(s)`);
  if (diferencias.columnasAgregadas.length > 0) partes.push(`Columnas agregadas: ${diferencias.columnasAgregadas.join(', ')}`);
  if (diferencias.columnasQuitadas.length > 0) partes.push(`Columnas quitadas: ${diferencias.columnasQuitadas.join(', ')}`);
  if (diferencias.columnasAgregadas.length === 0 && diferencias.columnasQuitadas.length === 0) partes.push('Mismas columnas');
  partes.push(diferencias.contenido === 'distinto' ? 'Contenido distinto' : 'Sin hash para comparar el contenido');
  return partes;
}

// Las series de otra fuente que no existen en la base (una carga sin serie,
// que no debería haber) no se ofrecen como destino.
const esSerieReal = (serie: ResumenDeSerie) => !serie.serieId.startsWith('sin-serie:');

function MoverCargaDialogo({
  carga,
  serieActual,
  series,
  onCerrar,
  onMovida
}: {
  carga: ResumenDeCarga;
  serieActual: ResumenDeSerie;
  series: ResumenDeSerie[];
  onCerrar: () => void;
  onMovida: (mensaje: string) => void;
}) {
  const destinos = series.filter((serie) => esSerieReal(serie) && serie.serieId !== serieActual.serieId);
  const [destino, setDestino] = useState<string>(destinos[0]?.serieId ?? 'nueva');
  const [nombreNuevo, setNombreNuevo] = useState(carga.nombreArchivo);
  const mover = useMoverCarga();
  const valido = destino !== 'nueva' || nombreNuevo.trim().length > 0;

  const onMover = () => {
    mover.mutate(
      { datasetId: carga.datasetId, destino: destino === 'nueva' ? { nuevaSerie: nombreNuevo } : { serieId: destino } },
      {
        onSuccess: (resultado) =>
          onMovida(
            `«${resultado.nombreArchivo}» pasó a la serie «${resultado.serieNueva.nombre}».` +
              (resultado.serieAnteriorDescartada ? ` La serie «${serieActual.nombre}» quedó vacía y se quitó.` : '')
          )
      }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4" role="dialog" aria-modal="true" aria-labelledby="mover-carga-titulo">
      <div className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-xl dark:bg-slate-800">
        <h2 id="mover-carga-titulo" className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Mover «{carga.nombreArchivo}» a otra serie
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Hoy está en la serie «{serieActual.nombre}». Sus versiones procesadas van con ella. No se borra nada.
        </p>
        <label className="block text-sm text-slate-700 dark:text-slate-300">
          <span className="mb-1 block font-medium">Serie de destino</span>
          <select className={`w-full ${CLASE_SELECTOR}`} value={destino} onChange={(evento) => setDestino(evento.target.value)}>
            {destinos.map((serie) => (
              <option key={serie.serieId} value={serie.serieId}>
                {serie.nombre} ({serie.cargas.length} carga(s))
              </option>
            ))}
            <option value="nueva">Una serie nueva…</option>
          </select>
        </label>
        {destino === 'nueva' && (
          <label className="block text-sm text-slate-700 dark:text-slate-300">
            <span className="mb-1 block font-medium">Nombre de la serie nueva</span>
            <input className={`w-full ${CLASE_SELECTOR}`} value={nombreNuevo} onChange={(evento) => setNombreNuevo(evento.target.value)} />
          </label>
        )}
        {mover.isError && <MensajeError mensaje={mensajeDeError(mover.error)} />}
        <div className="flex justify-end gap-3">
          <button type="button" className={CLASE_BOTON_SECUNDARIO} onClick={onCerrar} disabled={mover.isPending}>
            Cancelar
          </button>
          <button type="button" className={CLASE_BOTON_PRIMARIO} onClick={onMover} disabled={!valido || mover.isPending}>
            {mover.isPending ? 'Moviendo…' : 'Mover'}
          </button>
        </div>
      </div>
    </div>
  );
}

function BorrarCargaDialogo({ carga, onCerrar, onBorrada }: { carga: ResumenDeCarga; onCerrar: () => void; onBorrada: (mensaje: string) => void }) {
  const [confirmacion, setConfirmacion] = useState('');
  const eliminar = useEliminarCarga();

  const onBorrar = () => {
    eliminar.mutate(
      { datasetId: carga.datasetId, confirmacion },
      {
        onSuccess: (resultado) =>
          onBorrada(
            `Borraste «${resultado.nombreArchivo}» con ${resultado.versionesProcesadasEliminadas} versión(es) procesada(s). ` +
              'Queda registrado en la auditoría.' +
              (resultado.serieDescartada && resultado.serie ? ` La serie «${resultado.serie.nombre}» quedó vacía y se quitó.` : '')
          )
      }
    );
  };

  return (
    <ConfirmModal
      titulo={`Borrar «${carga.nombreArchivo}»`}
      textoConfirmar="Borrar la carga"
      confirmando={eliminar.isPending}
      confirmarDeshabilitado={confirmacion !== carga.nombreArchivo}
      onCancelar={onCerrar}
      onConfirmar={onBorrar}
      mensaje={
        <div className="space-y-3">
          <p>
            Se borra la carga {carga.numero} con todo su árbol de limpieza
            {carga.versionesProcesadas > 0 ? ` (${carga.versionesProcesadas} versión(es) procesada(s))` : ''}. No se puede deshacer. Las demás
            cargas de la serie no se tocan.
          </p>
          <label className="block">
            <span className="mb-1 block">
              Para confirmar, escribí el nombre del archivo: <strong className="text-slate-900 dark:text-slate-100">{carga.nombreArchivo}</strong>
            </span>
            <input
              className={`w-full ${CLASE_SELECTOR}`}
              value={confirmacion}
              onChange={(evento) => setConfirmacion(evento.target.value)}
              aria-label="Nombre del archivo a borrar"
              autoComplete="off"
            />
          </label>
          {eliminar.isError && <MensajeError mensaje={mensajeDeError(eliminar.error)} />}
        </div>
      }
    />
  );
}

// RF-136 + RF-22: lo que el analista ya cargó, agrupado en series. Cada carga
// conserva su árbol de limpieza; abrir una carga anterior es restaurarla:
// se sigue trabajando sobre ella sin borrar las demás.
export function MisDatasets({ abriendo, onAbrir }: Props) {
  const { data, isLoading, isError, error } = useSeriesDeDatasets();
  const [moviendo, setMoviendo] = useState<{ carga: ResumenDeCarga; serie: ResumenDeSerie } | null>(null);
  const [borrando, setBorrando] = useState<ResumenDeCarga | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  if (isLoading) return <Spinner etiqueta="Cargando tus datasets…" />;
  if (isError) return <MensajeError mensaje={mensajeDeError(error)} />;
  if ((!data || data.length === 0) && !aviso) return null;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Mis datasets</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Cada archivo que subís queda guardado como una carga. Las cargas sucesivas de un mismo dataset forman una serie. Abrir una carga
          anterior es restaurarla: seguís trabajando sobre ella y las demás quedan como están.
        </p>
      </div>

      {aviso && (
        <p className={CLASE_AVISO_DE_EXITO} role="status">
          {aviso}
        </p>
      )}

      {(data ?? []).map((serie) => (
        <article key={serie.serieId} aria-label={`Serie ${serie.nombre}`} className={`overflow-x-auto ${CLASE_TARJETA}`}>
          <h3 className="px-4 pt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {serie.nombre}{' '}
            <span className="font-normal text-slate-500 dark:text-slate-400">
              — {serie.cargas.length === 1 ? '1 carga' : `${serie.cargas.length} cargas`}
            </span>
          </h3>
          <table className="mt-2 w-full text-left text-sm">
            <thead className={CLASE_CABECERA_DE_TABLA}>
              <tr>
                <th className="px-4 py-2">Carga</th>
                <th className="px-4 py-2">Archivo</th>
                <th className="px-4 py-2">Cargada</th>
                <th className="px-4 py-2">Filas × columnas</th>
                <th className="px-4 py-2">Respecto de la anterior</th>
                <th className="px-4 py-2">Versiones procesadas</th>
                <th className="px-4 py-2">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {serie.cargas.map((carga) => (
                <tr key={carga.datasetId}>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{carga.numero}</td>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{carga.nombreArchivo}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">{new Date(carga.fechaCarga).toLocaleString()}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">
                    {carga.totalFilas ?? '—'} × {carga.columnas.length}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400" data-testid={`diferencias-${carga.datasetId}`}>
                    <ul className="space-y-0.5">
                      {describirDiferencias(carga.diferencias).map((parte) => (
                        <li key={parte}>{parte}</li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{carga.versionesProcesadas}</td>
                  <td className="px-4 py-2">
                    <span className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={CLASE_BOTON_SECUNDARIO}
                        disabled={abriendo}
                        onClick={() => onAbrir(carga.datasetId)}
                        aria-label={`Abrir el original de ${carga.nombreArchivo} (carga ${carga.numero})`}
                      >
                        Original
                      </button>
                      {carga.versionesProcesadas > 0 && (
                        <button
                          type="button"
                          className={CLASE_BOTON_SECUNDARIO}
                          disabled={abriendo}
                          onClick={() => onAbrir(carga.ultimaVersion.datasetId)}
                          aria-label={`Abrir la versión ${carga.ultimaVersion.version} de ${carga.nombreArchivo} (carga ${carga.numero})`}
                        >
                          Versión {carga.ultimaVersion.version}
                        </button>
                      )}
                      {esSerieReal(serie) && (
                        <button
                          type="button"
                          className={CLASE_BOTON_SECUNDARIO}
                          onClick={() => {
                            setAviso(null);
                            setMoviendo({ carga, serie });
                          }}
                          aria-label={`Mover ${carga.nombreArchivo} (carga ${carga.numero}) a otra serie`}
                        >
                          Mover…
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${CLASE_BOTON_SECUNDARIO} text-red-700 dark:text-red-400`}
                        onClick={() => {
                          setAviso(null);
                          setBorrando(carga);
                        }}
                        aria-label={`Borrar ${carga.nombreArchivo} (carga ${carga.numero})`}
                      >
                        Borrar…
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ))}

      {moviendo && data && (
        <MoverCargaDialogo
          carga={moviendo.carga}
          serieActual={moviendo.serie}
          series={data}
          onCerrar={() => setMoviendo(null)}
          onMovida={(mensaje) => {
            setMoviendo(null);
            setAviso(mensaje);
          }}
        />
      )}
      {borrando && (
        <BorrarCargaDialogo
          carga={borrando}
          onCerrar={() => setBorrando(null)}
          onBorrada={(mensaje) => {
            setBorrando(null);
            setAviso(mensaje);
          }}
        />
      )}
    </section>
  );
}
