import { EliminarCuenta } from '../../../src/application/usecases/module_gestion_usuarios/EliminarCuenta';
import { AnalistaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import { HasherDeContrasenas } from '../../../src/application/ports/out/seguridad/HasherDeContrasenas';
import { Analista } from '../../../src/domain/entities/Analista';
import { Correo } from '../../../src/domain/shared/value-objects/Correo';
import { CredencialesInvalidasError } from '../../../src/domain/errors/CredencialesInvalidasError';
import { UltimoAdministradorError } from '../../../src/domain/errors/AdministradoresErrors';

function repositorioFalso(analista: Analista | null): AnalistaRepository {
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    buscarPorCorreo: jest.fn().mockResolvedValue(null),
    buscarPorId: jest.fn().mockResolvedValue(analista),
    eliminar: jest.fn().mockResolvedValue(undefined),
    actualizarUmbralCritico: jest.fn().mockResolvedValue(undefined),
    obtenerUmbralCritico: jest.fn().mockResolvedValue(null),
    listarTodos: jest.fn().mockResolvedValue([])
  };
}

function hasherFalso(compararResultado: boolean): HasherDeContrasenas {
  return {
    generarHash: jest.fn().mockResolvedValue('hash'),
    comparar: jest.fn().mockResolvedValue(compararResultado)
  };
}

describe('EliminarCuenta', () => {
  test('elimina la cuenta cuando la contraseña es correcta', async () => {
    const analista = new Analista('analista-42', 'Ana', new Correo('ana@example.com'), 'hash-real', 'analista');
    const analistaRepository = repositorioFalso(analista);
    const hasher = hasherFalso(true);

    const usecase = new EliminarCuenta(analistaRepository, hasher);
    await usecase.ejecutar('analista-42', 'ClaveCorrecta123');

    expect(hasher.comparar).toHaveBeenCalledWith('ClaveCorrecta123', 'hash-real');
    expect(analistaRepository.eliminar).toHaveBeenCalledWith('analista-42');
  });

  test('rechaza y NO elimina la cuenta cuando la contraseña es incorrecta', async () => {
    const analista = new Analista('analista-42', 'Ana', new Correo('ana@example.com'), 'hash-real', 'analista');
    const analistaRepository = repositorioFalso(analista);
    const hasher = hasherFalso(false);

    const usecase = new EliminarCuenta(analistaRepository, hasher);

    await expect(usecase.ejecutar('analista-42', 'ClaveIncorrecta')).rejects.toThrow(CredencialesInvalidasError);
    expect(analistaRepository.eliminar).not.toHaveBeenCalled();
  });

  test('lanza error si el analista no existe', async () => {
    const analistaRepository = repositorioFalso(null);
    const hasher = hasherFalso(true);

    const usecase = new EliminarCuenta(analistaRepository, hasher);

    await expect(usecase.ejecutar('no-existe', 'cualquiera')).rejects.toThrow('Analista no encontrado');
    expect(analistaRepository.eliminar).not.toHaveBeenCalled();
  });
  // RF-04 / RF-98: el sistema nunca se queda sin administrador.
  test('el único administrador no puede eliminar su cuenta', async () => {
    const admin = new Analista('a1', 'Admin', new Correo('admin@example.com'), 'hash-real', 'administrador');
    const analistaRepository = repositorioFalso(admin);
    jest.mocked(analistaRepository.listarTodos).mockResolvedValue([admin]);

    await expect(new EliminarCuenta(analistaRepository, hasherFalso(true)).ejecutar('a1', 'ClaveCorrecta123')).rejects.toThrow(
      UltimoAdministradorError
    );
    expect(analistaRepository.eliminar).not.toHaveBeenCalled();
  });

  test('un administrador puede eliminar su cuenta si queda otro', async () => {
    const admin = new Analista('a1', 'Admin', new Correo('admin@example.com'), 'hash-real', 'administrador');
    const otro = new Analista('a2', 'Otro', new Correo('otro@example.com'), 'h', 'administrador');
    const analistaRepository = repositorioFalso(admin);
    jest.mocked(analistaRepository.listarTodos).mockResolvedValue([admin, otro]);

    await new EliminarCuenta(analistaRepository, hasherFalso(true)).ejecutar('a1', 'ClaveCorrecta123');

    expect(analistaRepository.eliminar).toHaveBeenCalledWith('a1');
  });
});
