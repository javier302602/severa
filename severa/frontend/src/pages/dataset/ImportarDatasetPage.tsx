import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  useDeshacerImportacion,
  useDetectarColumnas,
  useImportacionesDeshacibles,
  useImportarDataset,
  useImportarDatasetDesdeUrl,
  useReiniciarDataset
} from '../../hooks/useDataset';
import { MensajeError } from '../../components/ui/MensajeError';
import { Spinner } from '../../components/ui/Spinner';
import { ComoSeLeyoElArchivo } from '../../components/ui/ComoSeLeyoElArchivo';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { descargarArchivo } from '../../utils/descargarArchivo';
import type { CambiosEnElCatalogo, ImportacionDelCatalogo, MapeoColumnas, ResumenImportacion } from '../../api/datasetService';
import { TEXTO_AYUDA_LINK_DATASET } from '../../constants/textosImportacion';

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Devuelve el ArrayBuffer (no la vista Uint8Array): con el TypeScript del
// lockfile (5.9), Uint8Array es genérico sobre su buffer y el tipo de retorno
// "Uint8Array" a secas incluye SharedArrayBuffer, que Blob no acepta —
// `npm run build` fallaba en esta línea (`vite dev` no chequea tipos, por eso
// en desarrollo no se veía).
function base64AArrayBuffer(base64: string): ArrayBuffer {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes.buffer;
}

type Modo = 'archivo' | 'link';
type CampoMapeable = keyof MapeoColumnas;

interface DefinicionCampo {
  campo: CampoMapeable;
  etiqueta: string;
  obligatorio: boolean;
  // Mismos nombres que LectorExcelDataset.ts (backend) acepta por defecto —
  // se usan acá SOLO para pre-seleccionar la columna más probable en el
  // selector, nunca se decide nada de importación del lado del cliente.
  aliasParaDeteccion: string[];
}

const CAMPOS_MAPEABLES: DefinicionCampo[] = [
  { campo: 'cve', etiqueta: 'CVE', obligatorio: true, aliasParaDeteccion: ['CVE'] },
  { campo: 'cvssScore', etiqueta: 'CVSS Score', obligatorio: true, aliasParaDeteccion: ['CVSS Score'] },
  { campo: 'accesoRemoto', etiqueta: 'Acceso Remoto', obligatorio: true, aliasParaDeteccion: ['Acceso Remoto'] },
  { campo: 'software', etiqueta: 'Software', obligatorio: false, aliasParaDeteccion: ['Software', 'software'] },
  {
    campo: 'tipoVulnerabilidad',
    etiqueta: 'Tipo de Vulnerabilidad',
    obligatorio: false,
    aliasParaDeteccion: ['Tipo Vulnerabilidad', 'Tipo de Vulnerabilidad', 'tipo_vulnerabilidad']
  },
  {
    campo: 'diasParaParche',
    etiqueta: 'Días para Parche',
    obligatorio: false,
    aliasParaDeteccion: ['Dias para Parche', 'Días para Parche', 'dias_para_parche']
  }
];

function sugerirMapeoInicial(columnasDetectadas: string[]): MapeoColumnas {
  const mapeo: MapeoColumnas = {};
  for (const { campo, aliasParaDeteccion } of CAMPOS_MAPEABLES) {
    const coincidencia = aliasParaDeteccion.find((alias) => columnasDetectadas.includes(alias));
    if (coincidencia) {
      mapeo[campo] = coincidencia;
    }
  }
  return mapeo;
}

function claseDePestana(activa: boolean): string {
  return `rounded-md px-3 py-1.5 text-sm ${activa ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 ring-1 ring-slate-300 dark:ring-slate-600'}`;
}

