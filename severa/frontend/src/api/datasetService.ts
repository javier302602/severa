import { httpClient } from './httpClient';

// Contrato verificado contra DatasetController.ts.
export interface ResumenImportacion {
  importados: number;
  rechazados: number;
  errores: string[];
  // .xlsx de las filas descartadas (columnas originales + "Motivo del
  // rechazo"), en base64 — null si no hubo ninguna. Ver
  // construirExcelDeRechazadas (backend, LectorExcelDataset.ts).
  excelDescartadosBase64: string | null;
  // Solo al importar un .csv/.tsv: cómo se leyó.
  lectura?: LecturaDelArchivo;
  // RF-22: lo que la importación cambió en el catálogo.
  cambiosEnElCatalogo?: CambiosEnElCatalogo;
}

// RF-22 (M-03): espejo de ImportacionesDelCatalogoUseCases.ts (backend). Las
// fechas llegan como texto ISO.
export interface CambiosEnElCatalogo {
  // null: la importación no cambió nada y no quedó entre las deshacibles.
  importacionId: number | null;
  agregadas: number;
  actualizadas: number;
  // Las que dejaron de poder deshacerse porque esta ocupó su lugar.
  descartadas: Array<{ origen: string; fecha: string }>;
}

export interface ImportacionDelCatalogo {
  id: number;
  origen: string;
  fecha: string;
  agregadas: number;
  actualizadas: number;
}

export interface ImportacionesDeshacibles {
  // De la más nueva a la más vieja.
  importaciones: ImportacionDelCatalogo[];
  maximo: number;
  // La que deja de poder deshacerse si la próxima importación cambia algo.
  alImportarSeDescarta: ImportacionDelCatalogo | null;
}

export interface ImportacionDeshecha {
  id: number;
  origen: string;
  fecha: string;
  quitadas: number;
  restauradas: number;
}

// Cómo leyó el backend un .csv/.tsv (LecturaDeTextoDelimitado): codificación,
// separador y convención decimal, ya en palabras, y las columnas que quedaron
// como texto por ambiguas.
export interface LecturaDelArchivo {
  codificacion: string;
  separador: string;
  convencionDecimal: string;
  descripcion: string;
  avisos: string[];
}

// Mapeo flexible de columnas: espejo de MapeoColumnas (LectorExcelDataset.ts,
// backend). Deliberadamente sin "severidad" — el backend siempre la deriva
// del CVSS Score al guardar (PostgresVulnerabilidadRepository.calcularSeveridad),
// nunca lee un valor importado, así que mapear esa columna no tendría ningún
// efecto real.
export interface MapeoColumnas {
  cve?: string;
  cvssScore?: string;
  software?: string;
  tipoVulnerabilidad?: string;
  accesoRemoto?: string;
  diasParaParche?: string;
}

export const datasetService = {
  // Se llama apenas el usuario elige el archivo, ANTES de importar nada —
  // solo lee los headers para poder mostrar el selector de mapeo.
  detectarColumnas: async (archivo: File): Promise<string[]> => {
    const formData = new FormData();
    formData.append('archivo', archivo);
    const respuesta = await httpClient.postForm<{ columnas: string[] }>('/dataset/columnas', formData);
    return respuesta.columnas;
  },
  importar: (archivo: File, mapeoColumnas?: MapeoColumnas): Promise<ResumenImportacion> => {
    const formData = new FormData();
    formData.append('archivo', archivo);
    // Solo se manda si el usuario efectivamente mapeó algo — un mapeo vacío
    // ({}) equivale a no mandar el campo (mismo comportamiento por defecto
    // del backend), no hace falta serializar "{}" de más.
    if (mapeoColumnas && Object.keys(mapeoColumnas).length > 0) {
      formData.append('mapeoColumnas', JSON.stringify(mapeoColumnas));
    }
    return httpClient.postForm('/dataset/importar', formData);
  },
  // Sprint 17: NVD, Google Sheets o Dropbox — el backend clasifica el link y
  // valida el dominio/IP (allowlist deny-by-default, ver DetectorDeTipoDeLink.ts
  // y DescargadorDeArchivosHttp.ts); el frontend no reimplementa nada de eso,
  // solo manda el string y muestra el error si el backend lo rechaza.
  importarDesdeUrl: (url: string, mapeoColumnas?: MapeoColumnas): Promise<ResumenImportacion> =>
    httpClient.post('/dataset/importar-url', mapeoColumnas ? { url, mapeoColumnas } : { url }),
  // Bug real reportado: la descarga era CSV plano — ahora es un .xlsx real
  // agrupado por severidad, con color y celdas fusionadas por bloque.
  exportar: (): Promise<Blob> => httpClient.get('/dataset/exportar'),
  // "Restablecer datos": acción administrativa (el backend responde 403 si
  // el analista no es administrador) — borra el catálogo completo de
  // vulnerabilidades para poder cargar un dataset nuevo sin arrastrar el
  // anterior. Irreversible.
  reiniciar: (): Promise<{ eliminados: number }> => httpClient.delete('/dataset/reiniciar'),
  // RF-22: las últimas importaciones del catálogo que se pueden deshacer.
  listarImportaciones: (): Promise<ImportacionesDeshacibles> => httpClient.get('/dataset/importaciones'),
  // Deshace esa importación y todas las posteriores, de la más nueva a la
  // más vieja. El estado y la fecha de remediación se conservan.
  deshacerImportacion: (importacionId: number): Promise<{ deshechas: ImportacionDeshecha[] }> =>
    httpClient.post(`/dataset/importaciones/${importacionId}/deshacer`),
  // Sección Informes: convierte un link en un archivo descargable, sin
  // importarlo al catálogo. Normalmente .xlsx — si el archivo origen excede
  // el límite seguro de conversión (backend, ConvertirUrlAExcel.ts), se
  // sirve el CSV original tal cual (httpClient devuelve texto, no Blob,
  // para Content-Type text/csv — mismo criterio que exportar()).
  convertirUrlAExcel: (url: string): Promise<Blob | string> => httpClient.post('/dataset/convertir-url-a-excel', { url })
};
