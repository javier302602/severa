import { ListarAnalistasUseCase } from '../../ports/in/module_gestion_usuarios/ListarAnalistasUseCase';
import { AnalistaListado, DirectorioDeAnalistas } from '../../ports/out/persistencia/repositorios/DirectorioDeAnalistas';

const LARGO_MAXIMO_DE_BUSQUEDA = 200;

export class ListarAnalistas implements ListarAnalistasUseCase {
  constructor(private readonly directorio: DirectorioDeAnalistas) {}

  ejecutar(busqueda?: string): Promise<AnalistaListado[]> {
    return this.directorio.listar(busqueda?.trim().slice(0, LARGO_MAXIMO_DE_BUSQUEDA));
  }
}