function ResumenDeImportacion({ resumen }: { resumen: ResumenImportacion }) {
  return (
    <div className="space-y-3">
      {resumen.lectura && <ComoSeLeyoElArchivo lectura={resumen.lectura} />}
      <div className="rounded-lg border border-green-200 bg-green-50 p-4 dark:border-green-900/50 dark:bg-green-950/30">
        <p className="font-medium text-green-800 dark:text-green-300">
          Importación completa: {resumen.importados} importados, {resumen.rechazados} rechazados.
        </p>
        {resumen.cambiosEnElCatalogo && <CambiosDeLaImportacion cambios={resumen.cambiosEnElCatalogo} />}
        {resumen.errores.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-green-900 dark:text-green-400">
            {resumen.errores.map((error, indice) => (
              <li key={indice}>{error}</li>
            ))}
          </ul>
        )}
        {resumen.excelDescartadosBase64 && (
          <button
            type="button"
            onClick={() => descargarArchivo(new Blob([base64AArrayBuffer(resumen.excelDescartadosBase64 as string)], { type: MIME_XLSX }), 'filas-descartadas.xlsx')}
            className="mt-3 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-green-800 ring-1 ring-green-300 hover:bg-green-100 dark:bg-slate-800 dark:text-green-300 dark:ring-green-800 dark:hover:bg-slate-700"
          >
            Descargar filas rechazadas
          </button>
        )}
      </div>
    </div>
  );
}

