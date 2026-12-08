// RF-04 (decisión de Angel, 2026-12-08): el sistema nunca se queda sin
// administrador, y un administrador no se quita su propio rol.
export class UltimoAdministradorError extends Error {
  constructor(accion: 'cambiar-rol' | 'eliminar-cuenta') {
    super(
      accion === 'cambiar-rol'
        ? 'No se puede quitar el rol al único administrador: el sistema no puede quedarse sin administrador. Primero asigná el rol a otra persona.'
        : 'No podés eliminar tu cuenta porque sos el único administrador: el sistema no puede quedarse sin administrador. Primero asigná el rol a otra persona.'
    );
    this.name = 'UltimoAdministradorError';
  }
}

export class AutoDegradacionDeAdministradorError extends Error {
  constructor() {
    super('No podés quitarte tu propio rol de administrador. Otro administrador tiene que hacerlo.');
    this.name = 'AutoDegradacionDeAdministradorError';
  }
}
