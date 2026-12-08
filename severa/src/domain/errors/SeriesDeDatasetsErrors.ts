// RF-22 (M-03): series de cargas y borrado de una carga.

// Mismo criterio IDOR que DatasetGenericoNoEncontradoError: una serie de otro
// analista responde igual que una que no existe (404).
export class SerieDeDatasetsNoEncontradaError extends Error {
  constructor(message = 'Serie no encontrada') {
    super(message);
    this.name = 'SerieDeDatasetsNoEncontradaError';
  }
}

// Un pedido sobre una carga que no se puede cumplir tal como vino (400): mover
// o borrar una versión procesada en vez de su carga, una serie nueva sin
// nombre…
export class OperacionSobreCargaInvalidaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OperacionSobreCargaInvalidaError';
  }
}

// Borrar una carga pide escribir el nombre del archivo, exacto (decisión de
// Angel). Si no coincide, no se borra nada (400).
export class ConfirmacionDeBorradoIncorrectaError extends Error {
  constructor(nombreArchivo: string) {
    super(`Para borrar la carga escribí el nombre del archivo exactamente como aparece: «${nombreArchivo}». No se borró nada.`);
    this.name = 'ConfirmacionDeBorradoIncorrectaError';
  }
}
