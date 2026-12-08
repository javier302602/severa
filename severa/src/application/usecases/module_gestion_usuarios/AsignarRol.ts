import { Analista, RolAnalista } from '../../../domain/entities/Analista';
import { AnalistaRepository } from '../../ports/out/persistencia/repositorios/AnalistaRepository';
import { AsignarRolUseCase } from '../../ports/in/module_gestion_usuarios/AsignarRolUseCase';
import { RolInvalidoError } from '../../../domain/errors/RolInvalidoError';
import { AutoDegradacionDeAdministradorError, UltimoAdministradorError } from '../../../domain/errors/AdministradoresErrors';
import { contarAdministradores } from './administradores';

const ROLES_VALIDOS: RolAnalista[] = ['analista', 'administrador'];

export class AsignarRol implements AsignarRolUseCase {
  constructor(private readonly analistaRepository: AnalistaRepository) {}

  async ejecutar(input: { analistaId: string; nuevoRol: RolAnalista; asignadoPor?: string }): Promise<Analista> {
    if (!ROLES_VALIDOS.includes(input.nuevoRol)) {
      throw new RolInvalidoError(input.nuevoRol);
    }

    const analista = await this.analistaRepository.buscarPorId(input.analistaId);
    if (!analista) {
      throw new Error('Analista no encontrado');
    }

    // RF-04: un administrador no se quita su propio rol, y el sistema nunca
    // se queda sin administrador.
    if (analista.rol === 'administrador' && input.nuevoRol !== 'administrador') {
      if (input.asignadoPor === analista.id) {
        throw new AutoDegradacionDeAdministradorError();
      }
      if ((await contarAdministradores(this.analistaRepository)) <= 1) {
        throw new UltimoAdministradorError('cambiar-rol');
      }
    }

    analista.rol = input.nuevoRol;
    await this.analistaRepository.guardar(analista);
    return analista;
  }
}
