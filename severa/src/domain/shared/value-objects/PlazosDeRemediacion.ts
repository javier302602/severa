import type { NivelDeRiesgo } from './NivelDeRiesgo';
import { PlazosDeRemediacionInvalidosError } from '../../errors/PlazosDeRemediacionInvalidosError';

// RF-71 / RF-76 / RF-100: en cuántos días hay que remediar una vulnerabilidad
// según su nivel de riesgo. Configurables por analista (migración 020, en la
// misma fila que los cortes de su escala); por defecto, los recomendados.
//
// Los recomendados: el SDS (RF-71) da como ejemplo "7, 30, 90 días" para
// Crítico/Alto/Moderado sin fijarlos como regla formal; el de Bajo (180) no
// aparece en el SDS. Los cuatro los confirmó el product owner (Sprint 09).
//
// Reglas (las mismas que el CHECK de la migración 020):
//   - días enteros y positivos;
//   - un nivel más grave no puede tener un plazo más largo que uno menos
//     grave: Crítico <= Alto <= Moderado <= Bajo (iguales sí se permiten).
export type DiasPorNivel = Record<NivelDeRiesgo, number>;

// Del más grave al menos grave: el orden en que se validan y se nombran.
const NIVELES_DEL_MAS_GRAVE: readonly NivelDeRiesgo[] = ['Crítico', 'Alto', 'Moderado', 'Bajo'];

// Un tope de cordura: diez años. Lo que esté por encima es casi seguro un
// error de tipeo, y además así el valor entra siempre en el INTEGER de la base.
export const PLAZO_MAXIMO_EN_DIAS = 3650;

const DIAS_RECOMENDADOS: DiasPorNivel = { Crítico: 7, Alto: 30, Moderado: 90, Bajo: 180 };

export class PlazosDeRemediacion {
  private constructor(public readonly dias: Readonly<DiasPorNivel>) {}

  // Los que rigen mientras el analista no configure otros, y a los que vuelve
  // con "Volver a la escala CVSS".
  static readonly RECOMENDADOS = new PlazosDeRemediacion(DIAS_RECOMENDADOS);

  // Valida y arma unos plazos. Lanza PlazosDeRemediacionInvalidosError con
  // un mensaje para el analista.
  static personalizados(dias: DiasPorNivel): PlazosDeRemediacion {
    for (const nivel of NIVELES_DEL_MAS_GRAVE) {
      const valor = dias?.[nivel];
      if (typeof valor !== 'number' || !Number.isFinite(valor)) {
        throw new PlazosDeRemediacionInvalidosError(`Indicá en cuántos días hay que remediar una vulnerabilidad de nivel ${nivel}.`);
      }
      if (!Number.isInteger(valor) || valor <= 0) {
        throw new PlazosDeRemediacionInvalidosError(`El plazo de ${nivel} tiene que ser una cantidad entera de días, mayor que 0.`);
      }
      if (valor > PLAZO_MAXIMO_EN_DIAS) {
        throw new PlazosDeRemediacionInvalidosError(`El plazo de ${nivel} puede ser como máximo de ${PLAZO_MAXIMO_EN_DIAS} días.`);
      }
    }
    for (let i = 1; i < NIVELES_DEL_MAS_GRAVE.length; i++) {
      const masGrave = NIVELES_DEL_MAS_GRAVE[i - 1];
      const menosGrave = NIVELES_DEL_MAS_GRAVE[i];
      if (dias[masGrave] > dias[menosGrave]) {
        throw new PlazosDeRemediacionInvalidosError(
          `El plazo de ${masGrave} (${dias[masGrave]} días) no puede ser más largo que el de ${menosGrave} (${dias[menosGrave]} días): ` +
            'un nivel más grave se remedia antes, o al mismo tiempo.'
        );
      }
    }
    return new PlazosDeRemediacion({ Crítico: dias.Crítico, Alto: dias.Alto, Moderado: dias.Moderado, Bajo: dias.Bajo });
  }

  diasPara(nivel: NivelDeRiesgo): number {
    return this.dias[nivel];
  }

  get sonLosRecomendados(): boolean {
    return this.esIgualA(PlazosDeRemediacion.RECOMENDADOS);
  }

  esIgualA(otros: PlazosDeRemediacion): boolean {
    return NIVELES_DEL_MAS_GRAVE.every((nivel) => this.dias[nivel] === otros.dias[nivel]);
  }

  // "Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días".
  enumerar(): string {
    return NIVELES_DEL_MAS_GRAVE.map((nivel) => `${nivel} ${this.dias[nivel]} ${this.dias[nivel] === 1 ? 'día' : 'días'}`).join(', ');
  }

  // Cómo se nombran los plazos en pantallas, informes y notificaciones.
  describir(): string {
    return this.sonLosRecomendados
      ? `Plazos recomendados (por defecto): ${this.enumerar()}`
      : `Plazos propios: ${this.enumerar()}`;
  }
}
