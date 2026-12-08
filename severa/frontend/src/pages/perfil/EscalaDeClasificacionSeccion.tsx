import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useEscalaDeClasificacion, useGuardarEscala, useVolverAEscalaCvss } from '../../hooks/useEscalaDeClasificacion';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { BadgeNivelRiesgo } from '../../components/ui/BadgeNivelRiesgo';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { ANCLA_ESCALA } from '../../routes/paths';
import type { CortesDeClasificacion, PlazosDeRemediacion, RangoDeNivel } from '../../api/escalaService';
import type { NivelDeRiesgo } from '../../api/priorizacionService';

type CamposDeCortes = Record<keyof CortesDeClasificacion, string>;
type CamposDePlazos = Record<keyof PlazosDeRemediacion, string>;
interface Campos {
  cortes: CamposDeCortes;
  plazos: CamposDePlazos;
}

const CAMPOS: Array<{ clave: keyof CortesDeClasificacion; etiqueta: string }> = [
  { clave: 'moderado', etiqueta: 'Moderado desde' },
  { clave: 'alto', etiqueta: 'Alto desde' },
  { clave: 'critico', etiqueta: 'Crítico desde' }
];

// RF-71: del más grave al menos grave, el orden en que se validan.
const CAMPOS_DE_PLAZO: Array<{ clave: keyof PlazosDeRemediacion; nivel: NivelDeRiesgo }> = [
  { clave: 'critico', nivel: 'Crítico' },
  { clave: 'alto', nivel: 'Alto' },
  { clave: 'moderado', nivel: 'Moderado' },
  { clave: 'bajo', nivel: 'Bajo' }
];

// El mismo tope que PlazosDeRemediacion en el backend (diez años).
const PLAZO_MAXIMO_EN_DIAS = 3650;

const CLAVE_DE_PLAZO: Record<NivelDeRiesgo, keyof PlazosDeRemediacion> = { Crítico: 'critico', Alto: 'alto', Moderado: 'moderado', Bajo: 'bajo' };

function aCampos(cortes: CortesDeClasificacion, plazos: PlazosDeRemediacion): Campos {
  return {
    cortes: { moderado: cortes.moderado.toFixed(1), alto: cortes.alto.toFixed(1), critico: cortes.critico.toFixed(1) },
    plazos: { critico: String(plazos.critico), alto: String(plazos.alto), moderado: String(plazos.moderado), bajo: String(plazos.bajo) }
  };
}

function dias(cantidad: number): string {
  return `${cantidad} ${cantidad === 1 ? 'día' : 'días'}`;
}

// Las mismas reglas que PlazosDeRemediacion.personalizados() en el backend:
// días enteros y positivos, y un nivel más grave no puede tener un plazo más
// largo que uno menos grave. El backend vuelve a validar igual.
function validarPlazos(campos: CamposDePlazos): { plazos: PlazosDeRemediacion } | { error: string } {
  const plazos = {} as PlazosDeRemediacion;
  for (const { clave, nivel } of CAMPOS_DE_PLAZO) {
    const texto = campos[clave].trim();
    if (texto === '') return { error: `Indicá en cuántos días hay que remediar una vulnerabilidad de nivel ${nivel}.` };
    if (!/^\d+$/.test(texto) || Number(texto) <= 0) return { error: `El plazo de ${nivel} tiene que ser una cantidad entera de días, mayor que 0.` };
    if (Number(texto) > PLAZO_MAXIMO_EN_DIAS) return { error: `El plazo de ${nivel} puede ser como máximo de ${PLAZO_MAXIMO_EN_DIAS} días.` };
    plazos[clave] = Number(texto);
  }
  for (let i = 1; i < CAMPOS_DE_PLAZO.length; i++) {
    const masGrave = CAMPOS_DE_PLAZO[i - 1];
    const menosGrave = CAMPOS_DE_PLAZO[i];
    if (plazos[masGrave.clave] > plazos[menosGrave.clave]) {
      return {
        error:
          `El plazo de ${masGrave.nivel} (${dias(plazos[masGrave.clave])}) no puede ser más largo que el de ${menosGrave.nivel} ` +
          `(${dias(plazos[menosGrave.clave])}): un nivel más grave se remedia antes, o al mismo tiempo.`
      };
    }
  }
  return { plazos };
}

function validar(campos: Campos): { cortes: CortesDeClasificacion; plazos: PlazosDeRemediacion } | { error: string } {
  const cortes = validarCortes(campos.cortes);
  if ('error' in cortes) return cortes;
  const plazos = validarPlazos(campos.plazos);
  if ('error' in plazos) return plazos;
  return { cortes: cortes.cortes, plazos: plazos.plazos };
}

