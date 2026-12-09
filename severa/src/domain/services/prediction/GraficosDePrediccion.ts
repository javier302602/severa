import { PuntoDispersion } from '../graphs/GeometriaDeGraficos';
import { ModeloAjustado, predecir } from './ModelosDeRegresion';

// Secciones 6 y 7 del material académico: el diagrama de dispersión con la
// curva ajustada (solo con una predictora) y los residuos estandarizados
// frente a los valores ajustados, con la línea en 0 [F1].
const PUNTOS_DE_CURVA = 60;

export interface DatosDeGraficosDePrediccion {
  // null con más de una predictora: no hay una curva que dibujar.
  dispersion: { puntos: PuntoDispersion[]; curva: PuntoDispersion[] } | null;
  residuos: PuntoDispersion[];
}

export function datosDeGraficosDePrediccion(modelo: ModeloAjustado, x: number[][], y: number[]): DatosDeGraficosDePrediccion {
  const residuos = modelo.ajustadosLinealizados
    .map((ajustado, i) => ({ x: ajustado, y: modelo.residuosEstandarizados[i] }))
    .filter((punto): punto is PuntoDispersion => punto.y !== null);
  if (modelo.predictoras.length !== 1) return { dispersion: null, residuos };

  const { minimo, maximo } = modelo.rangos[0];
  const curva = Array.from({ length: PUNTOS_DE_CURVA }, (_, i) => {
    const valor = minimo + ((maximo - minimo) * i) / (PUNTOS_DE_CURVA - 1);
    return { x: valor, y: predecir(modelo, [valor]) };
  });
  return { dispersion: { puntos: x.map((fila, i) => ({ x: fila[0], y: y[i] })), curva }, residuos };
}
