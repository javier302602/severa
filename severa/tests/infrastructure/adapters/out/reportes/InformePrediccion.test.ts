import PDFDocument from 'pdfkit';
import { recopilarDatosDeInformeDataset } from '../../../../../src/application/usecases/module_reportes_exportacion/RecopilarDatosDeInformeDataset';
import { ajustarComparacion, ajustarElegido } from '../../../../../src/application/usecases/module_prediccion_modelado/CasosDeUsoDePrediccion';
import { datosDeGraficosDePrediccion } from '../../../../../src/domain/services/prediction/GraficosDePrediccion';
import { DatosInformeDataset } from '../../../../../src/application/ports/out/reportes/GeneradorDeInformes';
import { construirContenidoInforme } from '../../../../../src/infrastructure/adapters/out/reportes/ContenidoInformeUniversalRF130';
import { renderizarInformeUniversal } from '../../../../../src/infrastructure/adapters/out/reportes/InformeUniversalRF130';
import { BloqueDeInforme, textoPlano } from '../../../../../src/infrastructure/adapters/out/reportes/BloquesDeInforme';
import { LIMITACIONES_DE_PREDICCION, MARCA_EXTRAPOLACION } from '../../../../../src/infrastructure/adapters/out/reportes/NarrativaDePrediccion';

// M-16, RF-129: secciones 15 y 16 del informe genérico, en los dos renderers
// (bloques para Word/HTML/LaTeX y PDF), con el Caso A del material académico.
const COLUMNAS = ['X', 'Y'];
const FILAS = [
  [1, 1],
  [1.6, 2],
  [2, 2.5],
  [2.5, 3],
  [3, 3.5],
  [3.5, 4]
].map(([x, y]) => ({ X: x, Y: y }));

function datosConPrediccion(): DatosInformeDataset {
  const sesion = { columnas: COLUMNAS, filas: FILAS };
  const eleccion = { objetivo: 'Y', predictoras: ['X'], modelo: 'lineal' as const };
  const comparacion = ajustarComparacion(sesion, eleccion);
  const modelo = ajustarElegido(sesion, eleccion);
  return {
    ...recopilarDatosDeInformeDataset(COLUMNAS, FILAS, 'Analista de Prueba'),
    prediccion: {
      objetivo: 'Y',
      predictoras: ['X'],
      n: comparacion.n,
      descartados: comparacion.descartados,
      modelo,
      comparacion: comparacion.modelos,
      sugerido: comparacion.sugerido,
      correlacion: comparacion.correlacion,
      predicciones: [
        { valores: [2.2], yEstimado: 2.589, extrapolacion: false },
        { valores: [10], yEstimado: 11.68, extrapolacion: true }
      ],
      graficos: datosDeGraficosDePrediccion(modelo, comparacion.x, comparacion.y)
    }
  };
}

function textoDeSeccion(bloques: BloqueDeInforme[], numero: number): string {
  const inicio = bloques.findIndex((b) => b.tipo === 'encabezado' && b.nivel === 1 && b.texto.startsWith(`${numero}. `));
  const fin = bloques.findIndex((b, i) => i > inicio && b.tipo === 'encabezado' && b.nivel === 1);
  return bloques
    .slice(inicio + 1, fin === -1 ? undefined : fin)
    .map((b) => {
      if (b.tipo === 'parrafo') return textoPlano(b.fragmentos);
      if (b.tipo === 'vineta') return b.texto;
      if (b.tipo === 'tabla') return [b.encabezados.join(' ; '), ...b.filas.map((f) => f.join(' ; '))].join('\n');
      if (b.tipo === 'figura') return `[figura] ${b.titulo}`;
      if (b.tipo === 'encabezado') return b.texto;
      return '';
    })
    .join('\n');
}

describe('Informe — secciones 15 y 16 con un modelo elegido (RF-129)', () => {
  test('bloques (Word/HTML/LaTeX): variables, método, ecuación, n, figuras, predicciones con extrapolación, métricas y limitaciones', async () => {
    const bloques = await construirContenidoInforme({ pipeline: 'generico', datos: datosConPrediccion() });
    const s15 = textoDeSeccion(bloques, 15);
    const s16 = textoDeSeccion(bloques, 16);

    expect(s15).toContain('Variable objetivo: «Y». Predictora(s): «X».');
    expect(s15).toContain('Método: Lineal simple (Y = A + B·X)');
    expect(s15).toContain('Ecuación estimada: Y = 0.0252 + 1.1654·X');
    expect(s15).toContain('Registros usados: n = 6 (se descartaron 0');
    expect(s15).toContain('[figura] Dispersión con la curva ajustada');
    expect(s15).toContain(`10.0000 ; 11.6800 ; ${MARCA_EXTRAPOLACION}`);
    expect(s15).toContain('2.2000 ; 2.5890 ; Dentro del rango observado');

    expect(s16).toContain('Tabla comparativa de modelos');
    expect(s16).toContain('Parabólico ; Y = -0.7326 + 1.9439·X - 0.1723·X²');
    expect(s16).toContain('Sugerido por el sistema (mayor R² ajustado): Parabólico. Elegido por el analista: Lineal simple.');
    expect(s16).toMatch(/R² ajustado ; 0\.9819/);
    expect(s16).toMatch(/ECM \(escala original de «Y»\) ; 0\.0140/);
    expect(s16).toContain('p-valor de F');
    expect(s16).toContain('[figura] Residuos estandarizados frente a valores ajustados');
    expect(s16).toContain('«X» explica el 98.6 % de la variabilidad de «Y»');
    LIMITACIONES_DE_PREDICCION.forEach((limitacion) => expect(s16).toContain(limitacion));
  });

  test('PDF: el mismo contenido llega al documento', async () => {
    const spy = jest.spyOn(PDFDocument.prototype, 'text');
    try {
      await renderizarInformeUniversal({ pipeline: 'generico', datos: datosConPrediccion() });
      const textos = spy.mock.calls.map((llamada) => llamada[0]).filter((t): t is string => typeof t === 'string').join('\n');
      expect(textos).toContain('Ecuación estimada: Y = 0.0252 + 1.1654·X');
      expect(textos).toContain(MARCA_EXTRAPOLACION);
      expect(textos).toContain('Tabla comparativa de modelos');
      expect(textos).toContain('Residuos estandarizados frente a valores ajustados');
      expect(textos).toContain(LIMITACIONES_DE_PREDICCION[0]);
    } finally {
      spy.mockRestore();
    }
  });
});
