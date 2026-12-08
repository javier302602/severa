import { VulnerabilidadRepository } from '../../ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { DatasetInvalidoError } from '../../../domain/errors/DatasetInvalidoError';
import { FilaImportable, FilaRechazada, construirExcelDeRechazadas } from '../../../infrastructure/adapters/out/dataset/parsers/LectorExcelDataset';
import { ImportarDatasetUseCase, ResumenImportacion } from '../../ports/in/module_carga_gestion_datasets/ImportarDatasetUseCase';
import {
  IMPORTACIONES_DESHACIBLES,
  ImportacionesDelCatalogoRepository
} from '../../ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';
import { CambiosEnElCatalogo } from '../../ports/in/module_carga_gestion_datasets/ImportacionesDelCatalogoUseCases';
import { Vulnerabilidad } from '../../../domain/entities/Vulnerabilidad';

// RF-22: guarda una importación en lotes anotando lo que cambia, para poder
// deshacerla. Lo comparten las dos formas de importar (archivo y link en
// streaming). Si algo falla a mitad de camino, lo que ya se guardó queda
// anotado en esa importación y se puede deshacer igual.
export class RegistroDeImportacion {
  private constructor(
    private readonly importaciones: ImportacionesDelCatalogoRepository,
    private readonly vulnerabilidadRepository: VulnerabilidadRepository,
    private readonly analistaId: string,
    private readonly importacionId: number
  ) {}

  static async abrir(
    importaciones: ImportacionesDelCatalogoRepository,
    vulnerabilidadRepository: VulnerabilidadRepository,
    analistaId: string,
    origen: string
  ): Promise<RegistroDeImportacion> {
    const id = await importaciones.iniciar(analistaId, origen, new Date());
    return new RegistroDeImportacion(importaciones, vulnerabilidadRepository, analistaId, id);
  }

  guardarLote(lote: Vulnerabilidad[]): Promise<void> {
    return this.vulnerabilidadRepository.guardarLote(lote, this.importacionId);
  }

  async cerrar(): Promise<CambiosEnElCatalogo> {
    const cierre = await this.importaciones.finalizar(this.importacionId, this.analistaId, IMPORTACIONES_DESHACIBLES);
    return {
      importacionId: cierre.sinCambios ? null : this.importacionId,
      agregadas: cierre.agregadas,
      actualizadas: cierre.actualizadas,
      descartadas: cierre.descartadas.map(({ origen, fecha }) => ({ origen, fecha }))
    };
  }
}

// Tamaño de lote para guardarLote() — mismo criterio en todo el módulo (ver
// también LectorExcelDataset.leerArchivoCsvEnStreaming): suficientemente
// grande para amortizar el round-trip a la base, suficientemente chico para
// no acercarse al límite real de parámetros de Postgres (65535; a 10
// columnas por fila, 1000 filas = 10000 parámetros, con margen de sobra).
const TAMANO_DE_LOTE = 1000;

export class ImportarDataset implements ImportarDatasetUseCase {
  constructor(
    private readonly vulnerabilidadRepository: VulnerabilidadRepository,
    private readonly importaciones: ImportacionesDelCatalogoRepository
  ) {}

  async ejecutar(
    resultado: { importables: FilaImportable[]; rechazadas: FilaRechazada[]; errores?: string[] } | undefined,
    analistaId: string,
    origen = 'importación sin nombre'
  ): Promise<ResumenImportacion> {
    if (!resultado) {
      throw new DatasetInvalidoError('No se recibió un resultado de lectura del dataset');
    }

    const importables = resultado.importables ?? [];
    const rechazadas = resultado.rechazadas ?? [];

    // Inserción por lotes (2026-07-17): antes esto llamaba guardar() una vez
    // por fila (un round-trip a la base por vulnerabilidad) — con datasets de
    // cientos de miles de filas eso es el cuello de botella real. guardarLote
    // hace un solo INSERT multi-VALUES por lote. RF-22: cada lote anota lo
    // que cambia, para poder deshacer la importación.
    const registro = await RegistroDeImportacion.abrir(this.importaciones, this.vulnerabilidadRepository, analistaId, origen);
    for (let inicio = 0; inicio < importables.length; inicio += TAMANO_DE_LOTE) {
      const lote = importables
        .slice(inicio, inicio + TAMANO_DE_LOTE)
        .map((item) => item.vulnerabilidad.asignarAnalista(analistaId));
      await registro.guardarLote(lote);
    }
    const cambiosEnElCatalogo = await registro.cerrar();

    return {
      importados: importables.length,
      rechazados: rechazadas.length,
      errores: [...(resultado.errores ?? []), ...rechazadas.map((r) => r.error)],
      excelDescartadosBase64: rechazadas.length > 0 ? construirExcelDeRechazadas(rechazadas).toString('base64') : null,
      cambiosEnElCatalogo
    };
  }
}
