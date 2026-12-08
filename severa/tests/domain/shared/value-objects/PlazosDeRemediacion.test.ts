import { PlazosDeRemediacion, PLAZO_MAXIMO_EN_DIAS } from '../../../../src/domain/shared/value-objects/PlazosDeRemediacion';
import { PlazosDeRemediacionInvalidosError } from '../../../../src/domain/errors/PlazosDeRemediacionInvalidosError';

// RF-71 / RF-76 / RF-100 (Paso 2, tanda f): plazos de remediación por nivel.
describe('PlazosDeRemediacion', () => {
  test('los recomendados son 7 / 30 / 90 / 180 días', () => {
    expect(PlazosDeRemediacion.RECOMENDADOS.dias).toEqual({ Crítico: 7, Alto: 30, Moderado: 90, Bajo: 180 });
    expect(PlazosDeRemediacion.RECOMENDADOS.sonLosRecomendados).toBe(true);
    expect(PlazosDeRemediacion.RECOMENDADOS.describir()).toBe(
      'Plazos recomendados (por defecto): Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días'
    );
  });

  test('unos propios válidos se nombran como propios; iguales a los recomendados, como recomendados', () => {
    const propios = PlazosDeRemediacion.personalizados({ Crítico: 1, Alto: 15, Moderado: 15, Bajo: 120 });
    expect(propios.diasPara('Crítico')).toBe(1);
    expect(propios.sonLosRecomendados).toBe(false);
    expect(propios.describir()).toBe('Plazos propios: Crítico 1 día, Alto 15 días, Moderado 15 días, Bajo 120 días');

    expect(PlazosDeRemediacion.personalizados({ Crítico: 7, Alto: 30, Moderado: 90, Bajo: 180 }).sonLosRecomendados).toBe(true);
  });

  test('un nivel más grave puede tener el mismo plazo que uno menos grave', () => {
    expect(() => PlazosDeRemediacion.personalizados({ Crítico: 30, Alto: 30, Moderado: 30, Bajo: 30 })).not.toThrow();
  });

  test.each([
    [{ Crítico: 0, Alto: 30, Moderado: 90, Bajo: 180 }, 'El plazo de Crítico tiene que ser una cantidad entera de días, mayor que 0.'],
    [{ Crítico: -7, Alto: 30, Moderado: 90, Bajo: 180 }, 'El plazo de Crítico tiene que ser una cantidad entera de días, mayor que 0.'],
    [{ Crítico: 7, Alto: 30.5, Moderado: 90, Bajo: 180 }, 'El plazo de Alto tiene que ser una cantidad entera de días, mayor que 0.'],
    [{ Crítico: 7, Alto: 30, Moderado: NaN, Bajo: 180 }, 'Indicá en cuántos días hay que remediar una vulnerabilidad de nivel Moderado.'],
    [{ Crítico: 7, Alto: 30, Moderado: 90, Bajo: PLAZO_MAXIMO_EN_DIAS + 1 }, 'El plazo de Bajo puede ser como máximo de 3650 días.']
  ])('rechaza días no enteros, no positivos o desmedidos: %j', (dias, mensaje) => {
    expect(() => PlazosDeRemediacion.personalizados(dias)).toThrow(new PlazosDeRemediacionInvalidosError(mensaje));
  });

  test.each([
    [{ Crítico: 40, Alto: 30, Moderado: 90, Bajo: 180 }, 'El plazo de Crítico (40 días) no puede ser más largo que el de Alto (30 días)'],
    [{ Crítico: 7, Alto: 100, Moderado: 90, Bajo: 180 }, 'El plazo de Alto (100 días) no puede ser más largo que el de Moderado (90 días)'],
    [{ Crítico: 7, Alto: 30, Moderado: 200, Bajo: 180 }, 'El plazo de Moderado (200 días) no puede ser más largo que el de Bajo (180 días)']
  ])('rechaza que un nivel más grave tenga un plazo más largo que uno menos grave: %j', (dias, mensaje) => {
    expect(() => PlazosDeRemediacion.personalizados(dias)).toThrow(mensaje);
  });

  test('faltan niveles: lo dice', () => {
    expect(() => PlazosDeRemediacion.personalizados({ Crítico: 7, Alto: 30, Moderado: 90 } as never)).toThrow(
      'Indicá en cuántos días hay que remediar una vulnerabilidad de nivel Bajo.'
    );
  });
});
