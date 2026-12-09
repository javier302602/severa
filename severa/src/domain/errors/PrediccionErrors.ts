// M-16: pedidos de predicción que no se pueden cumplir. El mensaje está
// escrito para el analista (se responde 400 tal cual).
export class PrediccionNoDisponibleError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'PrediccionNoDisponibleError';
  }
}

export class SinModeloDePrediccionElegidoError extends Error {
  constructor() {
    super('Todavía no elegiste un modelo de predicción en esta sesión');
    this.name = 'SinModeloDePrediccionElegidoError';
  }
}