// Mejora "mapeo flexible de columnas": una vez detectadas las columnas
// reales del archivo (useDetectarColumnas), el usuario puede indicar cuál
// corresponde a cada campo de SEVERA en vez de tener que renombrar sus
// columnas para que coincidan con el dataset de referencia del SDS. Los 3
// campos obligatorios (CVE/CVSS Score/Acceso Remoto) están marcados: si
// ninguno de los alias conocidos aparece entre las columnas detectadas, el
// selector queda en "(elegir columna)" y se avisa — el backend igual
// rechazaría la importación sin esa columna, pero avisar acá evita el viaje
// redondo.
function SelectorDeMapeo({
  columnasDetectadas,
  mapeo,
  onCambiarMapeo
}: {
  columnasDetectadas: string[];
  mapeo: MapeoColumnas;
  onCambiarMapeo: (campo: CampoMapeable, columna: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
        Indicá qué columna de tu archivo corresponde a cada campo:
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CAMPOS_MAPEABLES.map(({ campo, etiqueta, obligatorio }) => {
          const valorActual = mapeo[campo] ?? '';
          const sinDeteccion = obligatorio && valorActual === '';

          return (
            <div key={campo}>
              <label htmlFor={`mapeo-${campo}`} className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                {etiqueta}
                {obligatorio && <span className="text-red-600 dark:text-red-400"> *</span>}
              </label>
              <select
                id={`mapeo-${campo}`}
                value={valorActual}
                onChange={(evento) => onCambiarMapeo(campo, evento.target.value)}
                className="campo-formulario mt-1 w-full py-1.5"
              >
                <option value="">{obligatorio ? '(elegir columna)' : '(usar valor por defecto)'}</option>
                {columnasDetectadas.map((columna) => (
                  <option key={columna} value={columna}>
                    {columna}
                  </option>
                ))}
              </select>
              {sinDeteccion && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  No se detectó automáticamente — es obligatorio, elegí la columna.
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-500">
        * Obligatorio. Los demás campos, si no se mapean, se buscan con los nombres habituales del dataset de SIADE.
      </p>
    </div>
  );
}

// RF-22 (M-03): fecha y origen de una importación, como se muestran en toda
// la pantalla.
function describirImportacion({ fecha, origen }: { fecha: string; origen: string }): string {
  return `la del ${new Date(fecha).toLocaleString()} (${origen})`;
}

// RF-22: lo que la importación cambió en el catálogo, y si por ocupar un
// lugar alguna anterior dejó de poder deshacerse.
function CambiosDeLaImportacion({ cambios }: { cambios: CambiosEnElCatalogo }) {
  if (cambios.importacionId === null) {
    return (
      <p className="mt-2 text-sm text-green-900 dark:text-green-400">
        No cambió nada en tu catálogo: no ocupa un lugar entre las importaciones que podés deshacer.
      </p>
    );
  }
  return (
    <div className="mt-2 space-y-1 text-sm text-green-900 dark:text-green-400">
      <p>
        En tu catálogo: {cambios.agregadas} CVE nuevo(s) y {cambios.actualizadas} actualizado(s). Podés deshacerla más abajo.
      </p>
      {cambios.descartadas.map((descartada) => (
        <p key={`${descartada.fecha}-${descartada.origen}`}>
          Ya no se puede deshacer {describirImportacion(descartada)}.
        </p>
      ))}
    </div>
  );
}

// RF-22: aviso antes de importar, cuando ya hay tantas deshacibles como el
// máximo (decisión de Angel: avisar antes de descartar la más vieja).
function AvisoDeDescarte() {
  const { data } = useImportacionesDeshacibles();
  if (!data?.alImportarSeDescarta) return null;
  return (
    <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
      Ya tenés {data.maximo} importaciones que podés deshacer. Si esta importación cambia algo en tu catálogo,{' '}
      {describirImportacion(data.alImportarSeDescarta)} deja de poder deshacerse.
    </p>
  );
}

// RF-22: las últimas importaciones, para deshacerlas. Deshacer una deshace
// también las posteriores, de la más nueva a la más vieja; el estado y la
// fecha de remediación que puso el analista se conservan.
function ImportacionesDeshaciblesSection() {
  const consulta = useImportacionesDeshacibles();
  const mutacionDeshacer = useDeshacerImportacion();
  const [aDeshacer, setADeshacer] = useState<ImportacionDelCatalogo | null>(null);

  const importaciones = consulta.data?.importaciones ?? [];
  const posicion = aDeshacer ? importaciones.findIndex((importacion) => importacion.id === aDeshacer.id) : -1;
  const seDeshacen = posicion >= 0 ? importaciones.slice(0, posicion + 1) : [];

  const onConfirmar = () => {
    if (!aDeshacer) return;
    mutacionDeshacer.mutate(aDeshacer.id, { onSettled: () => setADeshacer(null) });
  };

  const deshechas = mutacionDeshacer.data?.deshechas ?? [];

  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Importaciones que podés deshacer</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Se guardan las {consulta.data?.maximo ?? 3} últimas que cambiaron algo en tu catálogo. Deshacer una deshace también las
        posteriores. El estado y la fecha de remediación que pusiste se conservan.
      </p>

      {consulta.isPending && <Spinner etiqueta="Cargando importaciones…" />}
      {consulta.isError && <MensajeError mensaje={mensajeDeError(consulta.error)} />}
      {consulta.isSuccess && importaciones.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">Todavía no hay importaciones para deshacer.</p>
      )}
      {importaciones.length > 0 && (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {importaciones.map((importacion, indice) => (
            <li key={importacion.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="text-sm">
                <p className="font-medium text-slate-800 dark:text-slate-200">{importacion.origen}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {new Date(importacion.fecha).toLocaleString()} · {importacion.agregadas} CVE nuevo(s), {importacion.actualizadas}{' '}
                  actualizado(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  mutacionDeshacer.reset();
                  setADeshacer(importacion);
                }}
                className="rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600 dark:hover:bg-slate-700"
              >
                {indice === 0 ? 'Deshacer esta' : 'Deshacer esta y las posteriores'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {mutacionDeshacer.isError && <MensajeError mensaje={mensajeDeError(mutacionDeshacer.error)} />}
      {mutacionDeshacer.isSuccess && (
        <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-300">
          Se deshicieron {deshechas.length} importación(es): {deshechas.reduce((total, d) => total + d.quitadas, 0)} CVE quitado(s) y{' '}
          {deshechas.reduce((total, d) => total + d.restauradas, 0)} con sus valores anteriores.
        </p>
      )}

      {aDeshacer && (
        <ConfirmModal
          titulo={seDeshacen.length > 1 ? `¿Deshacer ${seDeshacen.length} importaciones?` : '¿Deshacer esta importación?'}
          mensaje={
            <>
              <span className="block">Se deshacen, de la más nueva a la más vieja:</span>
              <ul className="my-2 list-disc pl-5">
                {seDeshacen.map((importacion) => (
                  <li key={importacion.id}>
                    {importacion.origen} ({new Date(importacion.fecha).toLocaleString()})
                  </li>
                ))}
              </ul>
              <span className="block">
                Los CVE que agregaron se quitan y los que actualizaron vuelven a sus valores anteriores. El estado y la fecha de
                remediación que pusiste se conservan.
              </span>
            </>
          }
          textoConfirmar="Sí, deshacer"
          confirmando={mutacionDeshacer.isPending}
          onConfirmar={onConfirmar}
          onCancelar={() => setADeshacer(null)}
        />
      )}
    </section>
  );
}

// "Restablecer datos": solo visible para administradores — el chequeo real
// es del backend (requiereRol('administrador'), DatasetController.ts); esto
// es puramente cosmético, para no mostrarle a un analista normal un botón
// que de todos modos le devolvería 403. Acción destructiva e irreversible:
// exige un modal de confirmación explícito antes de ejecutar.
function RestablecerDatosSection() {
  const [mostrarModal, setMostrarModal] = useState(false);
  const mutacionReiniciar = useReiniciarDataset();

  const onConfirmar = () => {
    mutacionReiniciar.mutate(undefined, {
      onSuccess: () => setMostrarModal(false)
    });
  };

  return (
    <section className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-6 shadow-sm dark:border-red-900/50 dark:bg-red-950/20">
      <h2 className="text-base font-semibold text-red-900 dark:text-red-300">Restablecer mis datos</h2>
      <p className="text-sm text-red-800 dark:text-red-400">
        Elimina permanentemente todas TUS vulnerabilidades cargadas en SIADE, para poder importar un dataset nuevo
        sin arrastrar el anterior. Cada analista tiene su propio catálogo aislado — esto no afecta a otros usuarios.
      </p>
      <button
        type="button"
        onClick={() => setMostrarModal(true)}
        className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
      >
        Restablecer mis datos
      </button>

      {mutacionReiniciar.isError && <MensajeError mensaje={mensajeDeError(mutacionReiniciar.error)} />}
      {mutacionReiniciar.isSuccess && (
        <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-300">
          Se eliminaron {mutacionReiniciar.data.eliminados} vulnerabilidad(es) tuya(s). Tu catálogo quedó vacío.
        </p>
      )}

      {mostrarModal && (
        <ConfirmModal
          titulo="¿Restablecer tus datos?"
          mensaje="Esto eliminará permanentemente TUS vulnerabilidades cargadas. No afecta a otros usuarios. Las importaciones que podías deshacer también se borran. Esta acción no se puede deshacer. ¿Confirmás?"
          textoConfirmar="Sí, eliminar todo lo mío"
          confirmando={mutacionReiniciar.isPending}
          onConfirmar={onConfirmar}
          onCancelar={() => setMostrarModal(false)}
        />
      )}
    </section>
  );
}

// M-03 (RF-17). No maneja 401 acá: el interceptor global de httpClient
// (ver AuthContext.tsx) fuerza logout + redirect a /login para cualquier
// respuesta 401 de cualquier pantalla, sin necesidad de repetir esa lógica
// en cada una.
//
// Sprint 17: segundo modo "Importar desde link" — toda la validación de
// seguridad (allowlist de dominios, IP privada/loopback, tamaño,
// redirecciones) vive en el backend (DetectorDeTipoDeLink/
// DescargadorDeArchivosHttp); acá solo se manda el string y se muestra el
// error tal cual lo devuelva, sin intentar adivinar de antemano si un
// dominio va a ser aceptado.
export function ImportarDatasetPage() {
  const [modo, setModo] = useState<Modo>('archivo');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [mapeo, setMapeo] = useState<MapeoColumnas>({});
  const [url, setUrl] = useState('');

  const deteccionColumnas = useDetectarColumnas();
  const mutacionArchivo = useImportarDataset();
  const mutacionUrl = useImportarDatasetDesdeUrl();

  const onSeleccionarArchivo = (evento: ChangeEvent<HTMLInputElement>) => {
    const nuevoArchivo = evento.target.files?.[0] ?? null;
    setArchivo(nuevoArchivo);
    setMapeo({});
    mutacionArchivo.reset();

    if (nuevoArchivo) {
      deteccionColumnas.mutate(nuevoArchivo, {
        onSuccess: (columnas) => setMapeo(sugerirMapeoInicial(columnas))
      });
    } else {
      deteccionColumnas.reset();
    }
  };

  const onCambiarMapeo = (campo: CampoMapeable, columna: string) => {
    setMapeo((actual) => ({ ...actual, [campo]: columna || undefined }));
  };

  const onSubmitArchivo = (evento: FormEvent) => {
    evento.preventDefault();
    if (!archivo) return;
    mutacionArchivo.mutate({ archivo, mapeoColumnas: mapeo });
  };

  const onSubmitUrl = (evento: FormEvent) => {
    evento.preventDefault();
    if (!url.trim()) return;
    mutacionUrl.mutate(url.trim());
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Importar dataset</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Subí un archivo .xlsx/.xls (máx. 5 MB), o pegá un link a un dataset público (máx. 1 GB).
        </p>
      </div>

      <AvisoDeDescarte />

      <div className="flex gap-2">
        <button type="button" onClick={() => setModo('archivo')} className={claseDePestana(modo === 'archivo')}>
          Subir archivo
        </button>
        <button type="button" onClick={() => setModo('link')} className={claseDePestana(modo === 'link')}>
          Importar desde link
        </button>
      </div>

      {modo === 'archivo' && (
        <>
          <form onSubmit={onSubmitArchivo} className="space-y-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm p-6">
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={onSeleccionarArchivo}
              className="block w-full text-sm text-slate-600 dark:text-slate-300"
            />

            {deteccionColumnas.isPending && <Spinner etiqueta="Leyendo columnas del archivo…" />}
            {deteccionColumnas.isError && <MensajeError mensaje={mensajeDeError(deteccionColumnas.error)} />}
            {deteccionColumnas.isSuccess && (
              <SelectorDeMapeo columnasDetectadas={deteccionColumnas.data} mapeo={mapeo} onCambiarMapeo={onCambiarMapeo} />
            )}

            <button
              type="submit"
              disabled={!archivo || mutacionArchivo.isPending}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300 disabled:opacity-50"
            >
              {mutacionArchivo.isPending ? 'Importando…' : 'Importar'}
            </button>
          </form>

          {mutacionArchivo.isPending && <Spinner etiqueta="Subiendo y validando el archivo…" />}
          {mutacionArchivo.isError && <MensajeError mensaje={mensajeDeError(mutacionArchivo.error)} />}
          {mutacionArchivo.isSuccess && <ResumenDeImportacion resumen={mutacionArchivo.data} />}
        </>
      )}

      {modo === 'link' && (
        <>
          <form onSubmit={onSubmitUrl} className="space-y-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm p-6">
            <div>
              <label htmlFor="url-dataset" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Link del dataset
              </label>
              <input
                id="url-dataset"
                type="url"
                placeholder="https://docs.google.com/spreadsheets/d/..."
                value={url}
                onChange={(evento) => setUrl(evento.target.value)}
                className="campo-formulario mt-1 w-full"
              />
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{TEXTO_AYUDA_LINK_DATASET}</p>
            </div>
            <button
              type="submit"
              disabled={!url.trim() || mutacionUrl.isPending}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300 disabled:opacity-50"
            >
              {mutacionUrl.isPending ? 'Importando…' : 'Importar desde link'}
            </button>
          </form>

          {mutacionUrl.isPending && <Spinner etiqueta="Descargando y validando el archivo…" />}
          {mutacionUrl.isError && <MensajeError mensaje={mensajeDeError(mutacionUrl.error)} />}
          {mutacionUrl.isSuccess && <ResumenDeImportacion resumen={mutacionUrl.data} />}
        </>
      )}

      <ImportacionesDeshaciblesSection />

      <RestablecerDatosSection />
    </div>
  );
}