// Las mismas reglas que EscalaDeClasificacion.personalizada() en el backend,
// para avisar antes de guardar. El backend vuelve a validar igual.
function validarCortes(campos: CamposDeCortes): { cortes: CortesDeClasificacion } | { error: string } {
  const cortes = {} as CortesDeClasificacion;
  for (const { clave, etiqueta } of CAMPOS) {
    const texto = campos[clave].trim().replace(',', '.');
    const valor = Number(texto);
    const nombre = etiqueta.replace(' desde', '');
    if (texto === '' || !Number.isFinite(valor)) return { error: `Indicá desde qué valor empieza el nivel ${nombre}.` };
    if (!/^\d+(\.\d)?$/.test(texto)) return { error: `El corte de ${nombre} puede tener como máximo un decimal (como el CVSS).` };
    if (valor <= 0 || valor > 10) return { error: `El corte de ${nombre} tiene que estar entre 0.1 y 10.0.` };
    cortes[clave] = valor;
  }
  if (!(cortes.moderado < cortes.alto && cortes.alto < cortes.critico)) {
    return { error: 'Los cortes tienen que ir en orden: Moderado empieza antes que Alto, y Alto antes que Crítico, sin repetirse.' };
  }
  return { cortes };
}

function rangosDe({ moderado, alto, critico }: CortesDeClasificacion): RangoDeNivel[] {
  return [
    { nivel: 'Bajo', minimo: 0, menorQue: moderado },
    { nivel: 'Moderado', minimo: moderado, menorQue: alto },
    { nivel: 'Alto', minimo: alto, menorQue: critico },
    { nivel: 'Crítico', minimo: critico, menorQue: null }
  ];
}

function textoDeRango({ minimo, menorQue }: RangoDeNivel): string {
  if (minimo === 0) return `CVSS menor que ${menorQue!.toFixed(1)}`;
  if (menorQue === null) return `CVSS ${minimo.toFixed(1)} o más`;
  return `CVSS desde ${minimo.toFixed(1)} y menor que ${menorQue.toFixed(1)}`;
}

function mismosCortes(a: CortesDeClasificacion, b: CortesDeClasificacion): boolean {
  return a.moderado === b.moderado && a.alto === b.alto && a.critico === b.critico;
}

function mismosPlazos(a: PlazosDeRemediacion, b: PlazosDeRemediacion): boolean {
  return a.critico === b.critico && a.alto === b.alto && a.moderado === b.moderado && a.bajo === b.bajo;
}

