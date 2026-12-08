import express from 'express';
import { container } from '../../../../../../config/container';
import { TransicionDeEstadoInvalidaError } from '../../../../../../../domain/errors/TransicionDeEstadoInvalidaError';
import { evaluarRelacionPlazoReal } from '../../../../../../../domain/services/classification/MotorDePriorizacion';
import { DiasPorNivel } from '../../../../../../../domain/shared/value-objects/PlazosDeRemediacion';
import { PlazosDeRemediacionInvalidosError } from '../../../../../../../domain/errors/PlazosDeRemediacionInvalidosError';
import { NivelDeRiesgo } from '../../../../../../../domain/shared/value-objects/NivelDeRiesgo';
import { plazosAJson } from './EscalaDeClasificacionController';

// Rutas con prefijos distintos (/priorizacion y /vulnerabilidades), montadas
// sin prefijo adicional en server.ts.
export const priorizacionRouter = express.Router();

const QUERY_PARAM_POR_NIVEL: Record<NivelDeRiesgo, string> = {
  Crítico: 'plazoCritico',
  Alto: 'plazoAlto',
  Moderado: 'plazoModerado',
  Bajo: 'plazoBajo'
};

// RF-71: los 4 query params opcionales de plazo son SOLO de consulta ("¿cómo
// se vería con estos plazos?"): cambian el plazo que se muestra, pero no
// emiten ni registran alertas (eso lo deciden los plazos guardados del
// analista, ver GenerarRankingUrgencia). Los niveles que no vengan se
// completan con los guardados; el conjunto se valida con las reglas de
// PlazosDeRemediacion (enteros, positivos, un nivel más grave no más largo).
function parsearPlazosDeConsulta(query: express.Request['query']): { plazos?: Partial<DiasPorNivel>; error?: string } {
  const plazos: Partial<DiasPorNivel> = {};
  for (const [nivel, parametro] of Object.entries(QUERY_PARAM_POR_NIVEL) as Array<[NivelDeRiesgo, string]>) {
    const crudo = query[parametro];
    if (crudo === undefined) continue;
    const numero = Number(crudo);
    if (typeof crudo !== 'string' || crudo.trim() === '' || !Number.isFinite(numero)) {
      return { error: `"${parametro}" debe ser una cantidad de días` };
    }
    plazos[nivel] = numero;
  }
  return Object.keys(plazos).length > 0 ? { plazos } : {};
}

// RF-73: pesos configurables, cada uno independiente del otro — si viene uno
// solo, el otro se queda en su default (no se exige mandar ambos).
function parsearPeso(valor: unknown, nombreParametro: string): { peso?: number; error?: string } {
  if (valor === undefined) {
    return {};
  }
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0) {
    return { error: `"${nombreParametro}" debe ser un número mayor o igual a 0` };
  }
  return { peso: numero };
}

priorizacionRouter.get('/priorizacion/ranking', async (req, res) => {
  // nivel ("carga por etapas", 2026-07-19): opcional — el frontend pide un
  // nivel de riesgo por vez en vez de todo el catálogo de una sola llamada.
  // RF-28 / RF-69: se acepta como `nivel` y, como antes, como `severidad`
  // (también con los nombres viejos: Crítica, Alta, Media, Baja). Sin el
  // parámetro, el ranking es completo.
  const nivelCrudo = req.query.nivel ?? req.query.severidad;
  const nivel = typeof nivelCrudo === 'string' ? nivelCrudo : undefined;

  const { plazos: plazosDeConsulta, error: errorPlazos } = parsearPlazosDeConsulta(req.query);
  if (errorPlazos) {
    res.status(400).json({ error: errorPlazos });
    return;
  }
  const { peso: pesoCriterio, error: errorPesoCriterio } = parsearPeso(req.query.pesoCriterio, 'pesoCriterio');
  if (errorPesoCriterio) {
    res.status(400).json({ error: errorPesoCriterio });
    return;
  }
  const { peso: pesoUrgencia, error: errorPesoUrgencia } = parsearPeso(req.query.pesoUrgencia, 'pesoUrgencia');
  if (errorPesoUrgencia) {
    res.status(400).json({ error: errorPesoUrgencia });
    return;
  }

  // RF-76: se pasa el analista autenticado para que, si esta llamada dispara
  // una alerta de plazo excedido, quede asociada a su centro de
  // notificaciones y no solo a consola.
  let ranking;
  try {
    ranking = await container.generarRankingUrgenciaUseCase.ejecutar(req.analistaAutenticado!.id, undefined, nivel, {
      plazosDeConsulta,
      pesoCriterio,
      pesoUrgencia
    });
  } catch (error) {
    if (error instanceof PlazosDeRemediacionInvalidosError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const { escala, entradas, plazos } = ranking;
  // RF-28 / RF-69 y RF-71: el nivel de cada entrada sale de la escala vigente
  // del analista, y su plazo de los plazos guardados (o de los de consulta,
  // si vinieron). La respuesta dice cuáles fueron.
  res.json({
    escala: escala.escala.describir(),
    plazos: {
      ...plazosAJson(plazos),
      descripcion: plazos.describir(),
      // true: son los de la petición, solo de consulta (no emiten alertas).
      deConsulta: ranking.plazosDeConsulta
    },
    entradas: entradas.map((entrada) => ({
      posicion: entrada.posicion,
      cve: entrada.vulnerabilidad.cve.valor,
      cvssScore: entrada.vulnerabilidad.cvssScore.valor,
      nivelDeRiesgo: entrada.nivelDeRiesgo,
      // RF-71: el plazo para su nivel.
      plazoRecomendado: plazos.diasPara(entrada.nivelDeRiesgo),
      diasParaParche: entrada.vulnerabilidad.diasParaParche ?? null,
      estado: entrada.vulnerabilidad.estadoRemediacion.valor,
      // RF-72: relación entre el plazo y el tiempo real de atención — "no
      // aplicable" cuando la vulnerabilidad no registra diasParaParche, en vez
      // de forzar un cálculo con un valor inventado.
      relacionPlazoReal: evaluarRelacionPlazoReal(entrada.vulnerabilidad, escala.escala, plazos)
    }))
  });
});

priorizacionRouter.patch('/vulnerabilidades/:cve/estado', async (req, res) => {
  const { estado } = req.body;

  if (estado !== 'EnProceso' && estado !== 'Remediada') {
    res.status(400).json({ error: `Estado no soportado: "${estado}". Valores permitidos: EnProceso, Remediada.` });
    return;
  }

  try {
    const analistaId = req.analistaAutenticado!.id;
    const vulnerabilidad = estado === 'EnProceso'
      ? await container.marcarEnProcesoDeRemediacionUseCase.ejecutar(req.params.cve, analistaId)
      : await container.marcarComoRemediadaUseCase.ejecutar(req.params.cve, analistaId);

    if (!vulnerabilidad) {
      res.status(404).json({ error: 'Vulnerabilidad no encontrada' });
      return;
    }

    res.json({
      cve: vulnerabilidad.cve.valor,
      estado: vulnerabilidad.estadoRemediacion.valor,
      fechaRemediacion: vulnerabilidad.fechaRemediacion ?? null
    });
  } catch (error) {
    if (error instanceof TransicionDeEstadoInvalidaError) {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
});
