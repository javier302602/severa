import { RegistroDatasetGenerico } from '../../entities/RegistroDatasetGenerico';
import { CriterioDeClasificacionValue } from '../../shared/value-objects/CriterioDeClasificacion';

// RF-139: contraparte genérica de ClasificadorDeRiesgo.ts (CVSS) — vive aparte
// a propósito, no lo reemplaza. Lee el valor de la columna elegida por el
// analista (criterio.nombreColumna) desde RegistroDatasetGenerico.valores y
// delega la clasificación en el propio CriterioDeClasificacionValue.
export function clasificar(registro: RegistroDatasetGenerico, criterio: CriterioDeClasificacionValue): string {
  const valor = registro.valores[criterio.nombreColumna];
  return criterio.clasificar(valor);
}

export interface NivelConConteo {
  etiqueta: string;
  desde: number;
  cantidad: number;
}

export interface PuestoDelRanking {
  puesto: number;
  // Número de fila en el dataset (1 = primera), para ubicarla.
  fila: number;
  valor: number;
  nivel: string;
  valorDesempate: number | null;
  valores: Record<string, unknown>;
}

export interface ClasificacionDelDataset {
  // De mayor a menor, como el criterio guarda los umbrales.
  niveles: NivelConConteo[];
  sinClasificar: number;
  total: number;
  ranking: PuestoDelRanking[];
}

function comoNumero(valor: unknown): number | null {
  if (valor === null || valor === undefined || (typeof valor === 'string' && valor.trim() === '')) return null;
  const numero = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

// RF-139 + RF-69/70 (camino genérico): cuenta las filas de cada nivel de la
// escala del analista y las ordena por la columna de clasificación, de mayor a
// menor. Los empates se resuelven por la columna de desempate (también de
// mayor a menor; sin número va después) y, si no hay o sigue el empate, por el
// orden original de las filas. Las filas sin número en la columna no entran
// al ranking y cuentan como "Sin clasificar". Solo criterios numéricos: el
// ponderado 70/30 es del catálogo de vulnerabilidades, no de acá.
export function clasificarYOrdenar(
  filas: Record<string, unknown>[],
  criterio: CriterioDeClasificacionValue,
  columnaDesempate?: string
): ClasificacionDelDataset {
  const umbrales = criterio.umbrales ?? [];
  const conteo = new Map(umbrales.map((umbral) => [umbral.etiqueta, 0]));
  let sinClasificar = 0;
  const conValor: PuestoDelRanking[] = [];

  filas.forEach((valores, indice) => {
    const nivel = criterio.clasificar(valores[criterio.nombreColumna]);
    if (conteo.has(nivel)) conteo.set(nivel, conteo.get(nivel)! + 1);
    else sinClasificar++;
    const valor = comoNumero(valores[criterio.nombreColumna]);
    if (valor === null) return;
    conValor.push({
      puesto: 0,
      fila: indice + 1,
      valor,
      nivel,
      valorDesempate: columnaDesempate ? comoNumero(valores[columnaDesempate]) : null,
      valores
    });
  });

  conValor.sort((a, b) => {
    if (b.valor !== a.valor) return b.valor - a.valor;
    if (a.valorDesempate !== b.valorDesempate) {
      if (a.valorDesempate === null) return 1;
      if (b.valorDesempate === null) return -1;
      return b.valorDesempate - a.valorDesempate;
    }
    return a.fila - b.fila;
  });

  return {
    niveles: umbrales.map((umbral) => ({ etiqueta: umbral.etiqueta, desde: umbral.minimo, cantidad: conteo.get(umbral.etiqueta)! })),
    sinClasificar,
    total: filas.length,
    ranking: conValor.map((puesto, indice) => ({ ...puesto, puesto: indice + 1 }))
  };
}
