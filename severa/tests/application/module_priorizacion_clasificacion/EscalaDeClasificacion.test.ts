import {
  GuardarEscalaDeClasificacion,
  ObtenerEscalaDeClasificacion,
  RestablecerEscalaDeClasificacion
} from '../../../src/application/usecases/module_priorizacion_clasificacion/EscalaDeClasificacion';
import {
  GuardarEscalaDeClasificacionConAuditoria,
  RestablecerEscalaDeClasificacionConAuditoria
} from '../../../src/application/usecases/module_seguridad_auditoria/decoradores/EscalaDeClasificacionConAuditoria';
import { AuditoriaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { EscalaDeClasificacionInvalidaError } from '../../../src/domain/errors/EscalaDeClasificacionInvalidaError';
import { EscalaDeClasificacionRepositoryEnMemoria } from '../../dobles/EscalaDeClasificacionRepositoryEnMemoria';
import { PlazosDeRemediacionInvalidosError } from '../../../src/domain/errors/PlazosDeRemediacionInvalidosError';

function preparar() {
  const repositorio = new EscalaDeClasificacionRepositoryEnMemoria();
  const auditoria: jest.Mocked<AuditoriaRepository> = { registrar: jest.fn().mockResolvedValue(undefined), listar: jest.fn() };
  return {
    repositorio,
    auditoria,
    obtener: new ObtenerEscalaDeClasificacion(repositorio),
    guardar: new GuardarEscalaDeClasificacionConAuditoria(new GuardarEscalaDeClasificacion(repositorio), auditoria),
    restablecer: new RestablecerEscalaDeClasificacionConAuditoria(new RestablecerEscalaDeClasificacion(repositorio), auditoria)
  };
}

const PROPIA = { moderado: 4.0, alto: 7.0, critico: 8.5 };

describe('Escala de clasificación — RF-28 / RF-69 (Modo B)', () => {
  test('sin configurar, rige la escala CVSS', async () => {
    const { obtener } = preparar();

    const vigente = await obtener.ejecutar('analista-A');

    expect(vigente.personalizada).toBe(false);
    expect(vigente.escala.esCvss).toBe(true);
  });

  test('guardar una escala la deja vigente para ese analista y solo para él', async () => {
    const { obtener, guardar } = preparar();

    const resultado = await guardar.ejecutar('analista-A', PROPIA);

    expect(resultado).toMatchObject({ personalizada: true, huboCambio: true });
    expect((await obtener.ejecutar('analista-A')).escala.clasificar(8.5)).toBe('Crítico');
    expect((await obtener.ejecutar('analista-B')).escala.esCvss).toBe(true);
  });

  test('cambiar la escala se audita con la anterior y la nueva; repetirla igual, no', async () => {
    const { guardar, auditoria } = preparar();

    await guardar.ejecutar('analista-A', PROPIA);
    await guardar.ejecutar('analista-A', PROPIA);

    expect(auditoria.registrar).toHaveBeenCalledTimes(1);
    expect(auditoria.registrar).toHaveBeenCalledWith({
      usuario: 'analista-A',
      accion: 'ConfigurarEscalaDeClasificacion',
      detalle: 'Escala CVSS (por defecto) → Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 8.5'
    });
  });

  test('una escala inválida no se guarda ni se audita', async () => {
    const { guardar, repositorio, auditoria } = preparar();

    await expect(guardar.ejecutar('analista-A', { moderado: 7, alto: 4, critico: 9 })).rejects.toThrow(EscalaDeClasificacionInvalidaError);
    expect(repositorio.escalas.size).toBe(0);
    expect(auditoria.registrar).not.toHaveBeenCalled();
  });

  test('volver a la escala CVSS borra la personalizada y se audita; si ya regía CVSS, no hace nada', async () => {
    const { guardar, restablecer, repositorio, auditoria } = preparar();
    await guardar.ejecutar('analista-A', PROPIA);
    auditoria.registrar.mockClear();

    const resultado = await restablecer.ejecutar('analista-A');
    await restablecer.ejecutar('analista-A');

    expect(resultado).toMatchObject({ personalizada: false, huboCambio: true });
    expect(resultado.escala.esCvss).toBe(true);
    expect(repositorio.escalas.has('analista-A')).toBe(false);
    expect(auditoria.registrar).toHaveBeenCalledTimes(1);
    expect(auditoria.registrar.mock.calls[0][0].accion).toBe('RestablecerEscalaDeClasificacion');
  });

  test('guardar los mismos cortes que CVSS equivale a volver a la escala por defecto', async () => {
    const { guardar, repositorio } = preparar();
    await guardar.ejecutar('analista-A', PROPIA);

    const resultado = await guardar.ejecutar('analista-A', { moderado: 4, alto: 7, critico: 9 });

    expect(resultado).toMatchObject({ personalizada: false, huboCambio: true });
    expect(repositorio.escalas.has('analista-A')).toBe(false);
  });

  // RF-71 / RF-100 (tanda f): los plazos se guardan junto a los cortes.
  describe('plazos de remediación', () => {
    const CVSS = { moderado: 4, alto: 7, critico: 9 };
    const PLAZOS = { Crítico: 3, Alto: 15, Moderado: 60, Bajo: 120 };

    test('sin configurar rigen los recomendados', async () => {
      const { obtener } = preparar();

      const vigente = await obtener.ejecutar('analista-A');

      expect(vigente.plazosPropios).toBe(false);
      expect(vigente.plazos.dias).toEqual({ Crítico: 7, Alto: 30, Moderado: 90, Bajo: 180 });
    });

    test('se pueden guardar plazos propios con los cortes de CVSS: la escala sigue siendo la de CVSS', async () => {
      const { guardar, obtener } = preparar();

      const resultado = await guardar.ejecutar('analista-A', CVSS, PLAZOS);

      expect(resultado).toMatchObject({ personalizada: false, plazosPropios: true, huboCambio: true });
      const vigente = await obtener.ejecutar('analista-A');
      expect(vigente.escala.esCvss).toBe(true);
      expect(vigente.plazos.dias).toEqual(PLAZOS);
    });

    test('sin plazos en el pedido se conservan los que regían', async () => {
      const { guardar, obtener } = preparar();
      await guardar.ejecutar('analista-A', CVSS, PLAZOS);

      await guardar.ejecutar('analista-A', PROPIA);

      const vigente = await obtener.ejecutar('analista-A');
      expect(vigente.escala.cortes).toEqual(PROPIA);
      expect(vigente.plazos.dias).toEqual(PLAZOS);
    });

    test('plazos inválidos no se guardan ni se auditan', async () => {
      const { guardar, repositorio, auditoria } = preparar();

      await expect(guardar.ejecutar('analista-A', PROPIA, { Crítico: 40, Alto: 30, Moderado: 90, Bajo: 180 })).rejects.toThrow(
        PlazosDeRemediacionInvalidosError
      );
      expect(repositorio.escalas.size).toBe(0);
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });

    test('cambiar los plazos se audita con los anteriores y los nuevos (y solo eso, si los cortes no cambian)', async () => {
      const { guardar, auditoria } = preparar();

      await guardar.ejecutar('analista-A', CVSS, PLAZOS);

      expect(auditoria.registrar).toHaveBeenCalledWith({
        usuario: 'analista-A',
        accion: 'ConfigurarEscalaDeClasificacion',
        detalle:
          'Plazos recomendados (por defecto): Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días → ' +
          'Plazos propios: Crítico 3 días, Alto 15 días, Moderado 60 días, Bajo 120 días'
      });
    });

    test('"Volver a la escala CVSS" restaura también los plazos recomendados', async () => {
      const { guardar, restablecer, obtener, repositorio } = preparar();
      await guardar.ejecutar('analista-A', PROPIA, PLAZOS);

      const resultado = await restablecer.ejecutar('analista-A');

      expect(resultado).toMatchObject({ personalizada: false, plazosPropios: false, huboCambio: true });
      expect(repositorio.escalas.has('analista-A')).toBe(false);
      expect((await obtener.ejecutar('analista-A')).plazos.sonLosRecomendados).toBe(true);
    });

    test('con plazos propios y cortes de CVSS, "Volver a la escala CVSS" también tiene algo que restablecer', async () => {
      const { guardar, restablecer } = preparar();
      await guardar.ejecutar('analista-A', CVSS, PLAZOS);

      expect(await restablecer.ejecutar('analista-A')).toMatchObject({ huboCambio: true, plazosPropios: false });
    });

    test('volver a guardar los cortes de CVSS y los plazos recomendados borra la fila', async () => {
      const { guardar, repositorio } = preparar();
      await guardar.ejecutar('analista-A', PROPIA, PLAZOS);

      await guardar.ejecutar('analista-A', CVSS, { Crítico: 7, Alto: 30, Moderado: 90, Bajo: 180 });

      expect(repositorio.escalas.has('analista-A')).toBe(false);
    });
  });
});
