import { useState } from 'react';
import type { SugerenciaDeSerie as Sugerencia } from '../../api/analisisDatosService';
import { useMoverCarga } from '../../hooks/useAnalisisDatos';
import { MensajeError } from '../../components/ui/MensajeError';
import { mensajeDeError } from '../../utils/mensajeDeError';
import { CLASE_AVISO_DE_EXITO, CLASE_AVISO_INFORMATIVO, CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO } from './estilos';

interface Props {
  datasetId: string;
  nombreArchivo: string;
  sugerencia: Sugerencia;
}

// RF-22: después de una carga, la serie existente que más se le parece. La
// carga ya quedó guardada en una serie propia; solo pasa a la sugerida si el
// analista lo confirma. Si la descarta, queda aparte (y se puede mover
// después desde "Mis datasets").
export function SugerenciaDeSerie({ datasetId, nombreArchivo, sugerencia }: Props) {
  const mover = useMoverCarga();
  const [descartada, setDescartada] = useState(false);

  if (descartada) return null;
  if (mover.isSuccess) {
    return (
      <p className={CLASE_AVISO_DE_EXITO} role="status">
        «{nombreArchivo}» quedó en la serie «{mover.data.serieNueva.nombre}», como una carga más.
      </p>
    );
  }

  return (
    <div className={`space-y-2 ${CLASE_AVISO_INFORMATIVO}`} role="region" aria-label="Sugerencia de serie">
      <p>
        Esta carga se parece a la serie <strong>«{sugerencia.nombre}»</strong> ({sugerencia.motivo}). ¿Es una nueva carga del mismo dataset?
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={CLASE_BOTON_PRIMARIO}
          disabled={mover.isPending}
          onClick={() => mover.mutate({ datasetId, destino: { serieId: sugerencia.serieId } })}
        >
          {mover.isPending ? 'Agregando…' : `Sí, agregarla a «${sugerencia.nombre}»`}
        </button>
        <button type="button" className={CLASE_BOTON_SECUNDARIO} disabled={mover.isPending} onClick={() => setDescartada(true)}>
          No, dejarla aparte
        </button>
      </div>
      {mover.isError && <MensajeError mensaje={mensajeDeError(mover.error)} />}
    </div>
  );
}
