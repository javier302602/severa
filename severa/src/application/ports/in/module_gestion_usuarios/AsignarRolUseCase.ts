import { Analista, RolAnalista } from '../../../../domain/entities/Analista';

export interface AsignarRolUseCase {
  // asignadoPor: el administrador que ejecuta el cambio (RF-04: no puede
  // quitarse su propio rol).
  ejecutar(input: { analistaId: string; nuevoRol: RolAnalista; asignadoPor?: string }): Promise<Analista>;
}
