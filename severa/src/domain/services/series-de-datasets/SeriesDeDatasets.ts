// RF-22 (M-03): las cargas sucesivas de un mismo dataset forman una SERIE.
// Este módulo tiene las dos reglas de dominio de las series: qué serie
// sugerir para una carga nueva y en qué se diferencia una carga de la
// anterior de su serie. Ninguna de las dos decide nada por el analista:
// la sugerencia se confirma o se descarta, y las diferencias solo se muestran.

export interface CargaComparable {
  nombreArchivo: string;
  columnas: string[];
}

export interface SerieParaSugerir {
  serieId: string;
  nombre: string;
  cargas: CargaComparable[];
}

export interface SugerenciaDeSerie {
  serieId: string;
  nombre: string;
  // En palabras, para mostrarlo tal cual: por qué se sugiere esta serie.
  motivo: string;
}

// "Al menos la mitad de las columnas en común" (decisión de Angel): las
// columnas compartidas sobre las de la carga MÁS ancha de las dos, para que
// un archivo de 2 columnas no se parezca a uno de 40 solo porque las 2 están.
export const PROPORCION_MINIMA_DE_COLUMNAS_EN_COMUN = 0.5;

// El nombre sin extensión ni mayúsculas: "Abril.CSV" y "abril.xlsx" son el
// mismo dataset exportado de dos maneras.
function nombreNormalizado(nombreArchivo: string): string {
  const sinEspacios = nombreArchivo.trim().toLocaleLowerCase('es');
  const punto = sinEspacios.lastIndexOf('.');
  return punto > 0 ? sinEspacios.slice(0, punto) : sinEspacios;
}

function columnaNormalizada(columna: string): string {
  return columna.trim().toLocaleLowerCase('es');
}

function columnasEnComun(a: string[], b: string[]): number {
  const deB = new Set(b.map(columnaNormalizada));
  return new Set(a.map(columnaNormalizada).filter((columna) => deB.has(columna))).size;
}

interface Parecido {
  mismoNombre: boolean;
  enComun: number;
  deCuantas: number;
  proporcion: number;
  conCarga: string;
}

function parecido(nueva: CargaComparable, existente: CargaComparable): Parecido {
  const enComun = columnasEnComun(nueva.columnas, existente.columnas);
  const deCuantas = Math.max(new Set(nueva.columnas.map(columnaNormalizada)).size, new Set(existente.columnas.map(columnaNormalizada)).size);
  return {
    mismoNombre: nombreNormalizado(nueva.nombreArchivo) === nombreNormalizado(existente.nombreArchivo),
    enComun,
    deCuantas,
    proporcion: deCuantas === 0 ? 0 : enComun / deCuantas,
    conCarga: existente.nombreArchivo
  };
}

function califica(p: Parecido): boolean {
  return p.mismoNombre || p.proporcion >= PROPORCION_MINIMA_DE_COLUMNAS_EN_COMUN;
}

// El mismo nombre pesa más que cualquier proporción de columnas; entre dos
// del mismo tipo, más columnas en común.
function esMejor(a: Parecido, b: Parecido): boolean {
  if (a.mismoNombre !== b.mismoNombre) return a.mismoNombre;
  return a.proporcion > b.proporcion;
}

function motivo(p: Parecido): string {
  const columnas = `${p.enComun} de ${p.deCuantas} columnas en común`;
  return p.mismoNombre ? `mismo nombre de archivo («${p.conCarga}»), ${columnas}` : `${columnas} con «${p.conCarga}»`;
}

// La serie que más se parece a la carga nueva, o null si ninguna califica.
// `series` no debe incluir la serie propia de la carga nueva. Ante un empate
// gana la que viene primero: quien llama las pasa de la más reciente a la más
// vieja.
export function sugerirSerie(nueva: CargaComparable, series: SerieParaSugerir[]): SugerenciaDeSerie | null {
  let mejor: { serie: SerieParaSugerir; parecido: Parecido } | null = null;

  for (const serie of series) {
    for (const carga of serie.cargas) {
      const p = parecido(nueva, carga);
      if (califica(p) && (!mejor || esMejor(p, mejor.parecido))) {
        mejor = { serie, parecido: p };
      }
    }
  }

  return mejor ? { serieId: mejor.serie.serieId, nombre: mejor.serie.nombre, motivo: motivo(mejor.parecido) } : null;
}

export interface CargaParaComparar {
  columnas: string[];
  totalFilas: number | null;
  hashOriginalSha256: string | null;
}

// 'sin_hash': alguna de las dos se cargó antes de RF-135 (migración 013) y no
// hay forma honesta de saber si el archivo era el mismo.
export type ContenidoRespectoDeLaAnterior = 'identico' | 'distinto' | 'sin_hash';

export interface DiferenciasConLaCargaAnterior {
  // Filas de esta carga menos las de la anterior; null si falta alguno.
  diferenciaDeFilas: number | null;
  // Nombres exactos, en el orden de cada archivo.
  columnasAgregadas: string[];
  columnasQuitadas: string[];
  contenido: ContenidoRespectoDeLaAnterior;
}

export function diferenciasEntreCargas(anterior: CargaParaComparar, actual: CargaParaComparar): DiferenciasConLaCargaAnterior {
  const deLaAnterior = new Set(anterior.columnas);
  const deLaActual = new Set(actual.columnas);
  const contenido: ContenidoRespectoDeLaAnterior =
    anterior.hashOriginalSha256 === null || actual.hashOriginalSha256 === null
      ? 'sin_hash'
      : anterior.hashOriginalSha256 === actual.hashOriginalSha256
        ? 'identico'
        : 'distinto';

  return {
    diferenciaDeFilas: anterior.totalFilas === null || actual.totalFilas === null ? null : actual.totalFilas - anterior.totalFilas,
    columnasAgregadas: actual.columnas.filter((columna) => !deLaAnterior.has(columna)),
    columnasQuitadas: anterior.columnas.filter((columna) => !deLaActual.has(columna)),
    contenido
  };
}
