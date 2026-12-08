import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useVulnerabilidad } from '../../hooks/useVulnerabilidad';
import type { VulnerabilidadDetalle } from '../../api/vulnerabilidadService';
import { Spinner } from '../../components/ui/Spinner';
import { MensajeError } from '../../components/ui/MensajeError';
import { BadgeNivelRiesgo } from '../../components/ui/BadgeNivelRiesgo';
import { RotuloEscala } from '../../components/ui/RotuloEscala';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { RUTAS } from '../../routes/paths';

// Los campos de la ficha (RF-25), alineados: `clave` es lo que se compara.
const CAMPOS: Array<{ etiqueta: string; clave: (ficha: VulnerabilidadDetalle) => string; mostrar: (ficha: VulnerabilidadDetalle) => ReactNode }> = [
  { etiqueta: 'Software', clave: (f) => f.software, mostrar: (f) => f.software },
  { etiqueta: 'CVSS Score', clave: (f) => f.cvssScore.toFixed(1), mostrar: (f) => f.cvssScore.toFixed(1) },
  { etiqueta: 'Nivel de riesgo', clave: (f) => f.nivelDeRiesgo, mostrar: (f) => <BadgeNivelRiesgo nivel={f.nivelDeRiesgo} /> },
  { etiqueta: 'Tipo de acceso', clave: (f) => f.tipoAcceso, mostrar: (f) => f.tipoAcceso }
];

// RF-32 (M-04): dos fichas del catálogo lado a lado, con los campos alineados;
// los que difieren se marcan.
export function CompararFichasPage() {
  const [parametros] = useSearchParams();
  const cveA = parametros.get('a') ?? '';
  const cveB = parametros.get('b') ?? '';
  const fichaA = useVulnerabilidad(cveA);
  const fichaB = useVulnerabilidad(cveB);
  const a = fichaA.data;
  const b = fichaB.data;

  return (
    <div className="max-w-3xl space-y-4">
      <Link to={RUTAS.catalogo} className="text-sm text-slate-600 underline dark:text-slate-400">
        ← Volver al catálogo
      </Link>
      <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Comparar dos fichas</h1>

      {(!cveA || !cveB) && <MensajeError mensaje="Elegí dos vulnerabilidades en el catálogo para compararlas." />}
      {(fichaA.isLoading || fichaB.isLoading) && <Spinner etiqueta="Cargando las fichas…" />}
      {fichaA.isError && <MensajeError mensaje={`${cveA}: ${mensajeDeError(fichaA.error)}`} />}
      {fichaB.isError && <MensajeError mensaje={`${cveB}: ${mensajeDeError(fichaB.error)}`} />}

      {a && b && (
        <>
          <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <thead className="bg-slate-50 text-left text-slate-600 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2">Campo</th>
                <th className="px-4 py-2">
                  <Link to={RUTAS.vulnerabilidadDetalle(a.cve)} className="underline">
                    {a.cve}
                  </Link>
                </th>
                <th className="px-4 py-2">
                  <Link to={RUTAS.vulnerabilidadDetalle(b.cve)} className="underline">
                    {b.cve}
                  </Link>
                </th>
                <th className="px-4 py-2">
                  <span className="sr-only">¿Difiere?</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {CAMPOS.map((campo) => {
                const difiere = campo.clave(a) !== campo.clave(b);
                return (
                  <tr
                    key={campo.etiqueta}
                    data-difiere={difiere ? 'true' : undefined}
                    className={`border-t border-slate-100 dark:border-slate-800 ${difiere ? 'bg-amber-50 dark:bg-amber-950/30' : ''}`}
                  >
                    <th scope="row" className="px-4 py-2 text-left font-medium text-slate-600 dark:text-slate-400">
                      {campo.etiqueta}
                    </th>
                    <td className="px-4 py-2 text-slate-900 dark:text-slate-100">{campo.mostrar(a)}</td>
                    <td className="px-4 py-2 text-slate-900 dark:text-slate-100">{campo.mostrar(b)}</td>
                    <td className="px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-300">{difiere ? 'Difiere' : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <RotuloEscala descripcion={a.escala} />
        </>
      )}
    </div>
  );
}
