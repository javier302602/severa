import express from 'express';
import { container } from '../../../../../../config/container';
import { responderErrorDeAnalisisDeDatos } from '../../../shared/responderErrorDeAnalisisDeDatos';

// RF-136 (M-12): versiones de un dataset. "El analista puede consultar y
// recuperar versiones anteriores":
//   consultar  = GET /analisis-datos/datasets y GET .../:datasetId/versiones
//   recuperar  = POST .../:datasetId/abrir, que vuelve a dejar esa versión
//                lista para analizar (o para limpiarla de otra manera)
// Recuperar no copia ni pisa nada: una versión guardada es inmutable
// (RF-137), abrirla es solo volver a cargarla en una sesión de análisis.
export const analisisDatasetVersionesRouter = express.Router();

// Los datasets del analista, uno por archivo cargado, con cuántas versiones
// procesadas tiene cada uno. Ruta de dos segmentos: no choca con las de
// /analisis-datos/:id/algo, que siempre tienen tres.
analisisDatasetVersionesRouter.get('/analisis-datos/datasets', async (req, res) => {
  try {
    res.json(await container.listarDatasetsGenericosUseCase.ejecutar(req.analistaAutenticado!.id));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// Todas las versiones de la familia a la que pertenece :datasetId (sirve el
// id del original o el de cualquier versión), con las operaciones que dieron
// origen a cada una.
analisisDatasetVersionesRouter.get('/analisis-datos/:datasetId/versiones', async (req, res) => {
  try {
    res.json(await container.listarVersionesDeDatasetUseCase.ejecutar(req.analistaAutenticado!.id, req.params.datasetId));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// POST: crea una sesión de análisis nueva (un recurso efímero, con su TTL).
analisisDatasetVersionesRouter.post('/analisis-datos/:datasetId/abrir', async (req, res) => {
  try {
    res.status(201).json(await container.abrirDatasetGenericoUseCase.ejecutar(req.analistaAutenticado!.id, req.params.datasetId));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// RF-22 (M-03): las cargas sucesivas de cada dataset, agrupadas en series y
// con sus diferencias. "Restaurar" una carga anterior es abrirla con la ruta
// de arriba: no se copia ni se borra nada. Dos segmentos, como /datasets.
analisisDatasetVersionesRouter.get('/analisis-datos/series', async (req, res) => {
  try {
    res.json(await container.listarSeriesDeDatasetsUseCase.ejecutar(req.analistaAutenticado!.id));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// Mover una carga (un original) a otra serie: { serieId } o { nuevaSerie }.
// Confirmar la sugerencia que se hace al cargar es esta misma ruta.
analisisDatasetVersionesRouter.put('/analisis-datos/:datasetId/serie', async (req, res) => {
  const { serieId, nuevaSerie } = (req.body ?? {}) as { serieId?: unknown; nuevaSerie?: unknown };
  const destino =
    typeof serieId === 'string' && serieId.length > 0 && nuevaSerie === undefined
      ? { serieId }
      : typeof nuevaSerie === 'string' && serieId === undefined
        ? { nuevaSerie }
        : null;
  if (!destino) {
    res.status(400).json({ error: 'Indicá la serie de destino (serieId) o el nombre de una serie nueva (nuevaSerie), uno de los dos.' });
    return;
  }
  try {
    res.json(await container.moverCargaDeSerieUseCase.ejecutar(req.analistaAutenticado!.id, req.params.datasetId, destino));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});

// Borrar una carga con todo su árbol de limpieza. `confirmacion` debe ser el
// nombre exacto del archivo; si no coincide no se borra nada (400).
analisisDatasetVersionesRouter.delete('/analisis-datos/:datasetId', async (req, res) => {
  const { confirmacion } = (req.body ?? {}) as { confirmacion?: unknown };
  if (typeof confirmacion !== 'string') {
    res.status(400).json({ error: 'Para borrar la carga escribí el nombre del archivo (confirmacion).' });
    return;
  }
  try {
    res.json(await container.eliminarCargaDeDatasetUseCase.ejecutar(req.analistaAutenticado!.id, req.params.datasetId, confirmacion));
  } catch (error) {
    responderErrorDeAnalisisDeDatos(res, error);
  }
});
