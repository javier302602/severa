import express from 'express';
import { container } from '../../../../../../config/container';
import { responderErrorDeAnalisisDeDatos } from '../../../shared/responderErrorDeAnalisisDeDatos';
import { esTipoDeModelo, ModeloAjustado, ResultadoDeModelo } from '../../../../../../../domain/services/prediction/ModelosDeRegresion';
import { datosDeGraficosDePrediccion } from '../../../../../../../domain/services/prediction/GraficosDePrediccion';
import { dibujarDispersion } from '../../../../../out/graphics/SvgDibujoDeGraficos';

// M-16 (Predicción y Modelado), RF-124 a RF-129, sobre una sesión de Análisis
// de Datos ya abierta; analistaId siempre del token. Solo los métodos del
// material académico.
export const prediccionRouter = express.Router();

// Los dos gráficos del modelo, como SVG (el mismo dibujo que el informe).
export function graficosDeModelo(modelo: ModeloAjustado, x: number[][], y: number[]): { dispersion: string | null; residuos: string } {
  const datos = datosDeGraficosDePrediccion(modelo, x, y);
  return {
    dispersion: datos.dispersion
      ? dibujarDispersion(
          datos.dispersion.puntos,
          null,
          { titulo: `${modelo.nombre}: ${modelo.ecuacionEstimada}`, etiquetaEjeX: modelo.predictoras[0], etiquetaEjeY: modelo.objetivo },
          { curva: datos.dispersion.curva }
        )
      : null,
    residuos: dibujarDispersion(
      datos.residuos,
      null,
      { titulo: 'Residuos estandarizados frente a valores ajustados', etiquetaEjeX: 'Valor ajustado', etiquetaEjeY: 'Residuo estandarizado' },
      { lineaEnY: 0 }
    )
  };
}

function leerSeleccion(cuerpo: unknown): { objetivo: string; predictoras: string[] } | string {
  if (typeof cuerpo !== 'object' || cuerpo === null) return 'Debe indicar "objetivo" y "predictoras"';
  const { objetivo, predictoras } = cuerpo as { objetivo?: unknown; predictoras?: unknown };
  if (typeof objetivo !== 'string' || objetivo.trim() === '') return 'Debe indicar "objetivo"';
  if (!Array.isArray(predictoras) || predictoras.length === 0 || predictoras.some((p) => typeof p !== 'string')) {
    return 'Debe indicar "predictoras": una lista con al menos una columna';
  }
  return { objetivo, predictoras: predictoras as string[] };
}

// RF-124/RF-125/RF-126. ?objetivo= para cambiar la sugerida.
prediccionRouter.get('/analisis-datos/:sesionId/prediccion', async (req, res) => {
  const { objetivo } = req.query;
  if (objetivo !== undefined && typeof objetivo !== 'string') {
    res.status(400).json({ error: 'El parámetro "objetivo" debe ser el nombre de una columna' });
    return;
  }
  try {
    res.json(await container.evaluarAptitudParaPrediccionUseCase.ejecutar(req.analistaAutenticado!.id, req.params.sesionId, objetivo || undefined));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// RF-127/RF-128: ajusta los modelos que corresponden y sugiere uno.
prediccionRouter.post('/analisis-datos/:sesionId/prediccion/modelos', async (req, res) => {
  const seleccion = leerSeleccion(req.body);
  if (typeof seleccion === 'string') {
    res.status(400).json({ error: seleccion });
    return;
  }
  try {
    const { x, y, ...resultado } = await container.ajustarModelosDePrediccionUseCase.ejecutar(req.analistaAutenticado!.id, req.params.sesionId, seleccion);
    res.json({
      ...resultado,
      modelos: resultado.modelos.map((modelo: ResultadoDeModelo) => (modelo.aplicable ? { ...modelo, graficos: graficosDeModelo(modelo, x, y) } : modelo))
    });
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// RF-127: la elección final del analista; queda para el informe (RF-129).
prediccionRouter.put('/analisis-datos/:sesionId/prediccion/modelo', async (req, res) => {
  const seleccion = leerSeleccion(req.body);
  if (typeof seleccion === 'string') {
    res.status(400).json({ error: seleccion });
    return;
  }
  const { modelo } = req.body as { modelo?: unknown };
  if (!esTipoDeModelo(modelo)) {
    res.status(400).json({ error: 'Debe indicar "modelo": lineal, multiple, logaritmico, exponencial, potencial o parabolico' });
    return;
  }
  try {
    res.json(await container.elegirModeloDePrediccionUseCase.ejecutar(req.analistaAutenticado!.id, req.params.sesionId, { ...seleccion, modelo }));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// Sección 7: { "valores": [2.2] } en el orden de las predictoras del modelo.
prediccionRouter.post('/analisis-datos/:sesionId/prediccion/predecir', async (req, res) => {
  const { valores } = (req.body ?? {}) as { valores?: unknown };
  if (!Array.isArray(valores) || valores.some((valor) => typeof valor !== 'number' || !Number.isFinite(valor))) {
    res.status(400).json({ error: 'Debe indicar "valores": un número por predictora' });
    return;
  }
  try {
    res.json(await container.predecirConModeloUseCase.ejecutar(req.analistaAutenticado!.id, req.params.sesionId, valores as number[]));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});
