import {
  diferenciasEntreCargas,
  PROPORCION_MINIMA_DE_COLUMNAS_EN_COMUN,
  sugerirSerie
} from '../../../../src/domain/services/series-de-datasets/SeriesDeDatasets';

// RF-22 (M-03): reglas de las series de cargas.
describe('sugerirSerie', () => {
  const serie = (serieId: string, ...cargas: Array<[string, string[]]>) => ({
    serieId,
    nombre: cargas[0][0],
    cargas: cargas.map(([nombreArchivo, columnas]) => ({ nombreArchivo, columnas }))
  });

  test('el umbral de columnas es la mitad', () => {
    expect(PROPORCION_MINIMA_DE_COLUMNAS_EN_COMUN).toBe(0.5);
  });

  test('mismo nombre sin importar extensión, mayúsculas ni espacios', () => {
    const sugerencia = sugerirSerie({ nombreArchivo: ' VENTAS.xlsx ', columnas: ['A'] }, [serie('s1', ['ventas.csv', ['Z']])]);
    expect(sugerencia).toEqual({ serieId: 's1', nombre: 'ventas.csv', motivo: 'mismo nombre de archivo («ventas.csv»), 0 de 1 columnas en común' });
  });

  test('justo la mitad de las columnas califica; menos, no', () => {
    const series = [serie('s1', ['a.csv', ['W', 'X', 'Y', 'Z']])];
    expect(sugerirSerie({ nombreArchivo: 'b.csv', columnas: ['w', ' x ', 'P', 'Q'] }, series)?.motivo).toBe('2 de 4 columnas en común con «a.csv»');
    expect(sugerirSerie({ nombreArchivo: 'b.csv', columnas: ['W', 'P', 'Q', 'R'] }, series)).toBeNull();
  });

  test('la proporción se toma sobre la carga más ancha: 2 columnas no se parecen a 40 solo porque están', () => {
    const ancha = Array.from({ length: 40 }, (_, i) => `C${i}`);
    expect(sugerirSerie({ nombreArchivo: 'chico.csv', columnas: ['C0', 'C1'] }, [serie('s1', ['grande.csv', ancha])])).toBeNull();
  });

  test('el mismo nombre gana sobre más columnas en común; entre parecidos por columnas, gana el de más columnas', () => {
    const porNombre = serie('nombre', ['ventas.csv', ['P']]);
    const porColumnas = serie('columnas', ['otro.csv', ['A', 'B', 'C']]);
    const algoParecido = serie('algo', ['tercero.csv', ['A', 'B', 'X', 'Y']]);

    expect(sugerirSerie({ nombreArchivo: 'ventas.csv', columnas: ['A', 'B', 'C'] }, [porColumnas, porNombre])?.serieId).toBe('nombre');
    expect(sugerirSerie({ nombreArchivo: 'nuevo.csv', columnas: ['A', 'B', 'C'] }, [algoParecido, porColumnas])?.serieId).toBe('columnas');
  });

  test('compara con todas las cargas de la serie y, ante un empate, gana la primera que recibe', () => {
    const vieja = serie('vieja', ['enero.csv', ['A', 'B']], ['febrero.csv', ['A', 'B', 'C', 'D']]);
    const reciente = serie('reciente', ['marzo.csv', ['C', 'D', 'E', 'F']]);

    expect(sugerirSerie({ nombreArchivo: 'abril.csv', columnas: ['C', 'D', 'E', 'F'] }, [reciente, vieja])?.serieId).toBe('reciente');
    expect(sugerirSerie({ nombreArchivo: 'abril.csv', columnas: ['A', 'B', 'C', 'D'] }, [reciente, vieja])?.motivo).toBe(
      '4 de 4 columnas en común con «febrero.csv»'
    );
    const gemela = serie('gemela', ['otra-marzo.csv', ['C', 'D', 'E', 'F']]);
    expect(sugerirSerie({ nombreArchivo: 'abril.csv', columnas: ['C', 'D', 'E', 'F'] }, [gemela, reciente])?.serieId).toBe('gemela');
  });

  test('sin series o con series vacías, no hay sugerencia', () => {
    expect(sugerirSerie({ nombreArchivo: 'a.csv', columnas: ['A'] }, [])).toBeNull();
    expect(sugerirSerie({ nombreArchivo: 'a.csv', columnas: ['A'] }, [{ serieId: 's', nombre: 'a.csv', cargas: [] }])).toBeNull();
  });
});

describe('diferenciasEntreCargas', () => {
  test('filas, columnas agregadas y quitadas con su nombre exacto, y contenido según el hash', () => {
    expect(
      diferenciasEntreCargas(
        { columnas: ['Fecha', 'Ventas', 'Vendedor'], totalFilas: 40, hashOriginalSha256: 'aaa' },
        { columnas: ['Fecha', 'Ventas', 'Canal', 'Región'], totalFilas: 50, hashOriginalSha256: 'bbb' }
      )
    ).toEqual({ diferenciaDeFilas: 10, columnasAgregadas: ['Canal', 'Región'], columnasQuitadas: ['Vendedor'], contenido: 'distinto' });
  });

  test('mismo hash: contenido idéntico', () => {
    const carga = { columnas: ['A'], totalFilas: 3, hashOriginalSha256: 'mismo' };
    expect(diferenciasEntreCargas(carga, carga)).toEqual({ diferenciaDeFilas: 0, columnasAgregadas: [], columnasQuitadas: [], contenido: 'identico' });
  });

  test('sin hash en alguna (carga anterior a RF-135) o sin cantidad de filas: no se inventa', () => {
    expect(
      diferenciasEntreCargas({ columnas: ['A'], totalFilas: null, hashOriginalSha256: null }, { columnas: ['A'], totalFilas: 3, hashOriginalSha256: 'x' })
    ).toMatchObject({ diferenciaDeFilas: null, contenido: 'sin_hash' });
  });
});
