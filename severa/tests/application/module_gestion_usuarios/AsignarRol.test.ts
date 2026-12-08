import { AsignarRol } from '../../../src/application/usecases/module_gestion_usuarios/AsignarRol';
import { AnalistaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import { Analista } from '../../../src/domain/entities/Analista';
import { Correo } from '../../../src/domain/shared/value-objects/Correo';
import { RolInvalidoError } from '../../../src/domain/errors/RolInvalidoError';
import { AutoDegradacionDeAdministradorError, UltimoAdministradorError } from '../../../src/domain/errors/AdministradoresErrors';

function repositorioFalso(analistaExistente: Analista | null): AnalistaRepository {
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    buscarPorCorreo: jest.fn().mockResolvedValue(null),
    buscarPorId: jest.fn().mockResolvedValue(analistaExistente),
    eliminar: jest.fn().mockResolvedValue(undefined),
    actualizarUmbralCritico: jest.fn().mockResolvedValue(undefined),
    obtenerUmbralCritico: jest.fn().mockResolvedValue(null),
    listarTodos: jest.fn().mockResolvedValue([])
  };
}

describe('AsignarRol', () => {
  test('asigna un rol válido y persiste el cambio', async () => {
    const analista = new Analista('1', 'Ana', new Correo('ana@example.com'), 'hash', 'analista');
    const repository = repositorioFalso(analista);
    const usecase = new AsignarRol(repository);

    const resultado = await usecase.ejecutar({ analistaId: '1', nuevoRol: 'administrador' });

    expect(resultado.rol).toBe('administrador');
    expect(repository.guardar).toHaveBeenCalledWith(expect.objectContaining({ id: '1', rol: 'administrador' }));
  });

  test('rechaza un rol que no existe en el dominio', async () => {
    const analista = new Analista('1', 'Ana', new Correo('ana@example.com'), 'hash', 'analista');
    const repository = repositorioFalso(analista);
    const usecase = new AsignarRol(repository);

    await expect(
      usecase.ejecutar({ analistaId: '1', nuevoRol: 'superadmin' as never })
    ).rejects.toThrow(RolInvalidoError);

    expect(repository.guardar).not.toHaveBeenCalled();
  });

  test('rechaza la asignación si el analista no existe', async () => {
    const repository = repositorioFalso(null);
    const usecase = new AsignarRol(repository);

    await expect(usecase.ejecutar({ analistaId: 'no-existe', nuevoRol: 'administrador' })).rejects.toThrow(
      'Analista no encontrado'
    );

    expect(repository.guardar).not.toHaveBeenCalled();
  });
  // RF-04 (decisión de Angel): nunca sin administrador; nadie se quita su propio rol.
  describe('reglas de administradores', () => {
    const admin = (id: string) => new Analista(id, `Admin ${id}`, new Correo(`${id}@example.com`), 'hash', 'administrador');

    test('un administrador no puede quitarse su propio rol, aunque haya otros', async () => {
      const yo = admin('a1');
      const repository = repositorioFalso(yo);
      jest.mocked(repository.listarTodos).mockResolvedValue([yo, admin('a2')]);

      await expect(new AsignarRol(repository).ejecutar({ analistaId: 'a1', nuevoRol: 'analista', asignadoPor: 'a1' })).rejects.toThrow(
        AutoDegradacionDeAdministradorError
      );
      expect(repository.guardar).not.toHaveBeenCalled();
    });

    test('no se le quita el rol al único administrador', async () => {
      const unico = admin('a1');
      const repository = repositorioFalso(unico);
      jest.mocked(repository.listarTodos).mockResolvedValue([unico, new Analista('x', 'X', new Correo('x@example.com'), 'h', 'analista')]);

      await expect(new AsignarRol(repository).ejecutar({ analistaId: 'a1', nuevoRol: 'analista', asignadoPor: 'otro' })).rejects.toThrow(
        UltimoAdministradorError
      );
      expect(repository.guardar).not.toHaveBeenCalled();
    });

    test('con otro administrador, se le puede quitar el rol a un administrador', async () => {
      const objetivo = admin('a2');
      const repository = repositorioFalso(objetivo);
      jest.mocked(repository.listarTodos).mockResolvedValue([admin('a1'), objetivo]);

      const resultado = await new AsignarRol(repository).ejecutar({ analistaId: 'a2', nuevoRol: 'analista', asignadoPor: 'a1' });

      expect(resultado.rol).toBe('analista');
    });
  });
});
