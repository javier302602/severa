import { ReiniciarDataset } from '../../../src/application/usecases/module_carga_gestion_datasets/ReiniciarDataset';
import { ImportacionesDelCatalogoRepositoryEnMemoria } from '../../dobles/ImportacionesDelCatalogoRepositoryEnMemoria';
import { VulnerabilidadRepository } from '../../../src/application/ports/out/persistencia/repositorios/VulnerabilidadRepository';

function repoFalso(eliminados: number): VulnerabilidadRepository {
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    guardarLote: jest.fn().mockResolvedValue(undefined),
    contar: jest.fn().mockResolvedValue(0),
    listar: jest.fn().mockResolvedValue([]),
    buscarPorCve: jest.fn().mockResolvedValue(null),
    filtrarPorRangoCvss: jest.fn().mockResolvedValue([]),
    filtrarPorNivelDeRiesgo: jest.fn().mockResolvedValue([]),
    filtrarPorRango: jest.fn(),
    filtrarPorCategoria: jest.fn(),
    listarPorTipoAcceso: jest.fn().mockResolvedValue([]),
    listarPorTipoVulnerabilidad: jest.fn().mockResolvedValue([]),
    listarSoftwareDisponible: jest.fn().mockResolvedValue([]),
    listarPorSoftware: jest.fn().mockResolvedValue([]),
    actualizarEstado: jest.fn().mockResolvedValue(undefined),
    buscarConFiltros: jest.fn().mockResolvedValue([]),
    eliminarTodas: jest.fn().mockResolvedValue(eliminados)
  };
}

describe('ReiniciarDataset', () => {
  let importaciones: ImportacionesDelCatalogoRepositoryEnMemoria;
  beforeEach(() => {
    importaciones = new ImportacionesDelCatalogoRepositoryEnMemoria();
  });

  test('delega en eliminarTodas() del repositorio y devuelve cuántos registros se eliminaron', async () => {
    const repo = repoFalso(150);
    const usecase = new ReiniciarDataset(repo, importaciones);

    const resultado = await usecase.ejecutar('analista-1');

    expect(repo.eliminarTodas).toHaveBeenCalledWith('analista-1');
    // RF-22: con el catálogo vacío no queda nada que deshacer.
    expect(importaciones.olvidadasDe).toEqual(['analista-1']);
    expect(resultado).toEqual({ eliminados: 150 });
  });

  test('con el catálogo ya vacío, devuelve eliminados: 0 sin romper', async () => {
    const usecase = new ReiniciarDataset(repoFalso(0), importaciones);

    const resultado = await usecase.ejecutar('analista-1');

    expect(resultado).toEqual({ eliminados: 0 });
  });
});
