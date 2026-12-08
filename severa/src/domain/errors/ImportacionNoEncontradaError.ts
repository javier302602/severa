// RF-22: una importación del catálogo que no existe, que es de otro analista,
// o que ya no se puede deshacer (salió de las últimas o ya se deshizo). Las
// tres responden igual (404), como el resto de los recursos por analista.
export class ImportacionNoEncontradaError extends Error {
  constructor(message = 'Esa importación ya no se puede deshacer: no está entre tus últimas importaciones.') {
    super(message);
    this.name = 'ImportacionNoEncontradaError';
  }
}
