import { useState } from 'react';
import { useBitacoraDeDataset, useExportarDataset, useVerificarIntegridad, useVersionesDeDataset } from '../../hooks/useAnalisisDatos';
import { Spinner } from '../../components/ui/Spinner';
import { EstadoVacio } from '../../components/ui/EstadoVacio';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { descargarArchivo } from '../../utils/descargarArchivo';
import type { EntradaDeBitacora, ResumenDeVersion } from '../../api/analisisDatosService';
import { ETIQUETA_DE_OPERACION, nombreDeVersion } from '../../constants/tiposDeVariable';
import { CLASE_BOTON_SECUNDARIO, CLASE_CABECERA_DE_TABLA, CLASE_TARJETA } from './estilos';

function fechaYHora(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? '—' : fecha.toLocaleString();
}

function resumenDeOperaciones(version: ResumenDeVersion): string {
  if (version.esOriginal) return 'El archivo tal como se cargó';
  if (version.operaciones.length === 0) return '—';
  return version.operaciones
    .map((operacion) => `${ETIQUETA_DE_OPERACION[operacion.operacion]} de ${operacion.variable ?? '—'} (${operacion.metodo})`)
    .join('; ');
}

// A qué versión se refiere una entrada de la bitácora: las limpiezas van de
// una versión a otra; corregir un tipo o definir la variable objetivo se
// hacen SOBRE una versión, sin generar otra.
function versionDeLaEntrada(entrada: EntradaDeBitacora): string {
  const origen = nombreDeVersion(entrada.versionOrigen).toLowerCase();
  return entrada.versionResultado === null ? `sobre ${origen}` : `de ${origen} a versión ${entrada.versionResultado}`;
}

// RF-139: el criterio con el que quedó el dataset ("Alto desde 8, Bajo desde 0"
// o "Baja < Media < Alta"), más la columna clave si la hay.
function detalleDelCriterio(entrada: EntradaDeBitacora): string {
  const nuevo = entrada.detalle.nuevo as
    | { criterio?: { umbrales?: Array<{ minimo: number; etiqueta: string }>; ordenCategorias?: string[] } | null; columnaClave?: string | null }
    | undefined;
  const criterio = nuevo?.criterio;
  if (!criterio) return entrada.metodo;
  const reglas = criterio.umbrales
    ? criterio.umbrales.map((umbral) => `${umbral.etiqueta} desde ${umbral.minimo}`).join(', ')
    : (criterio.ordenCategorias ?? []).join(' < ');
  const clave = nuevo?.columnaClave ? `; columna clave: ${nuevo.columnaClave}` : '';
  return `${entrada.metodo}: ${reglas}${clave}`;
}

function detalleDeLaEntrada(entrada: EntradaDeBitacora): string {
  if (entrada.operacion === 'configurar_criterio') return detalleDelCriterio(entrada);
  const valor = entrada.detalle.valorImputado;
  if (typeof valor === 'number') return `${entrada.metodo} (valor: ${Number(valor.toFixed(4))})`;
  if (typeof valor === 'string' || typeof valor === 'boolean') return `${entrada.metodo} (valor: ${String(valor)})`;
  return entrada.metodo;
}

// RF-135: el analista vuelve a subir el archivo que tiene y se compara con el
// valor de verificación (SHA-256) que se guardó al cargar el original.
function VerificarIntegridad({ datasetOriginalId }: { datasetOriginalId: string }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const verificar = useVerificarIntegridad();
  const resultado = verificar.data;

  return (
    <section className="space-y-2" aria-labelledby="titulo-integridad">
      <h3 id="titulo-integridad" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        Integridad del original
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Al cargar el dataset guardamos su valor de verificación (SHA-256). Subí el archivo que tenés y te decimos si es idéntico al
        original: el sistema nunca lo modifica, las limpiezas van a versiones nuevas.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-slate-700 dark:text-slate-300">
          <span className="sr-only">Archivo a comparar con el original</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.json"
            aria-label="Archivo a comparar con el original"
            onChange={(evento) => {
              verificar.reset();
              setArchivo(evento.target.files?.[0] ?? null);
            }}
            className="text-sm"
          />
        </label>
        <button
          type="button"
          className={CLASE_BOTON_SECUNDARIO}
          disabled={!archivo || verificar.isPending}
          onClick={() => archivo && verificar.mutate({ datasetId: datasetOriginalId, archivo })}
        >
          {verificar.isPending ? 'Verificando…' : 'Verificar integridad'}
        </button>
      </div>
      {verificar.isError && <MensajeError mensaje={mensajeDeError(verificar.error)} />}
      {resultado && (
        <p
          role="status"
          className={`rounded-md border px-4 py-3 text-sm ${
            resultado.coincide
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300'
          }`}
        >
          {resultado.coincide
            ? 'Es idéntico al original que cargaste: no cambió nada.'
            : resultado.hashOriginal === null
              ? 'Este dataset se cargó antes de que se guardara su valor de verificación: no se puede comprobar.'
              : 'No coincide con el original que cargaste: es otro archivo o fue modificado.'}
          <span className="mt-1 block break-all text-xs opacity-80">
            Archivo subido: {resultado.hashActual}
            {resultado.hashOriginal && ` · Original: ${resultado.hashOriginal}`}
          </span>
        </p>
      )}
    </section>
  );
}

