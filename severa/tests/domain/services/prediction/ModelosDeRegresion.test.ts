import {
  ajustarModelo,
  compararModelos,
  predecir,
  valoresFueraDeRango,
  ModeloAjustado,
  ResultadoDeModelo
} from '../../../../src/domain/services/prediction/ModelosDeRegresion';
import { pValorF, pValorT } from '../../../../src/domain/services/prediction/DistribucionesTyF';

// Material académico M-16, sección 9: resultados esperados con tolerancia ±0,001.
const TOLERANCIA = 0.001;
function cerca(real: number, esperado: number): void {
  expect(Math.abs(real - esperado)).toBeLessThanOrEqual(TOLERANCIA);
}

function ajustado(resultado: ResultadoDeModelo): ModeloAjustado {
  if (!resultado.aplicable) throw new Error(`no aplicable: ${resultado.motivo}`);
  return resultado;
}

describe('M-16 — Caso A [F2, Ej. 36]: una predictora, cinco modelos', () => {
  const X = [1, 1.6, 2, 2.5, 3, 3.5].map((x) => [x]);
  const Y = [1, 2, 2.5, 3, 3.5, 4];
  const comparacion = compararModelos(X, Y, 'Y', ['X']);
  const modelo = (tipo: string) => ajustado(comparacion.modelos.find((m) => m.tipo === tipo)!);

  test('r de Pearson = 0,9928', () => {
    cerca(comparacion.correlacion!, 0.9928);
  });

  test.each([
    ['lineal', [0.0252, 1.1654], 0.9856, 0.9819, 0.014],
    ['logaritmico', [0.927, 2.3557], 0.9944, 0.993, 0.0054],
    ['exponencial', [0.7594, 1.6729], 0.8946, 0.8683, 0.1185],
    ['potencial', [1.0959, 1.0828], 0.9782, 0.9727, 0.0249],
    ['parabolico', [-0.7326, 1.9439, -0.1723], 0.9977, 0.9962, 0.0022]
  ])('%s: coeficientes, R², R² ajustado y ECM en la escala de Y', (tipo, coeficientes, r2, r2Ajustado, ecm) => {
    const m = modelo(tipo);
    expect(m.coeficientes).toHaveLength(coeficientes.length);
    m.coeficientes.forEach((coeficiente, i) => cerca(coeficiente.valor, coeficientes[i]));
    cerca(m.r2, r2);
    cerca(m.r2Ajustado, r2Ajustado);
    cerca(m.ecm, ecm);
  });

  test('sugiere el de mayor R² ajustado (parabólico) y la tabla trae los cinco modelos', () => {
    expect(comparacion.modelos.map((m) => m.tipo)).toEqual(['lineal', 'logaritmico', 'exponencial', 'potencial', 'parabolico']);
    expect(comparacion.sugerido).toBe('parabolico');
  });

  test('predicción lineal: X = 2,2 da Ŷ = 2,589 dentro del rango; X = 10 es extrapolación', () => {
    const lineal = modelo('lineal');
    cerca(predecir(lineal, [2.2]), 2.589);
    expect(valoresFueraDeRango(lineal, [2.2])).toEqual([]);
    expect(valoresFueraDeRango(lineal, [10])).toEqual([{ predictora: 'X', valor: 10, minimo: 1, maximo: 3.5 }]);
  });

  test('el exponencial predice en la escala original (deshace el ln)', () => {
    const exponencial = modelo('exponencial');
    cerca(predecir(exponencial, [2]), 0.7594 * 1.6729 ** 2);
  });

  test('t, p y F son los de summary(lm): p = 2·P(T > |t|) con n − p grados, F con (p − 1, n − p)', () => {
    const lineal = modelo('lineal');
    const pendiente = lineal.coeficientes[1];
    cerca(pendiente.t, pendiente.estimacionLinealizada / pendiente.errorEstandar);
    expect(pendiente.p).toBeCloseTo(pValorT(pendiente.t, 4), 12);
    // En la simple, F = t² de la pendiente y comparten p-valor.
    cerca(lineal.f, pendiente.t ** 2);
    cerca(lineal.pF, pendiente.p);
    expect(lineal.residuosEstandarizados).toHaveLength(6);
  });
});

describe('M-16 — Caso B [F2, Ej. 37]: regresión múltiple', () => {
  const Y = [7, 10, 12, 13, 15, 14, 19, 20, 21];
  const X1 = [4, 5, 8, 8.6, 11, 10, 12, 14, 13];
  const X2 = [9, 4, 2, 1.6, 0.4, 0.8, 0.2, 0.1, 0];
  const comparacion = compararModelos(
    X1.map((x1, i) => [x1, X2[i]]),
    Y,
    'Y',
    ['X1', 'X2']
  );

  test('A = 1,6418; B1 = 1,3510; B2 = 0,0319; R² = 0,9373; R² ajustado = 0,9165; ECM = 1,2407', () => {
    expect(comparacion.modelos.map((m) => m.tipo)).toEqual(['multiple']);
    const m = ajustado(comparacion.modelos[0]);
    [1.6418, 1.351, 0.0319].forEach((esperado, i) => cerca(m.coeficientes[i].valor, esperado));
    expect(m.coeficientes.map((c) => c.nombre)).toEqual(['A', 'B1', 'B2']);
    cerca(m.r2, 0.9373);
    cerca(m.r2Ajustado, 0.9165);
    cerca(m.ecm, 1.2407);
    expect(comparacion.sugerido).toBe('multiple');
  });
});

describe('M-16 — Caso C: restricciones de signo', () => {
  test('un exponencial con algún Y ≤ 0 responde «No aplicable» con su motivo', () => {
    const resultado = ajustarModelo('exponencial', [[1], [2], [3], [4]], [0, 2, 3, 5], 'Y', ['X']);
    expect(resultado).toMatchObject({ aplicable: false, motivo: 'requiere Y > 0 y «Y» tiene valores menores o iguales a 0' });
  });

  test('logarítmico y potencial con X ≤ 0 no son aplicables; el resto se sigue ofreciendo', () => {
    const comparacion = compararModelos([[0], [1], [2], [3], [4]], [1, 2, 3, 5, 4], 'Y', ['X']);
    const aplicables = comparacion.modelos.filter((m) => m.aplicable).map((m) => m.tipo);
    expect(aplicables).toEqual(['lineal', 'exponencial', 'parabolico']);
  });

  test('con menos de p + 2 registros completos el modelo no es aplicable', () => {
    const resultado = ajustarModelo('parabolico', [[1], [2], [3], [4]], [1, 4, 9, 15], 'Y', ['X']);
    expect(resultado).toMatchObject({ aplicable: false, motivo: 'hacen falta al menos 5 registros completos (n >= p + 2) y hay 4' });
  });
});

describe('distribuciones t y F (valores de tabla)', () => {
  test('t de 10 grados: |t| = 2,228139 deja 0,05 en las dos colas', () => {
    expect(pValorT(2.228139, 10)).toBeCloseTo(0.05, 5);
  });
  test('F(2, 6) = 5,143253 deja 0,05 en la cola superior', () => {
    expect(pValorF(5.143253, 2, 6)).toBeCloseTo(0.05, 5);
  });
});
