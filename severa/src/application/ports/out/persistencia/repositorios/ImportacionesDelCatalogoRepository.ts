// RF-22 (M-03), migración 022: lo que cada importación cambió en el catálogo
// de vulnerabilidades, para poder deshacerla. Los cambios en sí los registra
// VulnerabilidadRepository.guardarLote cuando recibe el id de la importación:
// en la misma transacción que el upsert, comparando contra lo que había.

// Cuántas importaciones se pueden deshacer (decisión de Angel).
export const IMPORTACIONES_DESHACIBLES = 3;

export interface ImportacionDelCatalogo {
  id: number;
  origen: string;
  fecha: Date;
  // CVE que no existían y la importación agregó.
  agregadas: number;
  // CVE que existían y la importación les cambió algún dato.
  actualizadas: number;
}

export interface ImportacionDeshecha {
  id: number;
  origen: string;
  fecha: Date;
  // CVE agregados por la importación que se quitaron del catálogo.
  quitadas: number;
  // CVE a los que se les devolvieron los valores de antes.
  restauradas: number;
}

export interface CierreDeImportacion {
  agregadas: number;
  actualizadas: number;
  // La importación no cambió nada: no se guarda (no ocupa un lugar de las
  // deshacibles).
  sinCambios: boolean;
  // Las que dejaron de poder deshacerse porque esta ocupó su lugar.
  descartadas: Array<{ id: number; origen: string; fecha: Date }>;
}

export interface ImportacionesDelCatalogoRepository {
  iniciar(analistaId: string, origen: string, fecha: Date): Promise<number>;
  // Al terminar una importación: si no cambió nada se borra; si cambió algo,
  // se conservan solo las `maximo` más nuevas del analista.
  finalizar(importacionId: number, analistaId: string, maximo: number): Promise<CierreDeImportacion>;
  // Las del analista, de la más nueva a la más vieja.
  listar(analistaId: string): Promise<ImportacionDelCatalogo[]>;
  // Deshace la importación indicada y todas las posteriores, de la más nueva
  // a la más vieja, en una sola transacción: o se deshacen todas o ninguna.
  // Las deshechas se borran del registro. Nunca toca estado_remediacion ni
  // fecha_remediacion. Lanza ImportacionNoEncontradaError si la importación
  // no es una del analista que todavía se pueda deshacer.
  deshacerDesde(analistaId: string, importacionId: number): Promise<ImportacionDeshecha[]>;
  // "Restablecer mis datos" vacía el catálogo: lo registrado ya no tiene
  // sobre qué deshacerse.
  olvidarTodas(analistaId: string): Promise<void>;
}