interface Props {
  // El dataset abierto: sirve el id del original o el de cualquier versión.
  datasetId: string;
  nombreArchivo: string;
  abriendo: boolean;
  onAbrir: (datasetId: string) => void;
}

// RF-136: las versiones numeradas del dataset — consultarlas, volver a abrir
// cualquiera (también el original) y exportarla. RF-123: la bitácora con todo
// lo que se le hizo, operación por operación.
export function VersionesSeccion({ datasetId, nombreArchivo, abriendo, onAbrir }: Props) {
  const versiones = useVersionesDeDataset(datasetId);
  const bitacora = useBitacoraDeDataset(datasetId);
  const exportar = useExportarDataset();
  const original = versiones.data?.find((version) => version.esOriginal);

  const onExportar = (version: ResumenDeVersion) => {
    const base = nombreArchivo.replace(/\.[^.]+$/, '');
    const sufijo = version.esOriginal ? 'original' : `version-${version.version}`;
    exportar.mutate(version.datasetId, { onSuccess: (blob) => descargarArchivo(blob, `${base}-${sufijo}.xlsx`) });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Versiones</h3>
        {versiones.isLoading && <Spinner etiqueta="Cargando versiones…" />}
        {versiones.isError && <MensajeError mensaje={mensajeDeError(versiones.error)} />}
        {versiones.data && (
          <div className={`overflow-x-auto ${CLASE_TARJETA}`}>
            <table className="w-full text-left text-sm">
              <thead className={CLASE_CABECERA_DE_TABLA}>
                <tr>
                  <th className="px-4 py-2">Versión</th>
                  <th className="px-4 py-2">Generada desde</th>
                  <th className="px-4 py-2">Fecha</th>
                  <th className="px-4 py-2">Filas × columnas</th>
                  <th className="px-4 py-2">Qué se hizo</th>
                  <th className="px-4 py-2">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {versiones.data.map((version) => {
                  const esLaAbierta = version.datasetId === datasetId;
                  return (
                    <tr key={version.datasetId} className="align-top">
                      <td className="whitespace-nowrap px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {nombreDeVersion(version.version)}
                        {esLaAbierta && <span className="ml-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">(abierta)</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">
                        {version.versionBase === null ? '—' : nombreDeVersion(version.versionBase)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">{fechaYHora(version.fecha)}</td>
                      <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">
                        {version.totalFilas ?? '—'} × {version.totalColumnas}
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{resumenDeOperaciones(version)}</td>
                      <td className="px-4 py-2">
                        <span className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={CLASE_BOTON_SECUNDARIO}
                            disabled={esLaAbierta || abriendo}
                            onClick={() => onAbrir(version.datasetId)}
                            aria-label={`Abrir ${nombreDeVersion(version.version).toLowerCase()}`}
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            className={CLASE_BOTON_SECUNDARIO}
                            disabled={exportar.isPending}
                            onClick={() => onExportar(version)}
                            aria-label={`Exportar ${nombreDeVersion(version.version).toLowerCase()} a Excel`}
                          >
                            Exportar
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {exportar.isError && <MensajeError mensaje={mensajeDeError(exportar.error)} />}
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Cada limpieza genera una versión nueva; ninguna versión se modifica después de creada. Abrir una versión anterior no
          borra las posteriores.
        </p>
      </section>

      {original && <VerificarIntegridad datasetOriginalId={original.datasetId} />}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Bitácora</h3>
        {bitacora.isLoading && <Spinner etiqueta="Cargando la bitácora…" />}
        {bitacora.isError && <MensajeError mensaje={mensajeDeError(bitacora.error)} />}
        {bitacora.data && bitacora.data.length === 0 && (
          <EstadoVacio mensaje="Todavía no se hizo ninguna operación sobre este dataset." />
        )}
        {bitacora.data && bitacora.data.length > 0 && (
          <div className={`overflow-x-auto ${CLASE_TARJETA}`}>
            <table className="w-full text-left text-sm">
              <thead className={CLASE_CABECERA_DE_TABLA}>
                <tr>
                  <th className="px-4 py-2">Fecha</th>
                  <th className="px-4 py-2">Usuario</th>
                  <th className="px-4 py-2">Operación</th>
                  <th className="px-4 py-2">Variable</th>
                  <th className="px-4 py-2">Registros</th>
                  <th className="px-4 py-2">Método</th>
                  <th className="px-4 py-2">Versión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {bitacora.data.map((entrada) => (
                  <tr key={entrada.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">{fechaYHora(entrada.fecha)}</td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{entrada.nombreAnalista ?? '—'}</td>
                    <td className="px-4 py-2 text-slate-700 dark:text-slate-300">{ETIQUETA_DE_OPERACION[entrada.operacion]}</td>
                    <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{entrada.variable ?? '—'}</td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{entrada.registrosAfectados}</td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{detalleDeLaEntrada(entrada)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-600 dark:text-slate-400">{versionDeLaEntrada(entrada)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
