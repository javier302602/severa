import { AnalistaListado } from '../../out/persistencia/repositorios/DirectorioDeAnalistas';

// RF-04: solo para administradores (lo exige la ruta con requiereRol).
export interface ListarAnalistasUseCase {
  ejecutar(busqueda?: string): Promise<AnalistaListado[]>;
}
