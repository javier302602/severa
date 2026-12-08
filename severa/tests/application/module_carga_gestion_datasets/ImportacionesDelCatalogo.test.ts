import {
  DeshacerImportaciones,
  ListarImportacionesDeshacibles
} from '../../../src/application/usecases/module_carga_gestion_datasets/ImportacionesDelCatalogo';
import { ImportarDataset } from '../../../src/application/usecases/module_carga_gestion_datasets/ImportarDataset';
import { VulnerabilidadRepository } from '../../../src/application/ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { ImportacionNoEncontradaError } from '../../../src/domain/errors/ImportacionNoEncontradaError';
import { Vulnerabilidad } from '../../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../src/domain/shared/value-objects/TipoAcceso';
import { ImportacionesDelCatalogoRepositoryEnMemoria } from '../../dobles/ImportacionesDelCatalogoRepositoryEnMemoria';

function vulnerabilidadRepositoryFalso(): VulnerabilidadRepository {
  return {
    guardar: jest.fn(),
    guardarLote: jest.fn().mockResolvedValue(undefined),
    contar: jest.fn(),
    listar: jest.fn(),
    buscarPorCve: jest.fn(),
    filtrarPorRangoCvss: jest.fn(),
    filtrarPorNivelDeRiesgo: jest.fn(),
    filtrarPorRango: jest.fn(),
    filtrarPorCategoria: jest.fn(),
    listarPorTipoAcceso: jest.fn(),
    listarPorTipoVulnerabilidad: jest.fn(),
    listarSoftwareDisponible: jest.fn(),
    listarPorSoftware: jest.fn(),
    actualizarEstado: jest.fn(),
    buscarConFiltros: jest.fn(),
    eliminarTodas: jest.fn()
  };
}

function lectura(cantidad: number) {
  return {
    importables: Array.from({ length: cantidad }, (_, i) => ({
      vulnerabilidad: new Vulnerabilidad(
        String(i),
        new IdentificadorCVE(`CVE-2024-${String(i + 1).padStart(5, '0')}`),
        new CvssScore(5),
        'desc',
        new TipoAccesoValue('Sí')
      ),
      fuente: 'excel' as const
    })),
    rechazadas: []
  };
}

describe('RF-22: importaciones del catálogo que se pueden deshacer', () => {
  let importaciones: ImportacionesDelCatalogoRepositoryEnMemoria;
  let importar: ImportarDataset;
  let vulnerabilidades: VulnerabilidadRepository;

  beforeEach(() => {
    importaciones = new ImportacionesDelCatalogoRepositoryEnMemoria();
    vulnerabilidades = vulnerabilidadRepositoryFalso();
    importar = new ImportarDataset(vulnerabilidades, importaciones);
  });

  async function importarConCambios(origen: string, agregadas: number, actualizadas = 0, analistaId = 'analista-1') {
    importaciones.cambiosDeLaProxima = { agregadas, actualizadas };
    return importar.ejecutar(lectura(1), analistaId, origen);
  }

  test('cada lote de la importación se guarda con el id de esa importación', async () => {
    await importar.ejecutar(lectura(2500), 'analista-1', 'grande.xlsx');

    const llamadas = (vulnerabilidades.guardarLote as jest.Mock).mock.calls;
    expect(llamadas).toHaveLength(3);
    expect(new Set(llamadas.map((llamada) => llamada[1]))).toEqual(new Set([1]));
  });

  test('el resumen dice cuántos CVE agregó y actualizó la importación', async () => {
    const resumen = await importarConCambios('a.xlsx', 4, 2);

    expect(resumen.cambiosEnElCatalogo).toEqual({ importacionId: 1, agregadas: 4, actualizadas: 2, descartadas: [] });
  });

  test('una importación que no cambió nada no queda entre las deshacibles', async () => {
    const resumen = await importarConCambios('igual.xlsx', 0, 0);

    expect(resumen.cambiosEnElCatalogo).toEqual({ importacionId: null, agregadas: 0, actualizadas: 0, descartadas: [] });
    expect((await new ListarImportacionesDeshacibles(importaciones).ejecutar('analista-1')).importaciones).toEqual([]);
  });

  test('con 3 deshacibles, la lista avisa cuál deja de poder deshacerse, y la cuarta importación la descarta', async () => {
    await importarConCambios('primera.xlsx', 1);
    await importarConCambios('segunda.xlsx', 1);
    const listar = new ListarImportacionesDeshacibles(importaciones);

    expect((await listar.ejecutar('analista-1')).alImportarSeDescarta).toBeNull();

    await importarConCambios('tercera.xlsx', 1);
    const antes = await listar.ejecutar('analista-1');
    expect(antes.maximo).toBe(3);
    expect(antes.importaciones.map((i) => i.origen)).toEqual(['tercera.xlsx', 'segunda.xlsx', 'primera.xlsx']);
    expect(antes.alImportarSeDescarta?.origen).toBe('primera.xlsx');

    const resumen = await importarConCambios('cuarta.xlsx', 1);
    expect(resumen.cambiosEnElCatalogo?.descartadas).toEqual([{ origen: 'primera.xlsx', fecha: expect.any(Date) }]);
    expect((await listar.ejecutar('analista-1')).importaciones.map((i) => i.origen)).toEqual([
      'cuarta.xlsx',
      'tercera.xlsx',
      'segunda.xlsx'
    ]);
  });

  test('la lista no muestra más de 3 aunque el registro tenga más (una importación que falló a mitad de camino no pasó por el recorte)', async () => {
    const repo = new ImportacionesDelCatalogoRepositoryEnMemoria();
    jest.spyOn(repo, 'listar').mockResolvedValue(
      [4, 3, 2, 1].map((id) => ({ id, origen: `i${id}`, fecha: new Date(), agregadas: 1, actualizadas: 0 }))
    );

    const resultado = await new ListarImportacionesDeshacibles(repo).ejecutar('analista-1');

    expect(resultado.importaciones.map((i) => i.id)).toEqual([4, 3, 2]);
    expect(resultado.alImportarSeDescarta?.id).toBe(2);
  });

  test('deshacer una importación deshace también las posteriores, de la más nueva a la más vieja', async () => {
    await importarConCambios('primera.xlsx', 1);
    const segunda = await importarConCambios('segunda.xlsx', 2, 1);
    await importarConCambios('tercera.xlsx', 3);

    const resultado = await new DeshacerImportaciones(importaciones).ejecutar(
      'analista-1',
      segunda.cambiosEnElCatalogo!.importacionId!
    );

    expect(resultado.deshechas.map((d) => d.origen)).toEqual(['tercera.xlsx', 'segunda.xlsx']);
    expect(resultado.deshechas[1]).toEqual(expect.objectContaining({ quitadas: 2, restauradas: 1 }));
    expect((await new ListarImportacionesDeshacibles(importaciones).ejecutar('analista-1')).importaciones.map((i) => i.origen)).toEqual([
      'primera.xlsx'
    ]);
  });

  test('un analista no puede deshacer una importación de otro', async () => {
    const ajena = await importarConCambios('ajena.xlsx', 1, 0, 'analista-2');

    await expect(
      new DeshacerImportaciones(importaciones).ejecutar('analista-1', ajena.cambiosEnElCatalogo!.importacionId!)
    ).rejects.toBeInstanceOf(ImportacionNoEncontradaError);
  });
});
