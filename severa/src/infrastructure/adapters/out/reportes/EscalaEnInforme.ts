import { EscalaDeClasificacion, NIVELES_DE_RIESGO, RangoDeNivel, VALOR_MAXIMO_CVSS } from '../../../../domain/shared/value-objects/EscalaDeClasificacion';
import type { DatoConteo } from '../../../../domain/services/graphs/GraficosEstadisticos';
import { PlazosDeRemediacion } from '../../../../domain/shared/value-objects/PlazosDeRemediacion';

// RF-28 / RF-69 (Paso 2, tanda e): cómo nombra el informe del catálogo la
// escala con la que clasificó. Una sola redacción para los tres renderers
// (PDF del informe completo, bloques de Word/HTML/LaTeX/Excel y PDF del
// resumen ejecutivo), para que dos formatos del mismo informe no cuenten
// cosas distintas.
//
// La regla de fondo: la especificación CVSS v3.1 es la fuente del CVSS Score;
// los cortes de los niveles solo se le atribuyen cuando la escala es la de
// CVSS. Con una escala personalizada, el texto dice que los cortes los puso
// el analista.

export const ENCABEZADO_NIVEL_DE_RIESGO = 'Nivel de riesgo';

export const TITULO_SUBSECCION_ESCALA = 'Escala de clasificación de los niveles de riesgo';

// El nivel que corresponde a un valor (el CVSS promedio, en general), con la
// escala que lo decidió: `"Alto" (Escala CVSS (por defecto))`.
export function nivelSegunEscala(valor: number, escala: EscalaDeClasificacion): string {
  return `"${escala.clasificar(valor)}" (${escala.describir()})`;
}

// Las vulnerabilidades de nivel Crítico o Alto en los conteos por nivel. Los
// niveles se llaman Crítico/Alto desde la tanda (c); antes de esta tanda los
// informes filtraban por "Crítica"/"Alta" y el porcentaje salía siempre 0.
export function contarCriticoOAlto(conteos: DatoConteo[]): number {
  return conteos.filter((item) => item.etiqueta === 'Crítico' || item.etiqueta === 'Alto').reduce((total, item) => total + item.valor, 0);
}

export function textoProporcionUrgente(conteos: DatoConteo[], total: number, escala: EscalaDeClasificacion): string {
  const criticoOAlto = contarCriticoOAlto(conteos);
  const porcentaje = total === 0 ? 0 : (criticoOAlto / total) * 100;
  return `${criticoOAlto} de ${total} vulnerabilidades (${porcentaje.toFixed(1)}%) son de nivel Crítico o Alto (${escala.describir()}).`;
}

function hastaComoTexto(rango: RangoDeNivel): string {
  return rango.menorQue === null ? `${VALOR_MAXIMO_CVSS.toFixed(1)} (incluido)` : `menos de ${rango.menorQue.toFixed(1)}`;
}

// La escala como tabla: un nivel por fila, desde dónde empieza, hasta dónde
// llega y (RF-71) en cuántos días se remedia. Se escribe "menos de X" en vez
// de restar una décima para no suponer nada sobre la cantidad de decimales
// del puntaje.
export function tablaDeRangosDeEscala(
  escala: EscalaDeClasificacion,
  plazos: PlazosDeRemediacion
): { encabezados: string[]; filas: string[][] } {
  return {
    encabezados: [ENCABEZADO_NIVEL_DE_RIESGO, 'CVSS Score desde (incluido)', 'Hasta', 'Plazo de remediación'],
    filas: NIVELES_DE_RIESGO.map((nivel) => {
      const rango = escala.rango(nivel);
      const dias = plazos.diasPara(nivel);
      return [nivel, rango.minimo.toFixed(1), hastaComoTexto(rango), `${dias} ${dias === 1 ? 'día' : 'días'}`];
    })
  };
}

// RF-71: lo que acompaña al ranking de urgencia: con qué escala se armaron
// sus niveles y con qué plazos.
export function leyendaDeRanking(escala: EscalaDeClasificacion, plazos: PlazosDeRemediacion): string {
  return `${escala.leyenda()}. ${plazos.describir()}.`;
}

// RF-71: el párrafo de metodología sobre los plazos.
export function parrafoDePlazos(plazos: PlazosDeRemediacion): string {
  const origen = plazos.sonLosRecomendados
    ? 'Son los plazos por defecto de SIADE.'
    : 'Son plazos propios: los fijó el analista y reemplazan a los plazos por defecto de SIADE (Crítico 7 días, Alto 30, Moderado 90, Bajo 180).';
  return (
    `Cada nivel de riesgo tiene un plazo de remediación, contado desde que SIADE importó la vulnerabilidad: ${plazos.enumerar()}. ` +
    `${origen} Con estos plazos se decide qué vulnerabilidades tienen el plazo vencido o por vencer.`
  );
}

// Metodología: qué es un nivel de riesgo en este informe, de dónde salen sus
// cortes y (RF-71) qué plazo de remediación tiene cada uno.
export function parrafosDeEscala(escala: EscalaDeClasificacion, plazos: PlazosDeRemediacion): string[] {
  return [...parrafosDeCortes(escala), parrafoDePlazos(plazos)];
}

function parrafosDeCortes(escala: EscalaDeClasificacion): string[] {
  const comun =
    'Cada vulnerabilidad recibe un nivel de riesgo (Bajo, Moderado, Alto o Crítico) a partir de su CVSS Score y de ' +
    'la escala de clasificación del analista. Con esa escala se calculan todas las tablas, gráficos, conteos, el ' +
    `ranking y el nivel promedio de este informe que muestran niveles de riesgo. Escala usada: ${escala.describir()}.`;

  if (escala.esCvss) {
    return [
      comun,
      'Es la escala por defecto de SIADE: sus cortes son los rangos cualitativos de la especificación CVSS v3.1 de ' +
        'FIRST (Low, Medium, High y Critical). La especificación reserva el 0.0 para un nivel "None" que SIADE no ' +
        'tiene: en este informe un 0.0 es Bajo.'
    ];
  }

  return [
    comun,
    'Es una escala personalizada: sus cortes los fijó el analista y no son los de la especificación CVSS v3.1 de ' +
      'FIRST, que en este informe es solo la fuente del CVSS Score de cada vulnerabilidad. Un nivel de este informe ' +
      'no equivale al nivel del mismo nombre en la especificación, ni al de un informe clasificado con la escala CVSS.'
  ];
}

// La nota que acompaña la cita de la especificación CVSS en Referencias.
export function notaDeReferenciaCvss(escala: EscalaDeClasificacion, dondeSeDescribeLaEscala: string): string {
  if (escala.esCvss) {
    return 'Fuente del CVSS Score y de los cortes de los niveles de riesgo de este informe (escala CVSS).';
  }
  return (
    'Fuente del CVSS Score de cada vulnerabilidad. Los cortes de los niveles de riesgo de este informe no salen de ' +
    `esta especificación: son la escala personalizada del analista (ver ${dondeSeDescribeLaEscala}).`
  );
}
