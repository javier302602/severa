# M-16 (Predicción y Modelado)

Desbloqueado con el material académico `docs/material/Material_academico_M16_SIADE.pdf` (RF-127): es la única fuente de métodos permitidos.

- Dominio: `src/domain/services/prediction/` — MCO matricial b = (X'X)⁻¹X'Y (`MinimosCuadrados.ts`), los seis modelos del material (`ModelosDeRegresion.ts`), aptitud y selección de variables (`AptitudParaPrediccion.ts`), distribuciones t y F para los p-valores (`DistribucionesTyF.ts`).
- Casos de uso: `src/application/usecases/module_prediccion_modelado/CasosDeUsoDePrediccion.ts`.
- HTTP: `PrediccionController.ts`, rutas `/analisis-datos/:sesionId/prediccion…`.

No se agrega ningún método que no esté en el material (ni logística, ni árboles, ni KNN, ni ARIMA, ni librerías de machine learning).
