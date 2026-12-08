import { ImportacionDelCatalogo, ImportacionDeshecha } from '../../out/persistencia/repositorios/ImportacionesDelCatalogoRepository';

export type { ImportacionDelCatalogo, ImportacionDeshecha };

// RF-22: lo que una importación cambió en el catálogo, para el resumen.
export interface CambiosEnElCatalogo {
  // null si no cambió nada: no queda entre las deshacibles.
  importacionId: number | null;
  agregadas: number;
  actualizadas: number;
  // Importaciones que dejaron de poder deshacerse porque esta ocupó su lugar.
  descartadas: Array<{ origen: string; fecha: Date }>;
}

export interface ImportacionesDeshacibles {
  // De la más nueva a la más vieja.
  importaciones: ImportacionDelCatalogo[];
  maximo: number;
  // La que deja de poder deshacerse si la próxima importación cambia algo
  // (null si todavía hay lugar). Es el aviso previo que pidió Angel.
  alImportarSeDescarta: ImportacionDelCatalogo | null;
}

export interface ListarImportacionesDeshaciblesUseCase {
  ejecutar(analistaId: string): Promise<ImportacionesDeshacibles>;
}

export interface ResultadoDeDeshacerImportaciones {
  // De la más nueva a la más vieja: el orden en que se deshicieron.
  deshechas: ImportacionDeshecha[];
}

// RF-22: volver el catálogo a como estaba antes de una importación deshace
// esa y todas las posteriores, de la más nueva a la más vieja. El estado y la
// fecha de remediación actuales se conservan.
export interface DeshacerImportacionesUseCase {
  ejecutar(analistaId: string, importacionId: number): Promise<ResultadoDeDeshacerImportaciones>;
}
