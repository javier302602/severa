# Trazabilidad de los RF del SDS v5.0

Fuente: `docs/01-requirements-ing/SDS_SEVERA_v5.0.docx` (139 RF). Estado al 2026-12-08, rama `claude/cierre-sds-v5`.

Criterio: un RF Must o Should **cumple** solo si se puede usar desde la interfaz (o es interno por naturaleza: cifrado, HTTPS, respaldos). **Parcial**: el backend lo resuelve pero falta la pantalla o parte del comportamiento. **Bloqueado**: M-16 y RF-20/31/102, por decisión de alcance.

Backend nombra el caso de uso o servicio principal; test es el archivo de prueba de ese componente (unitario o de integración).

| RF | Nombre | Prioridad | Backend | Frontend | Test | Estado | Nota |
|---|---|---|---|---|---|---|---|
| RF-01 | Registro de Usuario Analista | Must | `RegistrarAnalista` | Registro | `RegistrarAnalista.test.ts` | cumple |  |
| RF-02 | Inicio de Sesión | Must | `IniciarSesion` | Login | `IniciarSesion.test.ts` | cumple |  |
| RF-03 | Recuperación de Contraseña | Must | `RecuperarContrasena` | Login (¿Olvidaste tu contraseña?) / Recuperar y Restablecer contraseña | `RecuperarContrasena.test.ts` | cumple |  |
| RF-04 | Asignación de Rol | Must | `AsignarRol` | Usuarios (solo administradores) | `AsignarRol.test.ts` | cumple | Lista con búsqueda y fecha de alta (migración 023); nadie se quita su propio rol; nunca sin administrador. |
| RF-05 | Cierre de Sesión | Should | `AutenticacionMiddleware` | Header (Cerrar sesión) | `AutenticacionMiddleware.test.ts` | cumple |  |
| RF-06 | Bloqueo por Intentos Fallidos | Must | `IniciarSesion` | Login | `IniciarSesion.test.ts` | cumple |  |
| RF-07 | Verificación de Correo Institucional | Should | `RegistrarAnalista` | Registro | `RegistrarAnalista.test.ts` | cumple |  |
| RF-08 | Registro de Auditoría de Acceso | Should | `IniciarSesionConAuditoria` | Auditoría | `IniciarSesionConAuditoria.test.ts` | cumple |  |
| RF-09 | Visualización de Perfil | Must | `VerPerfil` | Perfil | `VerPerfil.test.ts` | cumple |  |
| RF-10 | Edición de Datos Personales | Should | `EditarPerfil` | Perfil | `EditarPerfil.test.ts` | cumple |  |
| RF-11 | Historial de Análisis Realizados | Must | `ObtenerHistorialAnalisis` | Historial | `HistorialAnalisis.test.ts` | cumple |  |
| RF-12 | Guardado de Plantillas de Análisis | Could | `GuardarPlantillaDeAnalisis` | Análisis de Datos › Plantillas | `PlantillasDeAnalisis.test.ts` | cumple |  |
| RF-13 | Preferencias de Visualización | Could | — | Header (tema) | — | cumple | Preferencia de tema guardada en el navegador. |
| RF-14 | Exportación del Historial Personal | Could | `ExportarHistorialAnalisis` | Historial | `HistorialAnalisis.test.ts` | cumple |  |
| RF-15 | Eliminación de Cuenta | Should | `EliminarCuenta` | Perfil › Eliminar mi cuenta | `EliminarCuenta.test.ts` | cumple | El único administrador no puede darse de baja. |
| RF-16 | Notificación de Cambios de Perfil | Should | `EditarPerfilConAuditoriaYNotificacion` | Notificaciones | `EditarPerfilConAuditoriaYNotificacion.test.ts` | cumple |  |
| RF-17 | Importación de Datasets | Must | `ImportarDataset` | Importar dataset | `ImportarDataset.test.ts` | cumple |  |
| RF-18 | Validación de Estructura del Archivo | Must | `LectorExcelDataset` | Importar dataset | `LectorExcelDataset.test.ts` | cumple |  |
| RF-19 | Detección de Datos Faltantes | Must | `ImportarDataset` | Importar dataset | `ImportarDataset.test.ts` | cumple |  |
| RF-20 | Sincronización mediante Conector de Fuente Externa (opcional) | Could | `SincronizarConApiNvd` | Importar dataset (link NVD) | `SincronizarConApiNvd.test.ts` | bloqueado |  |
| RF-21 | Registro de Fecha y Fuente de Carga | Should | `ImportacionesDelCatalogo` | Importar dataset / Mis datasets | `ImportacionesDelCatalogo.test.ts` | cumple |  |
| RF-22 | Versionado de Datasets Cargados | Could | `SeriesDeDatasets` | Mis datasets / Importar dataset | `SeriesDeDatasets.test.ts` | cumple |  |
| RF-23 | Eliminación de Registros Duplicados | Must | `AnalizarCalidadDatasetGenerico` | Análisis de Datos › Calidad (duplicados por columnas clave, marcados) | `CalidadSeccion.test.tsx` | cumple | Catálogo: el CVE es único. Genérico: se marcan, nunca se borran. |
| RF-24 | Exportación del Dataset Validado | Should | `ExportarDatasetValidado` | Catálogo / Mis datasets | `ExportarDatasetValidado.test.ts` | cumple |  |
| RF-25 | Visualización de Ficha de Registro | Must | `ConsultarVulnerabilidadPorCVE` | Detalle de vulnerabilidad | `ConsultarVulnerabilidadPorCVE.test.ts` | cumple |  |
| RF-26 | Búsqueda por Identificador Único | Must | `ConsultarVulnerabilidadPorCVE` | Catálogo / Búsqueda | `ConsultarVulnerabilidadPorCVE.test.ts` | cumple |  |
| RF-27 | Filtro por Rango de la Variable de Clasificación | Must | `FiltrarPorRangoDeVariable` | Búsqueda avanzada | `FiltrarPorRangoDeVariable.test.ts` | cumple |  |
| RF-28 | Filtro por Categoría de Clasificación | Must | `FiltrarPorCategoriaClasificacion` | Catálogo / Búsqueda avanzada | `FiltrarPorCategoriaClasificacion.test.ts` | cumple |  |
| RF-29 | Visualización de Atributo Categórico Principal | Must | `VulnerabilidadController` | Detalle de vulnerabilidad | `VulnerabilidadController.test.ts` | cumple |  |
| RF-30 | Visualización de Variable de Agrupación | Must | `VulnerabilidadController` | Detalle de vulnerabilidad | `VulnerabilidadController.test.ts` | cumple |  |
| RF-31 | Visualización de Fechas Asociadas | Should | `VariablesVulnerabilidad` | — | `VariablesVulnerabilidad.test.ts` | bloqueado |  |
| RF-32 | Comparación de Dos Registros | Could | `ConsultarVulnerabilidadPorCve` (detalle existente) | Catálogo (elegir dos) › Comparar dos fichas | `CompararFichasPage.test.tsx`, `CatalogoCompararFichas.test.tsx` | cumple | Campos de la ficha alineados; los que difieren se marcan. Reusa GET /vulnerabilidades/:cve. |
| RF-33 | Generación de Tabla de Frecuencias Sin Agrupar | Must | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-34 | Generación de Tabla Agrupada en Intervalos | Must | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-35 | Cálculo de Marca de Clase | Must | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-36 | Cálculo de Frecuencia Relativa | Must | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-37 | Cálculo de Frecuencia Acumulada | Should | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-38 | Exportación de Tabla de Frecuencias | Should | `ExportarDistribucionFrecuencias` | Estadísticas › Frecuencias | `ExportarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-39 | Configuración del Número de Intervalos | Could | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-40 | Visualización de Frecuencia Porcentual | Should | `GenerarDistribucionFrecuencias` | Estadísticas › Frecuencias | `GenerarDistribucionFrecuencias.test.ts` | cumple |  |
| RF-41 | Cálculo de la Media Aritmética | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-42 | Cálculo de la Mediana | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-43 | Cálculo de la Moda | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-44 | Cálculo de Cuartiles Q1 y Q3 | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-45 | Cálculo del Rango | Should | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-46 | Cálculo de la Varianza | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-47 | Cálculo de la Desviación Estándar | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-48 | Cálculo del Coeficiente de Variación | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-49 | Resumen Estadístico Consolidado | Must | `CalcularResumenEstadistico` | Estadísticas › Resumen | `CalcularResumenEstadistico.test.ts` | cumple |  |
| RF-50 | Cálculo de Media Geométrica y Armónica | Should | `CalcularResumenEstadistico` | Estadísticas › Resumen / Análisis de Datos › Univariado | `ResumenEstadisticoPage.test.tsx` | cumple |  |
| RF-51 | Generación de Histograma de la Variable Principal | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-52 | Gráfico de Barras por Categoría | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-53 | Gráfico de Pastel por Categoría | Should | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-54 | Generación de Boxplot | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-55 | Histograma con Intervalos Agrupados | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-56 | Gráfico Comparativo por Variable de Agrupación | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-57 | Diagrama de Dispersión entre Dos Variables Numéricas | Must | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-58 | Histograma de una Variable de Tiempo o Duración | Should | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-59 | Gráfico Top 10 de una Variable Categórica | Should | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-60 | Gráfico Top 10 de una Segunda Variable Categórica | Should | `GenerarGrafico` | Gráficos | `GenerarGrafico.test.ts` | cumple |  |
| RF-61 | Descarga de Gráficos | Should | `GenerarGrafico` | Gráficos (descarga) | `GenerarGrafico.test.ts` | cumple |  |
| RF-62 | Comparación de Promedios por Variable de Agrupación | Must | `CompararPorTipoAcceso` | Comparación | `CompararPorTipoAcceso.test.ts` | cumple |  |
| RF-63 | Comparación de Dispersión por Variable de Agrupación | Should | `CompararPorCategoria` | Comparación | `CompararPorCategoria.test.ts` | cumple |  |
| RF-64 | Agrupación por Variable Categórica | Must | `CompararPorCategoria` | Comparación | `CompararPorCategoria.test.ts` | cumple |  |
| RF-65 | Agrupación por Variable Categórica Secundaria | Must | `CompararPorCategoriasCruzadas` | Comparación › Por dos categorías | `CompararPorCategoriasCruzadas.test.ts` | cumple |  |
| RF-66 | Visualización de Diferencia de Medias | Should | `CompararPorTipoDeVulnerabilidad` | Comparación | `CompararPorTipoDeVulnerabilidad.test.ts` | cumple |  |
| RF-67 | Tabla Comparativa por Categoría | Should | `CompararPorCategoria` | Comparación | `CompararPorCategoria.test.ts` | cumple |  |
| RF-68 | Resaltado de la Categoría con Mayor Promedio | Could | — | Comparación › Por categoría | `ComparacionPorCategoria.test.tsx` | cumple | Se resalta la fila de mayor promedio (todas, si empatan). |
| RF-69 | Clasificación por Criterio de Priorización Configurable | Must | `ClasificarRiesgo` | Priorización / Perfil › Escala; Análisis de Datos › Clasificación | `ClasificarRiesgo.test.ts` | cumple | Catálogo: escala del perfil. Genérico: escala propia por dataset (RF-139). |
| RF-70 | Ranking de Urgencia de Atención | Must | `GenerarRankingUrgencia` | Priorización; Análisis de Datos › Clasificación | `GenerarRankingUrgencia.test.ts` | cumple | Catálogo: ponderado 70/30. Genérico: de mayor a menor por la columna que clasifica, desempate opcional por otra columna (si no, orden original). |
| RF-71 | Estimación de Plazo Recomendado de Atención | Must | `MotorDePriorizacion` | Priorización / Perfil › Escala | `MotorDePriorizacion.test.ts` | cumple |  |
| RF-72 | Relación entre el Criterio de Clasificación y el Tiempo Real de Atención | Should | `MotorDePriorizacion` | Priorización (columna "Plazo frente al tiempo real") | `RankingPage.test.tsx` | cumple |  |
| RF-73 | Propuesta de Priorización Basada en Estadística | Must | `GenerarRankingUrgencia` | Priorización (Cómo se ordena, pesos de consulta) | `GenerarRankingUrgencia.test.ts` | cumple |  |
| RF-74 | Marcado de Registro en Proceso de Atención | Should | `MarcarEnProcesoDeRemediacion` | Priorización | `MarcarEnProcesoDeRemediacion.test.ts` | cumple |  |
| RF-75 | Marcado de Registro como Atendido | Must | `MarcarComoRemediada` | Priorización | `MarcarComoRemediada.test.ts` | cumple |  |
| RF-76 | Alerta de Plazo de Atención Excedido | Must | `EmisorDeAlertasDePlazo` | Notificaciones | `NotificarPlazosProximosAVencer.test.ts` | cumple |  |
| RF-77 | Generación de Informe Estadístico en PDF | Must | `GenerarInforme` | Informes | `GenerarInforme.test.ts` | cumple |  |
| RF-78 | Generación de Informe en Word | Should | `GenerarInforme` | Informes | `GenerarInforme.test.ts` | cumple |  |
| RF-79 | Exportación de Tablas a Excel | Should | `GenerarInforme` | Informes | `GenerarInforme.test.ts` | cumple |  |
| RF-80 | Exportación de Gráficos del Informe | Should | `GenerarInforme` | Informes | `GenerarInforme.test.ts` | cumple |  |
| RF-81 | Interpretación Automática en el Informe | Must | `InterpretadorDeResultados` | Informes | `InterpretadorDeResultados.test.ts` | cumple |  |
| RF-82 | Informe Resumido Ejecutivo | Could | `GenerarResumenEjecutivo` | Informes | `GenerarResumenEjecutivo.test.ts` | cumple |  |
| RF-83 | Programación de Informes Periódicos | Could | `ProgramarInformePeriodico` | Informes | `ProgramarInformePeriodico.test.ts` | cumple |  |
| RF-84 | Búsqueda Rápida por Identificador Único | Must | `BuscarConFiltros` | Búsqueda avanzada | `BuscarConFiltros.test.ts` | cumple |  |
| RF-85 | Filtro por Rango de Fechas | Should | `BuscarConFiltros` | Búsqueda avanzada | `BuscarConFiltros.test.ts` | cumple |  |
| RF-86 | Filtro por Componente o Proveedor | Should | `BuscarConFiltros` | Búsqueda avanzada | `BuscarConFiltros.test.ts` | cumple |  |
| RF-87 | Filtro por Estado de Atención | Must | `BuscarConFiltros` | Búsqueda avanzada | `BuscarConFiltros.test.ts` | cumple |  |
| RF-88 | Combinación de Múltiples Filtros | Must | `BuscarConFiltros` | Búsqueda avanzada | `BuscarConFiltros.test.ts` | cumple |  |
| RF-89 | Guardado de Filtros Favoritos | Could | `GuardarFiltroFavorito` | Búsqueda avanzada | `GuardarFiltroFavorito.test.ts` | cumple |  |
| RF-90 | Exportación de Resultados Filtrados | Should | `ExportarBusquedaFiltrada` | Búsqueda avanzada | `ExportarBusquedaFiltrada.test.ts` | cumple |  |
| RF-91 | Control de Acceso Basado en Roles | Must | `RolMiddleware` | Menú según rol / Auditoría | `RolMiddleware.test.ts` | cumple |  |
| RF-92 | Cifrado de Contraseñas | Must | `RegistrarAnalista` | — | `RegistrarAnalista.test.ts` | cumple | Interno (bcrypt); no requiere pantalla. |
| RF-93 | Conexión Segura Obligatoria | Must | `HttpsMiddleware` | — | `HttpsMiddleware.test.ts` | cumple | Interno; no requiere pantalla. |
| RF-94 | Auditoría de Cambios en el Dataset | Must | `ImportarDatasetConAuditoria` | Auditoría | `ImportarDatasetConAuditoria.test.ts` | cumple |  |
| RF-95 | Auditoría de Generación de Informes | Should | `GenerarInformeConAuditoria` | Auditoría | `GenerarInformeConAuditoria.test.ts` | cumple |  |
| RF-96 | Respaldo Automático de la Base de Datos | Must | — | — | — | cumple | scripts/backup.sh y workflow backup.yml; no requiere pantalla. |
| RF-97 | Verificación de Integridad de Datos Importados | Must | `LectorExcelDataset` | Importar dataset | `LectorExcelDataset.test.ts` | cumple |  |
| RF-98 | Cumplimiento de Protección de Datos Personales | Must | `EliminarCuenta` | Perfil › Eliminar mi cuenta | `EliminarCuenta.test.ts` | cumple | Cancelación (Ley 29733) desde la interfaz. |
| RF-99 | Notificación de Registro Crítico Nuevo | Must | `ConfigurarUmbralCritico` | Perfil › Alerta de vulnerabilidad crítica nueva | `ConfigurarUmbralCritico.test.ts` | cumple |  |
| RF-100 | Notificación de Vencimiento de Plazo | Must | `NotificarPlazosProximosAVencer` | Notificaciones | `NotificarPlazosProximosAVencer.test.ts` | cumple |  |
| RF-101 | Notificación de Informe Generado | Should | `GenerarInformeConAuditoria` | Notificaciones | `GenerarInformeConAuditoria.test.ts` | cumple |  |
| RF-102 | Notificación de Actualización desde un Conector Externo (opcional) | Could | `SincronizarConApiNvd` | — | `SincronizarConApiNvd.test.ts` | bloqueado |  |
| RF-103 | Centro de Notificaciones del Analista | Must | `ObtenerNotificaciones` | Notificaciones | `ObtenerNotificaciones.test.ts` | cumple |  |
| RF-104 | Marcado de Notificaciones como Leídas | Should | `MarcarNotificacionLeida` | Notificaciones | `MarcarNotificacionLeida.test.ts` | cumple |  |
| RF-105 | Lectura Universal de Dataset Tabular | Must | `AnalizarDatasetGenerico` | Análisis de Datos | `AnalizarDatasetGenerico.test.ts` | cumple |  |
| RF-106 | Perfilado Estructural del Dataset | Must | `AnalizarDatasetGenerico` | Análisis de Datos | `AnalizarDatasetGenerico.test.ts` | cumple |  |
| RF-107 | Detección Automática de Tipo de Variable | Must | `DetectorDeTipoDeColumna` | Análisis de Datos › Variables | `DetectorDeTipoDeColumna.test.ts` | cumple |  |
| RF-108 | Detección de Variable Temporal o Serie de Tiempo | Should | `EvaluarSerieDeTiempoGenerico` | Análisis de Datos › Serie de tiempo | `EvaluarSerieDeTiempoGenerico.test.ts` | cumple |  |
| RF-109 | Detección de Posibles Identificadores Únicos | Should | `CalcularEstadisticasDescriptivasGenerico` | Análisis de Datos › Variable objetivo | `CalcularEstadisticasDescriptivasGenerico.test.ts` | cumple |  |
| RF-110 | Detección de Variable(s) Objetivo Candidatas | Should | `SugerirVariableObjetivo` | Análisis de Datos › Variable objetivo | `VariableObjetivo.test.ts` | cumple |  |
| RF-111 | Corrección Manual del Tipo de Variable | Must | `CorregirTipoDeVariable` | Análisis de Datos › Variables | `CorregirTipoDeVariable.test.ts` | cumple |  |
| RF-112 | Reporte de Perfilado de Variables | Should | `AnalizarDatasetGenerico` | Análisis de Datos / Informe | `AnalizarDatasetGenerico.test.ts` | cumple |  |
| RF-113 | Detección de Valores Faltantes | Must | `CalidadDeDatosGenerico` | Análisis de Datos › Limpieza | `CalidadDeDatosGenerico.test.ts` | cumple |  |
| RF-114 | Detección de Filas Incompletas | Should | `AnalizarCalidadDatasetGenerico` | Análisis de Datos › Calidad (umbral de filas incompletas) | `CalidadSeccion.test.tsx` | cumple |  |
| RF-115 | Detección de Columnas Vacías o Constantes | Should | `CalidadDeDatosGenerico` | Análisis de Datos | `CalidadDeDatosGenerico.test.ts` | cumple |  |
| RF-116 | Detección de Registros Duplicados | Must | `AnalizarCalidadDatasetGenerico` | Análisis de Datos › Calidad (exactos o por columnas clave) | `CalidadSeccion.test.tsx` | cumple |  |
| RF-117 | Detección de Valores Inválidos o Fuera de Dominio | Should | `AnalizarCalidadDatasetGenerico` | Análisis de Datos › Calidad (tipo y rango válido por columna) | `CalidadSeccion.test.tsx` | cumple |  |
| RF-118 | Detección de Formatos Inconsistentes | Should | `AnalizarCalidadDatasetGenerico` | Análisis de Datos › Calidad (formatos, con sugerencia sin aplicar) | `CalidadSeccion.test.tsx` | cumple |  |
| RF-119 | Detección de Valores Atípicos (Outliers) | Must | `DetectarOutliersGenerico` | Análisis de Datos › Outliers | `DetectarOutliersGenerico.test.ts` | cumple |  |
| RF-120 | Estrategia de Tratamiento de Valores Faltantes | Must | `ProponerTratamientoDeFaltantes` | Análisis de Datos › Limpieza | `LimpiezaDeDataset.test.ts` | cumple |  |
| RF-121 | Imputación Automática Configurable | Must | `AplicarLimpiezaDeDataset` | Análisis de Datos › Limpieza | `VersionesDeDataset.test.ts` | cumple |  |
| RF-122 | Notificación Única de Resumen de Limpieza | Must | `AplicarLimpiezaDeDataset` | Análisis de Datos › Limpieza | `VersionesDeDataset.test.ts` | cumple |  |
| RF-123 | Trazabilidad y Bitácora de Limpieza de Datos | Must | `ConsultarBitacoraDeDataset` | Análisis de Datos › Versiones | `LimpiezaDeDataset.test.ts` | cumple |  |
| RF-124 | Detección de Aptitud del Dataset para Predicción | Should | `EvaluarAptitudParaPrediccion` | Análisis de Datos › Predicción (Aptitud) | `AptitudParaPrediccion.test.ts`, `PrediccionController.test.ts`, `PrediccionSeccion.test.tsx` | cumple | Las 3 condiciones de la secc. 3 del material, con aviso de muestra pequeña. |
| RF-125 | Selección de Variable Objetivo y Predictoras | Should | `EvaluarAptitudParaPrediccion` | Análisis de Datos › Predicción (objetivo y predictoras) | `AptitudParaPrediccion.test.ts`, `CasosDeUsoDePrediccion.test.ts`, `PrediccionSeccion.test.tsx` | cumple | Sugiere la objetivo confirmada en RF-110; predictoras ordenadas por \ |
| RF-126 | Identificación del Tipo de Problema de Predicción | Should | `EvaluarAptitudParaPrediccion` | Análisis de Datos › Predicción | `AptitudParaPrediccion.test.ts`, `PrediccionSeccion.test.tsx` | cumple | Numérica → regresión; categórica o fecha → "no disponible" con el texto del material. |
| RF-127 | Selección de Método de Predicción según Material Académico Autorizado | Should | `AjustarModelosDePrediccion`, `ElegirModeloDePrediccion` | Análisis de Datos › Predicción (tabla comparativa) | `ModelosDeRegresion.test.ts` (casos A, B y C ±0,001), `PrediccionSeccion.test.tsx` | cumple | Solo los 6 modelos del material por MCO propio, b = (X'X)^-1 X'Y; "No aplicable" con motivo; sugiere mayor R² ajustado, elige el analista. |
| RF-128 | Evaluación y Métricas del Modelo | Should | `AjustarModelosDePrediccion`, `PredecirConModelo` | Análisis de Datos › Predicción (detalle del modelo) | `ModelosDeRegresion.test.ts`, `PrediccionController.test.ts`, `PrediccionSeccion.test.tsx` | cumple | r, R², R² aj., EER, ECM en escala original, t/p por coeficiente, F global y residuos estandarizados. Predicción fuera de [mín, máx] → "Extrapolación: no fiable". |
| RF-129 | Informe de Predicción con Interpretación y Limitaciones | Should | `GenerarInformeDataset` | Informe PDF/Word secciones 15 y 16 | `InformePrediccion.test.ts`, `GenerarInformeDataset.test.ts` | cumple | El modelo elegido vive en la sesión de análisis; el informe lo reajusta. Limitaciones fijas del material. |
| RF-130 | Plantilla Universal de Informe (20 secciones) | Must | `GenerarInformeDataset` | Informes / Análisis de Datos | `GenerarInformeDataset.test.ts` | cumple |  |
| RF-131 | Distinción de Análisis Descriptivo, Inferencial y Predictivo | Must | `GenerarInformeDataset` | Informes / Análisis de Datos | `GenerarInformeDataset.test.ts` | cumple |  |
| RF-132 | Exportación de Informe en HTML | Should | `GenerarInformeDataset` | Informes / Análisis de Datos | `GenerarInformeDataset.test.ts` | cumple |  |
| RF-133 | Exportación de Informe en LaTeX | Could | `GenerarInformeDataset` | Informes / Análisis de Datos | `GenerarInformeDataset.test.ts` | cumple |  |
| RF-134 | Adaptación del Vocabulario del Informe al Dominio del Dataset | Must | `VocabularioDeDominioGenerico` | Informes / Análisis de Datos | `VocabularioDeDominioGenerico.test.ts` | cumple |  |
| RF-135 | Verificación de Integridad del Dataset Original | Must | `VerificarIntegridadDataset` | Análisis de Datos › Versiones › Integridad del original | `VerificarIntegridadDataset.test.ts` | cumple |  |
| RF-136 | Versionado de Datasets Procesados | Must | `ListarVersionesDeDataset` | Análisis de Datos › Versiones | `VersionesDeDataset.test.ts` | cumple |  |
| RF-137 | Protección contra Sobrescritura del Dataset Original | Must | `AplicarLimpiezaDeDataset` | Análisis de Datos › Versiones | `VersionesDeDataset.test.ts` | cumple |  |
| RF-138 | Bitácora de Auditoría de Operaciones sobre Datasets | Must | `ConsultarBitacoraDeDataset` | Análisis de Datos › Versiones | `LimpiezaDeDataset.test.ts` | cumple |  |
| RF-139 | Configuración del Criterio de Clasificación y Priorización | Must | `ConfigurarCriterioDeClasificacion` | Perfil › Escala (catálogo); Análisis de Datos › Clasificación (genérico) | `ConsultarClasificacionDeDataset.test.ts`, `ClasificacionSeccion.test.tsx` | cumple | Genérico: columna numérica + escala con cortes y nombres (Bajo/Medio/Alto/Crítico por defecto); conteo por nivel y ranking en pantalla, resumidos en §18 del informe. |

**Resumen:** 136 cumplen, 0 parciales, 0 no (ambos Could), 3 bloqueados.
