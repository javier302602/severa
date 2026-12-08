import { EscalaDeClasificacion } from '../shared/value-objects/EscalaDeClasificacion';
import { ComparacionGrupos, formatearEstadistico } from './inferential-statistics/ComparadorDeCategorias';
import { EntradaRanking } from './classification/MotorDePriorizacion';
import { PlazosDeRemediacion } from '../shared/value-objects/PlazosDeRemediacion';

// RF-81: genera texto, no un cálculo numérico puro, pero se deja en el
// dominio (no en application/) porque es una función pura sin dependencias
// de infraestructura: recibe valores estadísticos ya calculados y devuelve
// strings, igual que GraficosEstadisticos recibe scores y devuelve datos de
// presentación (bins, etiquetas). No sabe nada de PDF/Word/HTTP — eso es
// responsabilidad del adaptador de salida en infrastructure/.

export interface ResumenEstadisticoCvss {
  media: number;
  mediana: number;
  coeficienteVariacion: number;
}

export function generarInterpretacion(
  totalVulnerabilidades: number,
  resumen: ResumenEstadisticoCvss,
  comparacionAccesoRemotoLocal: ComparacionGrupos,
  rankingUrgencia: EntradaRanking[],
  escala: EscalaDeClasificacion,
  plazos: PlazosDeRemediacion
): string[] {
  return [
    interpretarSeveridadPromedio(totalVulnerabilidades, resumen, escala),
    interpretarDispersion(resumen.coeficienteVariacion),
    interpretarComparacionAcceso(comparacionAccesoRemotoLocal),
    interpretarRanking(rankingUrgencia, plazos)
  ];
}

// RF-28 / RF-69: el nivel que corresponde al CVSS promedio, según la escala
// del analista. La frase dice cuál: con otra escala, el mismo promedio cae en
// otro nivel, y el lector no tiene por qué saber cuál se usó.
export function interpretarSeveridadPromedio(totalVulnerabilidades: number, resumen: ResumenEstadisticoCvss, escala: EscalaDeClasificacion): string {
  const nivelPromedio = escala.clasificar(resumen.media);
  return `El CVSS promedio de las ${totalVulnerabilidades} vulnerabilidades analizadas es de ${resumen.media.toFixed(2)}, ` +
    `lo cual corresponde a un nivel de riesgo ${nivelPromedio} (${escala.describir()}). La mediana es de ${resumen.mediana.toFixed(2)}.`;
}

// Convención estadística estándar para clasificar el coeficiente de
// variación (no es un número de negocio inventado): <15% dispersión baja,
// 15-30% moderada, >30% alta.
export function interpretarDispersion(coeficienteVariacion: number): string {
  if (coeficienteVariacion < 15) {
    return `El coeficiente de variación es de ${coeficienteVariacion.toFixed(2)}%, lo que indica baja dispersión: la severidad de las vulnerabilidades es relativamente homogénea.`;
  }
  if (coeficienteVariacion <= 30) {
    return `El coeficiente de variación es de ${coeficienteVariacion.toFixed(2)}%, lo que indica dispersión moderada en la severidad de las vulnerabilidades.`;
  }
  return `El coeficiente de variación es de ${coeficienteVariacion.toFixed(2)}%, lo que indica alta dispersión: la severidad de las vulnerabilidades es muy heterogénea.`;
}

export function interpretarComparacionAcceso(comparacion: ComparacionGrupos): string {
  // Un lado sin datos (catálogo sin ninguna vulnerabilidad Remota o Local)
  // ya no rompe todo el informe (ver comentario en ComparadorDeCategorias.
  // compararGrupos) — se informa la ausencia en vez de comparar contra null.
  if (comparacion.mediaA === null || comparacion.mediaB === null) {
    const ladoConDatos = comparacion.mediaA !== null ? 'remoto' : comparacion.mediaB !== null ? 'local' : null;
    if (ladoConDatos === null) {
      return 'No hay vulnerabilidades de acceso remoto ni local registradas para comparar.';
    }
    return `Solo hay datos de severidad para el acceso ${ladoConDatos} (media ${formatearEstadistico(
      ladoConDatos === 'remoto' ? comparacion.mediaA : comparacion.mediaB
    )}); no hay vulnerabilidades del otro tipo de acceso para comparar.`;
  }

  const diferencia = Math.abs(comparacion.diferenciaMedias!);
  if (diferencia < 0.05) {
    return `La severidad promedio entre vulnerabilidades de acceso remoto (${comparacion.mediaA.toFixed(2)}) y local (${comparacion.mediaB.toFixed(2)}) es prácticamente igual.`;
  }

  const esRemoto = comparacion.diferenciaMedias! > 0;
  const masGrave = esRemoto ? 'remoto' : 'local';
  const masGravePlural = esRemoto ? 'remotos' : 'locales';
  return `Las vulnerabilidades de acceso ${masGrave} presentan, en promedio, una severidad ${diferencia.toFixed(2)} puntos mayor ` +
    `(remoto: ${comparacion.mediaA.toFixed(2)}, local: ${comparacion.mediaB.toFixed(2)}), lo que sugiere priorizar la remediación de accesos ${masGravePlural}.`;
}

// RF-71: el plazo de Crítico sale de los plazos del analista, y la frase dice
// de cuáles (los recomendados o los propios).
export function interpretarRanking(ranking: EntradaRanking[], plazos: PlazosDeRemediacion): string {
  const criticas = ranking.filter((entrada) => entrada.nivelDeRiesgo === 'Crítico').length;
  const plazoCritico = plazos.diasPara('Crítico');

  if (criticas === 0) {
    return 'No se identificaron vulnerabilidades de riesgo Crítico en el conjunto analizado.';
  }

  const segun = plazos.sonLosRecomendados ? 'según el plazo recomendado' : 'según el plazo propio del analista';
  return `Se identificaron ${criticas} vulnerabilidad(es) de riesgo Crítico, que ${segun} deben remediarse en un máximo de ${plazoCritico} ${plazoCritico === 1 ? 'día' : 'días'} (${plazos.describir()}).`;
}