// RF-28 / RF-69 (M-04, M-09), "Modo B": el analista elige dónde empieza cada
// nivel de riesgo de su catálogo. Los nombres no cambian (Bajo, Moderado,
// Alto, Crítico); por defecto rige la escala CVSS. Todo lo que muestra o
// filtra por nivel de riesgo usa esta escala.
//
// RF-71 / RF-100 (tanda f): en la misma sección, el plazo de remediación de
// cada nivel. Con ellos se calculan el plazo del ranking, las alertas de plazo
// vencido y por vencer, y los plazos de los informes. "Volver a la escala
// CVSS" vuelve también a los plazos recomendados.
export function EscalaDeClasificacionSeccion() {
  const { data, isLoading, isError, error } = useEscalaDeClasificacion();
  const guardar = useGuardarEscala();
  const volver = useVolverAEscalaCvss();
  const [campos, setCampos] = useState<Campos | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const seccion = useRef<HTMLElement>(null);
  const location = useLocation();

  // Los campos arrancan con la escala vigente, y vuelven a ella cada vez que
  // se guarda o se restablece.
  useEffect(() => {
    if (data) setCampos(aCampos(data.cortes, data.plazos));
  }, [data]);

  // Los rótulos "Escala: …" de las demás pantallas llevan a esta sección.
  useEffect(() => {
    if (data && location.hash === `#${ANCLA_ESCALA}`) seccion.current?.scrollIntoView?.({ block: 'start' });
  }, [data, location.hash]);

  const validacion = campos ? validar(campos) : null;
  const valida = validacion && 'cortes' in validacion ? validacion : null;
  const sinCambios = data && valida ? mismosCortes(valida.cortes, data.cortes) && mismosPlazos(valida.plazos, data.plazos) : false;

  const onGuardar = (evento: FormEvent) => {
    evento.preventDefault();
    if (!valida) return;
    setAviso(null);
    volver.reset();
    guardar.mutate(
      { ...valida.cortes, plazos: valida.plazos },
      {
        onSuccess: (escala) =>
          setAviso(
            escala.personalizada || escala.plazosPropios
              ? 'Guardaste tu escala y tus plazos.'
              : 'Esos son los cortes de CVSS y los plazos recomendados: volviste a lo de por defecto.'
          )
      }
    );
  };

  const onVolverACvss = () => {
    setAviso(null);
    guardar.reset();
    volver.mutate(undefined, { onSuccess: () => setAviso('Volviste a la escala CVSS y a los plazos recomendados (por defecto).') });
  };

  const actualizar = (cambio: Partial<Campos>) => {
    setAviso(null);
    if (campos) setCampos({ ...campos, ...cambio });
  };

  return (
    <section
      id={ANCLA_ESCALA}
      ref={seccion}
      aria-labelledby="titulo-escala"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800"
    >
      <div>
        <h2 id="titulo-escala" className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Escala de niveles de riesgo
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Con esta escala se clasifica tu catálogo en Bajo, Moderado, Alto y Crítico según el CVSS: la usan el filtro por nivel, la ficha,
          los gráficos, el ranking, los plazos, los informes y las exportaciones. Por defecto rige la escala oficial de CVSS.
        </p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Cada nivel tiene además un plazo de remediación, contado desde que importaste la vulnerabilidad: con esos plazos se arma el
          ranking, se avisa cuando una vulnerabilidad está por vencer o venció, y se escriben los informes.
        </p>
      </div>

      {isLoading && <Spinner etiqueta="Cargando tu escala…" />}
      {isError && <MensajeError mensaje={mensajeDeError(error)} />}

      {data && campos && (
        <form onSubmit={onGuardar} className="space-y-4" noValidate>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200" data-testid="escala-vigente">
            Vigente: {data.descripcion}
          </p>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200" data-testid="plazos-vigentes">
            {data.descripcionPlazos}
          </p>

          <div className="grid grid-cols-3 gap-3">
            {CAMPOS.map(({ clave, etiqueta }) => (
              <label key={clave} className="block text-sm text-slate-700 dark:text-slate-300">
                <span className="mb-1 block font-medium">{etiqueta}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min="0.1"
                  max="10"
                  value={campos.cortes[clave]}
                  onChange={(evento) => actualizar({ cortes: { ...campos.cortes, [clave]: evento.target.value } })}
                  className="campo-formulario w-full"
                />
              </label>
            ))}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-300">Plazo de remediación (en días)</legend>
            <div className="grid grid-cols-4 gap-3">
              {CAMPOS_DE_PLAZO.map(({ clave, nivel }) => (
                <label key={clave} className="block text-sm text-slate-700 dark:text-slate-300">
                  <span className="mb-1 block font-medium">{nivel}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    step="1"
                    min="1"
                    max={PLAZO_MAXIMO_EN_DIAS}
                    value={campos.plazos[clave]}
                    onChange={(evento) => actualizar({ plazos: { ...campos.plazos, [clave]: evento.target.value } })}
                    className="campo-formulario w-full"
                    aria-label={`Plazo de ${nivel} en días`}
                  />
                </label>
              ))}
            </div>
          </fieldset>

          {validacion && 'error' in validacion ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {validacion.error}
            </p>
          ) : (
            valida && (
              <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300" aria-label="Cómo queda la escala">
                {rangosDe(valida.cortes).map((rango) => (
                  <li key={rango.nivel} className="flex items-center gap-2">
                    <BadgeNivelRiesgo nivel={rango.nivel} />
                    <span>
                      {textoDeRango(rango)} · plazo de {dias(valida.plazos[CLAVE_DE_PLAZO[rango.nivel]])}
                    </span>
                  </li>
                ))}
              </ul>
            )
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
          {volver.isError && <MensajeError mensaje={mensajeDeError(volver.error)} />}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!valida || sinCambios || guardar.isPending}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300"
            >
              {guardar.isPending ? 'Guardando…' : 'Guardar escala y plazos'}
            </button>
            <button
              type="button"
              onClick={onVolverACvss}
              disabled={(!data.personalizada && !data.plazosPropios) || volver.isPending}
              className="rounded-md bg-white px-4 py-2 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600 dark:hover:bg-slate-700"
            >
              Volver a la escala CVSS ({data.cortesCvss.moderado.toFixed(1)} / {data.cortesCvss.alto.toFixed(1)} /{' '}
              {data.cortesCvss.critico.toFixed(1)}; plazos {data.plazosRecomendados.critico} / {data.plazosRecomendados.alto} /{' '}
              {data.plazosRecomendados.moderado} / {data.plazosRecomendados.bajo} días)
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
