import { clasificar, clasificarYOrdenar } from '../../../../src/domain/services/classification/ClasificadorDeRiesgoGenerico';
import { CriterioDeClasificacionValue } from '../../../../src/domain/shared/value-objects/CriterioDeClasificacion';
import { RegistroDatasetGenerico } from '../../../../src/domain/entities/RegistroDatasetGenerico';

describe('ClasificadorDeRiesgoGenerico', () => {
  test('lee el valor de la columna configurada como criterio y delega en CriterioDeClasificacionValue', () => {
    const criterio = CriterioDeClasificacionValue.numerica('Puntaje', [
      { minimo: 8, etiqueta: 'Alto' },
      { minimo: 0, etiqueta: 'Bajo' }
    ]);
    const registro = new RegistroDatasetGenerico('r1', 'd1', 'analista-1', { Producto: 'Router', Puntaje: 9 });

    expect(clasificar(registro, criterio)).toBe('Alto');
  });

  test('ignora cualquier otra columna del registro, solo lee criterio.nombreColumna', () => {
    const criterio = CriterioDeClasificacionValue.ordinal('Prioridad', ['Baja', 'Alta']);
    const registro = new RegistroDatasetGenerico('r1', 'd1', 'analista-1', { Puntaje: 9.9, Prioridad: 'Baja' });

    expect(clasificar(registro, criterio)).toBe('Baja');
  });

  test('columna ausente en el registro se trata como valor vacío, no rompe', () => {
    const criterio = CriterioDeClasificacionValue.numerica('Puntaje', [{ minimo: 0, etiqueta: 'Bajo' }]);
    const registro = new RegistroDatasetGenerico('r1', 'd1', 'analista-1', { OtraColumna: 1 });

    expect(clasificar(registro, criterio)).toBe('Sin clasificar');
  });
});

describe('clasificarYOrdenar — RF-139 / RF-70 (camino genérico)', () => {
  const criterio = CriterioDeClasificacionValue.numerica('Puntaje', [
    { minimo: 0, etiqueta: 'Bajo' },
    { minimo: 4, etiqueta: 'Medio' },
    { minimo: 7, etiqueta: 'Alto' },
    { minimo: 9, etiqueta: 'Crítico' }
  ]);
  const filas = [
    { Id: 'a', Puntaje: 5, Impacto: 1 },
    { Id: 'b', Puntaje: 9.5, Impacto: 2 },
    { Id: 'c', Puntaje: '', Impacto: 9 },
    { Id: 'd', Puntaje: 5, Impacto: 3 },
    { Id: 'e', Puntaje: -1, Impacto: 0 },
    { Id: 'f', Puntaje: '7', Impacto: null }
  ];

  test('cuenta cada nivel de mayor a menor y deja aparte las filas sin clasificar', () => {
    const resultado = clasificarYOrdenar(filas, criterio);

    expect(resultado.niveles).toEqual([
      { etiqueta: 'Crítico', desde: 9, cantidad: 1 },
      { etiqueta: 'Alto', desde: 7, cantidad: 1 },
      { etiqueta: 'Medio', desde: 4, cantidad: 2 },
      { etiqueta: 'Bajo', desde: 0, cantidad: 0 }
    ]);
    // La vacía y la que queda debajo del primer corte.
    expect(resultado.sinClasificar).toBe(2);
    expect(resultado.total).toBe(6);
  });

  test('ordena de mayor a menor; sin desempate, los empates conservan el orden original', () => {
    const { ranking } = clasificarYOrdenar(filas, criterio);

    expect(ranking.map((puesto) => puesto.valores.Id)).toEqual(['b', 'f', 'a', 'd', 'e']);
    expect(ranking[0]).toMatchObject({ puesto: 1, fila: 2, valor: 9.5, nivel: 'Crítico', valorDesempate: null });
    expect(ranking[4].nivel).toBe('Sin clasificar');
  });

  test('con columna de desempate, el empate se resuelve por ella de mayor a menor', () => {
    const { ranking } = clasificarYOrdenar(filas, criterio, 'Impacto');

    expect(ranking.map((puesto) => puesto.valores.Id)).toEqual(['b', 'f', 'd', 'a', 'e']);
    expect(ranking[2].valorDesempate).toBe(3);
  });

  test('una fila sin valor de desempate va detrás de las que lo tienen', () => {
    const { ranking } = clasificarYOrdenar(
      [
        { Id: 'x', Puntaje: 5, Impacto: null },
        { Id: 'y', Puntaje: 5, Impacto: 1 }
      ],
      criterio,
      'Impacto'
    );

    expect(ranking.map((puesto) => puesto.valores.Id)).toEqual(['y', 'x']);
  });
});
