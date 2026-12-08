import { useState, type FormEvent } from 'react';
import { useCalidadDataset } from '../../hooks/useAnalisisDatos';
import { Spinner } from '../../components/ui/Spinner';
import { AvisoErrorSeccion } from './AvisoErrorSeccion';
import type { DiagnosticoColumna, OpcionesDeCalidad } from '../../api/analisisDatosService';
import {
  CLASE_AVISO_DE_ATENCION,
  CLASE_AVISO_DE_EXITO,
  CLASE_BOTON_PRIMARIO,
  CLASE_CABECERA_DE_TABLA,
  CLASE_TARJETA
} from './estilos';

const MAXIMO_DE_FILAS_LISTADAS = 20;
const POR_DEFECTO: OpcionesDeCalidad = { umbralFilaIncompleta: 50, columnasClave: [], rangos: [] };

// Las filas se muestran contando desde 1, como en Valores atípicos.
function listaDeFilas(indices: number[]): string {
  const visibles = indices.slice(0, MAXIMO_DE_FILAS_LISTADAS).map((indice) => indice + 1);
  const resto = indices.length - visibles.length;
  return visibles.join(', ') + (resto > 0 ? ` y ${resto} más` : '');
}

function textoDeClave(valores: Record<string, unknown>): string {
  return Object.entries(valores)
    .map(([columna, valor]) => `${columna} = ${valor === null || valor === undefined || valor === '' ? '(vacío)' : String(valor)}`)
    .join(', ');
}

const NOMBRE_DE_FORMATO: Record<string, string> = { iso: 'AAAA-MM-DD', dia_mes_anio: 'DD/MM/AAAA', date_object: 'fecha de Excel' };

type RangosEnEdicion = Record<string, { minimo: string; maximo: string }>;

function validar(umbral: string, rangos: RangosEnEdicion): { rangos: OpcionesDeCalidad['rangos']; umbral: number } | { error: string } {
  const valorUmbral = Number(umbral.replace(',', '.'));
  if (umbral.trim() === '' || !Number.isFinite(valorUmbral) || valorUmbral < 0 || valorUmbral > 100) {
    return { error: 'El umbral de filas incompletas es un porcentaje de 0 a 100.' };
  }
  const lista: OpcionesDeCalidad['rangos'] = [];
  for (const [columna, { minimo, maximo }] of Object.entries(rangos)) {
    if (minimo.trim() === '' && maximo.trim() === '') continue;
    const min = Number(minimo.replace(',', '.'));
    const max = Number(maximo.replace(',', '.'));
    if (minimo.trim() === '' || maximo.trim() === '' || !Number.isFinite(min) || !Number.isFinite(max)) {
      return { error: `Para validar "${columna}" indicá el mínimo y el máximo.` };
    }
    if (min > max) return { error: `En "${columna}" el mínimo no puede ser mayor que el máximo.` };
    lista.push({ columna, minimo: min, maximo: max });
  }
  return { rangos: lista, umbral: valorUmbral };
}

interface Props {
  sesionId: string;
  columnas: DiagnosticoColumna[];
  onReiniciar: () => void;
}

