import {
  evaluarAptitud,
  registrosCompletos,
  MENSAJE_CLASIFICACION_NO_DISPONIBLE
} from '../../../../src/domain/services/prediction/AptitudParaPrediccion';

const COLUMNAS = ['ventas', 'precio', 'publicidad', 'region'];
const FILAS = [
  { ventas: 10, precio: 5, publicidad: 1, region: 'Norte' },
  { ventas: 12, precio: 4, publicidad: 2, region: 'Sur' },
  { ventas: 15, precio: 3, publicidad: 2, region: 'Norte' },
  { ventas: 18, precio: 2, publicidad: 4, region: 'Sur' },
  { ventas: 21, precio: 1, publicidad: 3, region: 'Norte' },
  { ventas: '', precio: 1, publicidad: 5, region: 'Sur' }
];

describe('M-16 — aptitud (RF-124), variables (RF-125) y tipo de problema (RF-126)', () => {
  test('objetivo numérica: regresión, predictoras ordenadas por |r| y las condiciones del material', () => {
    const aptitud = evaluarAptitud(COLUMNAS, FILAS, 'ventas');

    expect(aptitud.tipoDeProblema).toBe('regresion');
    expect(aptitud.mensajeNoDisponible).toBeNull();
    expect(aptitud.predictoras.map((p) => p.nombre)).toEqual(['precio', 'publicidad']);
    expect(Math.abs(aptitud.predictoras[0].r!)).toBeGreaterThan(Math.abs(aptitud.predictoras[1].r!));
    expect(aptitud.predictoras[0].n).toBe(5);
    expect(aptitud.condiciones.every((condicion) => condicion.cumple)).toBe(true);
    // n = 5 < 30: se advierte que la muestra es pequeña.
    expect(aptitud.avisos.some((aviso) => aviso.includes('La muestra es pequeña: n = 5'))).toBe(true);
  });

  test('Caso C: objetivo categórica → «Clasificación no disponible», sin predictoras', () => {
    const filas = Array.from({ length: 12 }, (_, i) => ({ ventas: i, precio: i * 2, publicidad: i % 3, region: i % 2 ? 'Norte' : 'Sur' }));
    const aptitud = evaluarAptitud(COLUMNAS, filas, 'region');

    expect(aptitud.tipoDeProblema).toBe('clasificacion');
    expect(aptitud.mensajeNoDisponible).toBe(MENSAJE_CLASIFICACION_NO_DISPONIBLE);
    expect(aptitud.predictoras).toEqual([]);
  });

  test('solo registros completos: se descartan las filas con algún vacío en las columnas elegidas', () => {
    const { y, x, descartados } = registrosCompletos(FILAS, 'ventas', ['precio']);
    expect(y).toHaveLength(5);
    expect(x[0]).toEqual([5]);
    expect(descartados).toBe(1);
  });

  test('sin registros suficientes no cumple n ≥ p + 2', () => {
    const aptitud = evaluarAptitud(COLUMNAS, FILAS.slice(0, 3), 'ventas');
    expect(aptitud.condiciones[2].cumple).toBe(false);
  });
});
