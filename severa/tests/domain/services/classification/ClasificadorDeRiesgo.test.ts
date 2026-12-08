import { clasificar } from '../../../../src/domain/services/classification/ClasificadorDeRiesgo';
import { CvssScore } from '../../../../src/domain/shared/value-objects/CvssScore';
import { EscalaDeClasificacion } from '../../../../src/domain/shared/value-objects/EscalaDeClasificacion';

describe('ClasificadorDeRiesgo', () => {
  test.each([
    [0.0, 'Bajo'],
    [0.1, 'Bajo'],
    [3.9, 'Bajo'],
    [4.0, 'Moderado'],
    [6.9, 'Moderado'],
    [7.0, 'Alto'],
    [8.9, 'Alto'],
    [9.0, 'Crítico'],
    [10.0, 'Crítico']
  ])('con la escala CVSS clasifica %f como %s', (cvss, nivelEsperado) => {
    const resultado = clasificar(new CvssScore(cvss), EscalaDeClasificacion.CVSS);
    expect(resultado.valor).toBe(nivelEsperado);
  });

  test('clasifica con la escala que recibe: con "Crítico desde 8.5", un 8.5 es Crítico', () => {
    const escala = EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 });
    expect(clasificar(new CvssScore(8.5), escala).valor).toBe('Crítico');
    expect(clasificar(new CvssScore(8.4), escala).valor).toBe('Alto');
  });

  test('la escala es obligatoria: sin ella no compila (y no cae en CVSS en silencio)', () => {
    // @ts-expect-error -- sin escala, clasificar() no compila
    expect(() => clasificar(new CvssScore(5))).toThrow();
  });
});
