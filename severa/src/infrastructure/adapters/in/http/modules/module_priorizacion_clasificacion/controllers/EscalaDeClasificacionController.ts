import express from 'express';
import { container } from '../../../../../../config/container';
import { EscalaVigente } from '../../../../../../../application/ports/in/module_priorizacion_clasificacion/EscalaDeClasificacionUseCases';
import { EscalaDeClasificacion } from '../../../../../../../domain/shared/value-objects/EscalaDeClasificacion';
import { EscalaDeClasificacionInvalidaError } from '../../../../../../../domain/errors/EscalaDeClasificacionInvalidaError';
import { PlazosDeRemediacionInvalidosError } from '../../../../../../../domain/errors/PlazosDeRemediacionInvalidosError';
import { DiasPorNivel, PlazosDeRemediacion } from '../../../../../../../domain/shared/value-objects/PlazosDeRemediacion';

// RF-28 / RF-69 (M-04, M-09), "Modo B": la escala de clasificación del
// analista del token. Nunca se lee ni se cambia la de otro: no hay ningún id
// de analista en la ruta ni en el cuerpo.
//   GET    /escala-clasificacion   la vigente (la personalizada o la de CVSS)
//   PUT    /escala-clasificacion   { moderado, alto, critico, plazos? } — dónde empieza
//                                  cada nivel y, opcional, en cuántos días se remedia
//                                  cada uno: plazos = { critico, alto, moderado, bajo }
//   DELETE /escala-clasificacion   vuelve a la escala CVSS y a los plazos recomendados
export const escalaDeClasificacionRouter = express.Router();

// RF-71 / RF-100: los plazos viajan con claves sin tilde, como los cortes y
// como los parámetros plazoCritico/plazoAlto/... del ranking.
export interface PlazosEnJson {
  critico: number;
  alto: number;
  moderado: number;
  bajo: number;
}

export function plazosAJson({ dias }: PlazosDeRemediacion): PlazosEnJson {
  return { critico: dias.Crítico, alto: dias.Alto, moderado: dias.Moderado, bajo: dias.Bajo };
}

// Lo que necesita la pantalla: los cortes, los cuatro rangos, el texto con
// que se nombra la escala, los plazos y lo de por defecto (para "Volver a la
// escala CVSS").
export function aRespuestaDeEscala({ escala, personalizada, plazos, plazosPropios }: EscalaVigente) {
  return {
    personalizada,
    cortes: { ...escala.cortes },
    rangos: escala.rangos,
    descripcion: escala.describir(),
    cortesCvss: { ...EscalaDeClasificacion.CVSS.cortes },
    plazosPropios,
    plazos: plazosAJson(plazos),
    descripcionPlazos: plazos.describir(),
    plazosRecomendados: plazosAJson(PlazosDeRemediacion.RECOMENDADOS)
  };
}

// undefined si no vinieron plazos; null si vinieron pero no son un objeto con
// los cuatro números (el dominio valida el resto: enteros, positivos, orden).
function plazosDelCuerpo(crudo: unknown): DiasPorNivel | undefined | null {
  if (crudo === undefined) return undefined;
  if (typeof crudo !== 'object' || crudo === null) return null;
  const { critico, alto, moderado, bajo } = crudo as Record<string, unknown>;
  if ([critico, alto, moderado, bajo].some((valor) => typeof valor !== 'number')) return null;
  return { Crítico: critico as number, Alto: alto as number, Moderado: moderado as number, Bajo: bajo as number };
}

escalaDeClasificacionRouter.get('/escala-clasificacion', async (req, res) => {
  res.json(aRespuestaDeEscala(await container.obtenerEscalaDeClasificacionUseCase.ejecutar(req.analistaAutenticado!.id)));
});

escalaDeClasificacionRouter.put('/escala-clasificacion', async (req, res) => {
  const { moderado, alto, critico, plazos: plazosCrudos } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof moderado !== 'number' || typeof alto !== 'number' || typeof critico !== 'number') {
    res.status(400).json({ error: 'Indicá con números desde qué valor empieza cada nivel: "moderado", "alto" y "critico".' });
    return;
  }
  const plazos = plazosDelCuerpo(plazosCrudos);
  if (plazos === null) {
    res.status(400).json({ error: 'Indicá con números los días de plazo de cada nivel: "critico", "alto", "moderado" y "bajo".' });
    return;
  }

  try {
    const resultado = await container.guardarEscalaDeClasificacionUseCase.ejecutar(req.analistaAutenticado!.id, { moderado, alto, critico }, plazos);
    res.json(aRespuestaDeEscala(resultado));
  } catch (error) {
    if (error instanceof EscalaDeClasificacionInvalidaError || error instanceof PlazosDeRemediacionInvalidosError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
});

escalaDeClasificacionRouter.delete('/escala-clasificacion', async (req, res) => {
  res.json(aRespuestaDeEscala(await container.restablecerEscalaDeClasificacionUseCase.ejecutar(req.analistaAutenticado!.id)));
});
