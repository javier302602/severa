import { AnalistaRepository } from '../../ports/out/persistencia/repositorios/AnalistaRepository';

// RF-04: cuántos administradores hay (pocas cuentas: se recorre la lista).
export async function contarAdministradores(analistaRepository: AnalistaRepository): Promise<number> {
  return (await analistaRepository.listarTodos()).filter((analista) => analista.rol === 'administrador').length;
}
