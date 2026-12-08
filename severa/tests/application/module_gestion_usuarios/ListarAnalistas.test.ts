import { ListarAnalistas } from '../../../src/application/usecases/module_gestion_usuarios/ListarAnalistas';
import { DirectorioDeAnalistas } from '../../../src/application/ports/out/persistencia/repositorios/DirectorioDeAnalistas';

// RF-04: listado de cuentas para el administrador, con búsqueda.
describe('ListarAnalistas', () => {
  test('pasa la búsqueda sin espacios sobrantes y acotada de largo', async () => {
    const directorio: DirectorioDeAnalistas = { listar: jest.fn().mockResolvedValue([]) };

    await new ListarAnalistas(directorio).ejecutar('  ana  ');
    await new ListarAnalistas(directorio).ejecutar('x'.repeat(500));
    await new ListarAnalistas(directorio).ejecutar();

    expect(directorio.listar).toHaveBeenNthCalledWith(1, 'ana');
    expect(jest.mocked(directorio.listar).mock.calls[1][0]).toHaveLength(200);
    expect(directorio.listar).toHaveBeenNthCalledWith(3, undefined);
  });
});