// M-15: RF-114 (filas incompletas con umbral), RF-116 / RF-23 (duplicados
// exactos o por columnas clave: se marcan, nunca se borran), RF-117 (valores
// incompatibles con el tipo y fuera del rango válido) y RF-118 (formatos
// inconsistentes, con la normalización sugerida sin aplicarla).
export function CalidadSeccion({ sesionId, columnas, onReiniciar }: Props) {
  const [aplicadas, setAplicadas] = useState<OpcionesDeCalidad>(POR_DEFECTO);
  const [umbral, setUmbral] = useState('50');
  const [clave, setClave] = useState<string[]>([]);
  const [rangos, setRangos] = useState<RangosEnEdicion>({});
  const { data, isLoading, isError, error, isFetching } = useCalidadDataset(sesionId, aplicadas);
  const numericas = columnas.filter((columna) => columna.tipo === 'numerica');
  const validacion = validar(umbral, rangos);

  const onAnalizar = (evento: FormEvent) => {
    evento.preventDefault();
    if ('error' in validacion) return;
    setAplicadas({ umbralFilaIncompleta: validacion.umbral, columnasClave: clave, rangos: validacion.rangos });
  };

  const cambiarRango = (columna: string, campo: 'minimo' | 'maximo', valor: string) =>
    setRangos((actuales) => ({ ...actuales, [columna]: { ...(actuales[columna] ?? { minimo: '', maximo: '' }), [campo]: valor } }));

  const conProblemasDeTipo = data?.diagnostico.columnas.filter((columna) => columna.valoresInconsistentes > 0) ?? [];
  const conFormatos = data?.diagnostico.columnas.filter((columna) => columna.formatoFechaInconsistente || columna.formatoTextoInconsistente) ?? [];

  return (
    <div className="space-y-6">
      <form onSubmit={onAnalizar} className="space-y-4" noValidate>
        <label className="block text-sm text-slate-700 dark:text-slate-300">
          <span className="mb-1 block font-medium">Fila incompleta si le falta más del (%)</span>
          <input type="number" min="0" max="100" value={umbral} onChange={(e) => setUmbral(e.target.value)} className="campo-formulario w-28" />
        </label>

        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-slate-700 dark:text-slate-300">Columnas clave para buscar duplicados</legend>
          <p className="text-xs text-slate-500 dark:text-slate-400">Sin ninguna marcada, se buscan filas idénticas en todas las columnas.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {columnas.map((columna) => (
              <label key={columna.nombre} className="flex items-center gap-1 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={clave.includes(columna.nombre)}
                  onChange={(e) =>
                    setClave((actual) => (e.target.checked ? [...actual, columna.nombre] : actual.filter((nombre) => nombre !== columna.nombre)))
                  }
                />
                {columna.nombre}
              </label>
            ))}
          </div>
        </fieldset>

        {numericas.length > 0 && (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-300">Rango válido por columna (opcional)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {numericas.map((columna) => (
                <div key={columna.nombre} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="w-32 truncate font-medium" title={columna.nombre}>
                    {columna.nombre}
                  </span>
                  <input
                    type="number"
                    aria-label={`Mínimo válido de ${columna.nombre}`}
                    placeholder="mín."
                    value={rangos[columna.nombre]?.minimo ?? ''}
                    onChange={(e) => cambiarRango(columna.nombre, 'minimo', e.target.value)}
                    className="campo-formulario w-24"
                  />
                  <input
                    type="number"
                    aria-label={`Máximo válido de ${columna.nombre}`}
                    placeholder="máx."
                    value={rangos[columna.nombre]?.maximo ?? ''}
                    onChange={(e) => cambiarRango(columna.nombre, 'maximo', e.target.value)}
                    className="campo-formulario w-24"
                  />
                </div>
              ))}
            </div>
          </fieldset>
        )}

        {'error' in validacion && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {validacion.error}
          </p>
        )}
        <button type="submit" disabled={'error' in validacion || isFetching} className={CLASE_BOTON_PRIMARIO}>
          {isFetching ? 'Analizando…' : 'Analizar calidad'}
        </button>
      </form>

      {isLoading && <Spinner etiqueta="Analizando la calidad…" />}
      {isError && <AvisoErrorSeccion error={error} onReiniciar={onReiniciar} />}

      {data && (
        <div className="space-y-4 text-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Esto solo detecta y marca: no cambia ni borra ninguna fila del dataset.</p>

          <section aria-labelledby="calidad-incompletas" className="space-y-1">
            <h3 id="calidad-incompletas" className="font-semibold text-slate-900 dark:text-slate-100">
              Filas incompletas
            </h3>
            <p className="text-slate-700 dark:text-slate-300" data-testid="calidad-incompletas">
              {data.filasIncompletas.filasIncompletas.length} de {data.diagnostico.totalFilas} fila(s) con más del{' '}
              {data.filasIncompletas.umbralPorcentaje} % de campos vacíos
              {data.filasIncompletas.filasIncompletas.length > 0 &&
                `: filas ${listaDeFilas(data.filasIncompletas.filasIncompletas.map((fila) => fila.indiceFila))}`}
              .
            </p>
          </section>

          <section aria-labelledby="calidad-duplicados" className="space-y-2">
            <h3 id="calidad-duplicados" className="font-semibold text-slate-900 dark:text-slate-100">
              Duplicados
            </h3>
            <p className="text-slate-700 dark:text-slate-300" data-testid="calidad-duplicados">
              {data.duplicados.totalFilasDuplicadas === 0
                ? 'No hay filas duplicadas'
                : `${data.duplicados.totalFilasDuplicadas} fila(s) duplicada(s) en ${data.duplicados.grupos.length} grupo(s)`}{' '}
              {aplicadas.columnasClave.length > 0 ? `por ${aplicadas.columnasClave.join(', ')}` : '(filas idénticas en todas las columnas)'}.
            </p>
            {data.duplicados.grupos.length > 0 && (
              <div className={`overflow-x-auto ${CLASE_TARJETA}`}>
                <table className="w-full text-left">
                  <thead className={CLASE_CABECERA_DE_TABLA}>
                    <tr>
                      <th className="px-4 py-2">Filas marcadas como duplicadas</th>
                      <th className="px-4 py-2">Valores que se repiten</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {data.duplicados.grupos.map((grupo) => (
                      <tr key={grupo.indicesFilas.join('-')}>
                        <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">{listaDeFilas(grupo.indicesFilas)}</td>
                        <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{textoDeClave(grupo.valoresClave)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="calidad-valores" className="space-y-1">
            <h3 id="calidad-valores" className="font-semibold text-slate-900 dark:text-slate-100">
              Valores que no tienen sentido
            </h3>
            {conProblemasDeTipo.length === 0 && (data.validacionesRango ?? []).every((v) => v.cantidadFueraDeRango === 0) && (
              <p className={CLASE_AVISO_DE_EXITO}>No se encontraron valores incompatibles con el tipo ni fuera de rango.</p>
            )}
            <ul className="space-y-1 text-slate-700 dark:text-slate-300">
              {conProblemasDeTipo.map((columna) => (
                <li key={columna.nombre}>
                  <span className="font-medium">{columna.nombre}</span>: {columna.valoresInconsistentes} valor(es) que no son del tipo de la
                  columna ({columna.tipo}).
                </li>
              ))}
              {(data.validacionesRango ?? []).map((validacionDeRango) => (
                <li key={validacionDeRango.columna}>
                  <span className="font-medium">{validacionDeRango.columna}</span>: {validacionDeRango.cantidadFueraDeRango} valor(es) fuera de{' '}
                  {validacionDeRango.minimo} a {validacionDeRango.maximo}
                  {validacionDeRango.filasFueraDeRango.length > 0 &&
                    ` (filas ${listaDeFilas(validacionDeRango.filasFueraDeRango.map((fila) => fila.indiceFila))})`}
                  .
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="calidad-formatos" className="space-y-1">
            <h3 id="calidad-formatos" className="font-semibold text-slate-900 dark:text-slate-100">
              Formatos inconsistentes
            </h3>
            {conFormatos.length === 0 ? (
              <p className="text-slate-600 dark:text-slate-400">Cada columna usa un solo formato.</p>
            ) : (
              <ul className="space-y-2">
                {conFormatos.map((columna) => (
                  <li key={columna.nombre} className={CLASE_AVISO_DE_ATENCION}>
                    <p className="font-medium">{columna.nombre}</p>
                    {columna.formatoFechaInconsistente && (
                      <p>
                        Fechas en{' '}
                        {columna.formatoFechaInconsistente.formatosEncontrados
                          .map((f) => `${NOMBRE_DE_FORMATO[f.formato] ?? f.formato} (${f.cantidad}, ej. ${f.ejemplo})`)
                          .join(' y ')}
                        . Sugerencia: unificar en {columna.formatoFechaInconsistente.normalizacionSugerida}.
                      </p>
                    )}
                    {columna.formatoTextoInconsistente?.grupos.map((grupo) => (
                      <p key={grupo.formaNormalizada}>
                        {grupo.variantes.map((v) => `"${v.valorCrudo}" (${v.cantidad})`).join(', ')}: parecen el mismo valor. Sugerencia:
                        escribirlos igual.
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">Las sugerencias no se aplican solas.</p>
          </section>
        </div>
      )}
    </div>
  );
}
