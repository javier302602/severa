import fs from 'fs';
import { Vulnerabilidad } from '../../../domain/entities/Vulnerabilidad';
import { detectarTipoDeLink } from '../../../domain/services/DetectorDeTipoDeLink';
import { UrlNoPermitidaError } from '../../../domain/errors/UrlNoPermitidaError';
import { ImportarDatasetDesdeUrlUseCase } from '../../ports/in/module_carga_gestion_datasets/ImportarDatasetDesdeUrlUseCase';
import { SincronizarConApiNvdUseCase } from '../../ports/in/module_carga_gestion_datasets/SincronizarConApiNvdUseCase';
import { ResumenImportacion } from '../../ports/in/module_carga_gestion_datasets/ImportarDatasetUseCase';
import { DescargadorDeArchivos } from '../../ports/out/dataset/DescargadorDeArchivos';
import { VulnerabilidadRepository } from '../../ports/out/persistencia/repositorios/VulnerabilidadRepository';
import {
  LectorExcelDataset,
  MapeoColumnas,
  FilaRechazada,
  construirExcelDeRechazadas,
  MAX_FILAS_RECHAZADAS_PARA_EXCEL
} from '../../../infrastructure/adapters/out/dataset/parsers/LectorExcelDataset';
import { ImportarDatasetConAuditoria } from '../module_seguridad_auditoria/decoradores/ImportarDatasetConAuditoria';
import { resumirLectura } from '../../../infrastructure/adapters/out/dataset/parsers/LecturaDeTextoDelimitado';
import { esVulnerabilidadCritica } from '../../../domain/services/DetectorDeEventosNotificables';
import { ImportacionesDelCatalogoRepository } from '../../ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';
import { RegistroDeImportacion } from './ImportarDataset';

// Tamaño de lote del camino streaming (CSV) — mismo criterio que
// ImportarDataset.ts (ver ese archivo para el razonamiento sobre el límite
// de parámetros de Postgres).
const TAMANO_DE_LOTE = 1000;

// RF nuevo (Sprint 17): "importar desde link" en vez de subir un archivo a
// mano. Orquesta DetectorDeTipoDeLink y luego, según el tipo:
//  - 'nvd': delega en SincronizarConApiNvd YA existente (Sprint 12).
//  - 'googleSheets' / 'dropbox' / 'directo': descarga con
//    DescargadorDeArchivos (ya streamea a disco, ver
//    DescargadorDeArchivosHttp.ts) y despacha según el formato real:
//      - .csv: streaming de punta a punta (leerArchivoCsvEnStreaming +
//        guardarLote en lotes de TAMANO_DE_LOTE) — el camino pensado para
//        datasets de cientos de miles de filas.
//      - .xlsx/.xls: sigue cargando el archivo completo en memoria
//        (LectorExcelDataset.leerArchivo — SheetJS no soporta streaming real
//        del formato binario), pero AL MENOS inserta en lotes
//        (ImportarDataset.ejecutar ya lo hace). Ver informe: si hace falta
//        soportar .xlsx de cientos de MB con streaming real, hace falta otra
//        librería (exceljs).
export class ImportarDatasetDesdeUrl implements ImportarDatasetDesdeUrlUseCase {
  constructor(
    private readonly descargadorDeArchivos: DescargadorDeArchivos,
    private readonly lectorExcel: LectorExcelDataset,
    private readonly importarDatasetUseCase: ImportarDatasetConAuditoria,
    private readonly sincronizarConApiNvdUseCase: SincronizarConApiNvdUseCase,
    // RF-99: el criterio de "crítica" lo resuelve importarDatasetUseCase
    // (criterioDeCriticas) una sola vez, antes de leerArchivoCsvEnStreaming, no
    // adentro del callback por fila (ver importarCsvEnStreaming).
    private readonly vulnerabilidadRepository: VulnerabilidadRepository,
    // RF-22: el camino en streaming también anota lo que cambia, para poder
    // deshacer la importación (ver RegistroDeImportacion).
    private readonly importaciones: ImportacionesDelCatalogoRepository
  ) {}

