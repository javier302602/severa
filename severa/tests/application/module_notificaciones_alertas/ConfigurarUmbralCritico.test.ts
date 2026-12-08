import { ConfigurarUmbralCritico } from '../../../src/application/usecases/module_notificaciones_alertas/ConfigurarUmbralCritico';
import { AnalistaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import { VariableDeConsultaInvalidaError } from '../../../src/domain/errors/VariableDeConsultaInvalidaError';
import { EscalaDeClasificacionRepositoryEnMemoria } from '../../dobles/EscalaDeClasificacionRepositoryEnMemoria';
import { EscalaDeClasificacion } from '../../../src/domain/shared/value-objects/EscalaDeClasificacion';

function analistaRepositoryFalso(): AnalistaRepository {
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    buscarPorCorreo: jest.fn().mockResolvedValue(null),
    buscarPorId: jest.fn().mockResolvedValue(null),
    eliminar: jest.fn().mockResolvedValue(undefined),
    actualizarUmbralCritico: jest.fn().mockResolvedValue(undefined),
    obtenerUmbralCritico: jest.fn().mockResolvedValue(null),
    listarTodos: jest.fn().mockResolvedValue([])
  };
}

describe('ConfigurarUmbralCritico', () => {
  test('con variable numérica válida, persiste variable y valor', async () => {
    const analistaRepository = analistaRepositoryFalso();
    const usecase = new ConfigurarUmbralCritico(analistaRepository, new EscalaDeClasificacionRepositoryEnMemoria());

    await usecase.ejecutar('analista-1', 'diasParaParche', 30);

    expect(analistaRepository.actualizarUmbralCritico).toHaveBeenCalledWith('analista-1', 'diasParaParche', 30);
  });

  test('rechaza una variable que no es numérica válida (ej. severidad, que es categórica)', async () => {
    const analistaRepository = analistaRepositoryFalso();
    const usecase = new ConfigurarUmbralCritico(analistaRepository, new EscalaDeClasificacionRepositoryEnMemoria());

    await expect(usecase.ejecutar('analista-1', 'severidad', 5)).rejects.toThrow(VariableDeConsultaInvalidaError);
    expect(analistaRepository.actualizarUmbralCritico).not.toHaveBeenCalled();
  });

  test('rechaza un valor no finito (NaN)', async () => {
    const analistaRepository = analistaRepositoryFalso();
    const usecase = new ConfigurarUmbralCritico(analistaRepository, new EscalaDeClasificacionRepositoryEnMemoria());

    await expect(usecase.ejecutar('analista-1', 'cvssScore', NaN)).rejects.toThrow(VariableDeConsultaInvalidaError);
    expect(analistaRepository.actualizarUmbralCritico).not.toHaveBeenCalled();
  });

  test('quitar deja el umbral en null y consultar vuelve al corte de Crítico de la escala del analista', async () => {
    const analistaRepository = analistaRepositoryFalso();
    const escalas = new EscalaDeClasificacionRepositoryEnMemoria();
    await escalas.guardar('analista-1', EscalaDeClasificacion.personalizada({ moderado: 3, alto: 6, critico: 8.5 }));
    const usecase = new ConfigurarUmbralCritico(analistaRepository, escalas);

    await usecase.quitar('analista-1');

    expect(analistaRepository.actualizarUmbralCritico).toHaveBeenCalledWith('analista-1', null, null);
    expect(await usecase.consultar('analista-1')).toEqual({
      umbralPropio: null,
      corteDeLaEscala: 8.5,
      descripcion: 'según el corte de Crítico de tu escala: CVSS desde 8.5'
    });
  });

  test('consultar con umbral propio lo devuelve y lo describe', async () => {
    const analistaRepository = analistaRepositoryFalso();
    jest.mocked(analistaRepository.obtenerUmbralCritico).mockResolvedValue({ variable: 'diasParaParche', valor: 30 });
    const usecase = new ConfigurarUmbralCritico(analistaRepository, new EscalaDeClasificacionRepositoryEnMemoria());

    const vigente = await usecase.consultar('analista-1');

    expect(vigente.umbralPropio).toEqual({ variable: 'diasParaParche', valor: 30 });
    expect(vigente.corteDeLaEscala).toBe(9);
    expect(vigente.descripcion).toBe('según tu umbral de alerta: días para parche desde 30');
  });
});