  async ejecutar(url: string, analistaId: string, mapeoColumnas?: MapeoColumnas): Promise<ResumenImportacion> {
    const deteccion = detectarTipoDeLink(url);

    if (deteccion.tipo === 'noPermitido') {
      throw new UrlNoPermitidaError(deteccion.motivoRechazo ?? 'URL no permitida');
    }

    if (deteccion.tipo === 'nvd') {
      return this.sincronizarConApiNvdUseCase.ejecutar(analistaId, deteccion.urlDescargable as string);
    }

    const archivo = await this.descargadorDeArchivos.descargar(deteccion.urlDescargable as string);

    try {
      // Solo host+path para auditoría (ver ImportarDatasetConAuditoria) —
      // NUNCA la query string: URLs firmadas (Google Cloud Storage, S3,
      // etc.) llevan el token de acceso ahí (ej. X-Goog-Signature) y no debe
      // quedar guardado en nuestra propia base de auditoría.
      const urlFinal = new URL(archivo.urlFinal);
      const origenLink = `${urlFinal.host}${urlFinal.pathname}`;

      // ".csv.gz" ya llega descomprimido (ver DescargadorDeArchivosHttp) —
      // se decide el formato real por el path sin el ".gz" final.
      let pathname = urlFinal.pathname.toLowerCase();
      if (pathname.endsWith('.gz')) {
        pathname = pathname.slice(0, -3);
      }

      if (pathname.endsWith('.csv')) {
        return await this.importarCsvEnStreaming(archivo.rutaArchivo, analistaId, origenLink, mapeoColumnas);
      }

      const resultadoLectura = await this.lectorExcel.leerArchivo(archivo.rutaArchivo, mapeoColumnas);
      const resumen = await this.importarDatasetUseCase.ejecutar(resultadoLectura, analistaId, undefined, origenLink);
      return resultadoLectura.lectura ? { ...resumen, lectura: resumirLectura(resultadoLectura.lectura) } : resumen;
    } finally {
      fs.unlink(archivo.rutaArchivo, () => {});
    }
  }

  private async importarCsvEnStreaming(
    rutaArchivo: string,
    analistaId: string,
    origenLink: string,
    mapeoColumnas?: MapeoColumnas
  ): Promise<ResumenImportacion> {
    // RF-99: UNA sola consulta antes del streaming, no una por fila —
    // el resultado viaja por closure dentro del callback de abajo.
    // RF-99 + RF-28/RF-69: la misma regla que la importación de archivo.
    const criterio = await this.importarDatasetUseCase.criterioDeCriticas(analistaId);
    const registro = await RegistroDeImportacion.abrir(this.importaciones, this.vulnerabilidadRepository, analistaId, origenLink);

    let lote: Vulnerabilidad[] = [];
    let importados = 0;
    let rechazados = 0;
    let criticas = 0;
    // Muestra acotada de FilaRechazada COMPLETAS (no solo el mensaje de
    // error) — mismo cap que usa el camino de archivo/NVD (ver
    // LectorExcelDataset.construirExcelDeRechazadas): un CSV de cientos de
    // miles de filas mal formado podría rechazarlas TODAS, y guardar la fila
    // cruda de cada una reintroduciría un problema de memoria sin límite.
    // `rechazados` (el conteo) SIEMPRE refleja el total real.
    const muestraDeRechazadas: FilaRechazada[] = [];

    const lectura = await this.lectorExcel.leerArchivoCsvEnStreaming(rutaArchivo, mapeoColumnas, async (fila) => {
      if (fila.tipo === 'rechazada') {
        rechazados++;
        if (muestraDeRechazadas.length < MAX_FILAS_RECHAZADAS_PARA_EXCEL) {
          muestraDeRechazadas.push(fila.dato);
        }
        return;
      }

      const vulnerabilidad = fila.dato.vulnerabilidad.asignarAnalista(analistaId);
      // RF-99 (bug real corregido 2026-07-19): antes esto notificaba una
      // alerta por fila crítica en el momento — ahora solo se cuenta, y se
      // notifica UNA vez al terminar todo el streaming (ver
      // registrarImportacionPorLink, más abajo).
      if (esVulnerabilidadCritica(vulnerabilidad, criterio.umbral)) {
        criticas++;
      }

      lote.push(vulnerabilidad);
      importados++;
      if (lote.length >= TAMANO_DE_LOTE) {
        await registro.guardarLote(lote);
        lote = [];
      }
    });

    if (lote.length > 0) {
      await registro.guardarLote(lote);
    }

    const resumen: ResumenImportacion = {
      importados,
      rechazados,
      errores: muestraDeRechazadas.map((r) => r.error),
      excelDescartadosBase64:
        muestraDeRechazadas.length > 0 ? construirExcelDeRechazadas(muestraDeRechazadas).toString('base64') : null,
      lectura: resumirLectura(lectura),
      cambiosEnElCatalogo: await registro.cerrar()
    };
    await this.importarDatasetUseCase.registrarImportacionPorLink(resumen, analistaId, origenLink, criticas, criterio);

    return resumen;
  }
}
