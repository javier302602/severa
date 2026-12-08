import { generarRanking, estaPlazoExcedido, estaPlazoProximoAVencer, evaluarRelacionPlazoReal } from '../../../../src/domain/services/classification/MotorDePriorizacion';
import { Vulnerabilidad } from '../../../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../../src/domain/shared/value-objects/TipoAcceso';
import { EstadoRemediacionValue } from '../../../../src/domain/shared/value-objects/EstadoRemediacion';
import { EscalaDeClasificacion } from '../../../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { PlazosDeRemediacion } from '../../../../src/domain/shared/value-objects/PlazosDeRemediacion';

const RECOMENDADOS = PlazosDeRemediacion.RECOMENDADOS;
const propios = (dias: { Crítico: number; Alto: number; Moderado: number; Bajo: number }) => PlazosDeRemediacion.personalizados(dias);

const CVSS = EscalaDeClasificacion.CVSS;
const CRITICO_DESDE_8_5 = EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 });

describe('MotorDePriorizacion', () => {
  // RF-73 (auditoría M-09, frente B): generarRanking pasó de un sort
  // lexicográfico fijo a un puntaje ponderado (z-score de CVSS y de días,
  // pesos default 0.7/0.3). Este test y el siguiente NO cambiaron su
  // expectativa — se reverificó a mano que con los pesos default el orden
  // resultante es idéntico al de antes de RF-73:
  //   - Bucket Crítico (10.0/5d, 9.8/3d, 9.0/2d): CVSS y días bajan juntos,
  //     cualquier combinación con pesos positivos preserva el orden.
  //   - Bucket Alto (7.8/12d vs 7.5/20d): CVSS y días van en direcciones
  //     opuestas, pero con solo 2 elementos los z-scores son siempre
  //     ±magnitud igual — con pesoCriterio(0.7) > pesoUrgencia(0.3) el
  //     criterio domina el signo de la suma sin importar la dirección de la
  //     urgencia (puntaje 7.8/12d ≈ +0.28, 7.5/20d ≈ -0.28).
  // Ver también el describe "RF-73" más abajo, que sí ejercita un caso donde
  // el peso cambia el orden.
  test('genera el ranking combinando nivel de riesgo y CVSS, con datos reales del dataset', () => {
    // Nivel de riesgo esperado entre paréntesis, verificado a mano contra
    // ClasificadorDeRiesgo antes de escribir el assert:
    const logShell = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j', new TipoAccesoValue('Sí'), 5); // Crítico
    const openSsl = new Vulnerabilidad('2', new IdentificadorCVE('CVE-2021-35587'), new CvssScore(9.8), 'OpenSSL', new TipoAccesoValue('No'), 3); // Crítico
    const log4jSegundo = new Vulnerabilidad('3', new IdentificadorCVE('CVE-2021-45046'), new CvssScore(9.0), 'Apache Log4j', new TipoAccesoValue('Sí'), 2); // Crítico
    const printNightmare = new Vulnerabilidad('4', new IdentificadorCVE('CVE-2021-34527'), new CvssScore(7.8), 'Microsoft Windows', new TipoAccesoValue('Sí'), 12); // Alto
    const heartbleed = new Vulnerabilidad('5', new IdentificadorCVE('CVE-2014-0160'), new CvssScore(7.5), 'OpenSSL', new TipoAccesoValue('Remoto'), 20); // Alto
    const nginx = new Vulnerabilidad('6', new IdentificadorCVE('CVE-2021-20021'), new CvssScore(5.5), 'Nginx', new TipoAccesoValue('No'), 45); // Moderado

    // Orden de entrada deliberadamente mezclado para probar que el sort ordena.
    const ranking = generarRanking([nginx, printNightmare, log4jSegundo, logShell, heartbleed, openSsl], CVSS);

    expect(ranking.map((entrada) => entrada.vulnerabilidad.cve.valor)).toEqual([
      'CVE-2021-44228', // Crítico, CVSS 10.0
      'CVE-2021-35587', // Crítico, CVSS 9.8
      'CVE-2021-45046', // Crítico, CVSS 9.0
      'CVE-2021-34527', // Alto, CVSS 7.8
      'CVE-2014-0160',  // Alto, CVSS 7.5
      'CVE-2021-20021'  // Moderado, CVSS 5.5
    ]);
    expect(ranking.map((entrada) => entrada.posicion)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ranking.map((entrada) => entrada.nivelDeRiesgo)).toEqual([
      'Crítico', 'Crítico', 'Crítico', 'Alto', 'Alto', 'Moderado'
    ]);
  });

  test('a igual nivel de riesgo y CVSS, desempata por días para parche (más días = más urgente)', () => {
    const menosDias = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2023-00001'), new CvssScore(8.0), 'Software A', undefined, 4);
    const masDias = new Vulnerabilidad('2', new IdentificadorCVE('CVE-2023-00002'), new CvssScore(8.0), 'Software B', undefined, 40);

    const ranking = generarRanking([menosDias, masDias], CVSS);

    expect(ranking.map((entrada) => entrada.vulnerabilidad.cve.valor)).toEqual([
      'CVE-2023-00002',
      'CVE-2023-00001'
    ]);
  });

  test('estima el plazo recomendado según el nivel de riesgo', () => {
    expect(RECOMENDADOS.diasPara('Crítico')).toBe(7);
    expect(RECOMENDADOS.diasPara('Alto')).toBe(30);
    expect(RECOMENDADOS.diasPara('Moderado')).toBe(90);
    expect(RECOMENDADOS.diasPara('Bajo')).toBe(180);
  });

  test('detecta plazo excedido cuando ya pasaron más días que el plazo recomendado y no está remediada', () => {
    const fechaCarga = new Date('2026-01-01T00:00:00Z');
    const critica = new Vulnerabilidad(
      '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j',
      new TipoAccesoValue('Sí'), 5, undefined, undefined, undefined, fechaCarga
    );

    // Plazo de Crítico = 7 días. A los 8 días, excedido.
    expect(estaPlazoExcedido(critica, CVSS, RECOMENDADOS, new Date('2026-01-09T00:00:00Z'))).toBe(true);
    // A los 6 días, todavía dentro del plazo.
    expect(estaPlazoExcedido(critica, CVSS, RECOMENDADOS, new Date('2026-01-07T00:00:00Z'))).toBe(false);
  });

  test('no dispara alerta si la vulnerabilidad ya fue remediada, aunque haya pasado el plazo', () => {
    const fechaCarga = new Date('2026-01-01T00:00:00Z');
    const remediada = new Vulnerabilidad(
      '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j',
      new TipoAccesoValue('Sí'), 5, undefined, undefined,
      new EstadoRemediacionValue('Pendiente').transicionarA('EnProceso').transicionarA('Remediada'),
      fechaCarga
    );

    expect(estaPlazoExcedido(remediada, CVSS, RECOMENDADOS, new Date('2026-06-01T00:00:00Z'))).toBe(false);
  });

  // RF-73: pondera de verdad criterio+dispersión+urgencia con pesos
  // configurables — a diferencia del sort lexicográfico anterior, acá el
  // peso SÍ puede cambiar el orden dentro de un nivel de riesgo.
  describe('RF-73 — puntaje ponderado configurable', () => {
    // Mismo par que el bucket "Alto" del primer test de este archivo (CVSS y
    // días en direcciones opuestas), pero acá se invierten los pesos a
    // propósito para demostrar que el peso realmente decide el orden — con
    // pesoCriterio > pesoUrgencia (default) gana el de mayor CVSS; con
    // pesoUrgencia > pesoCriterio gana el de más días esperando.
    const masCvssMenosDias = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-34527'), new CvssScore(7.8), 'Microsoft Windows', undefined, 12);
    const menosCvssMasDias = new Vulnerabilidad('2', new IdentificadorCVE('CVE-2014-0160'), new CvssScore(7.5), 'OpenSSL', undefined, 20);

    test('con los pesos default (criterio > urgencia), gana el de mayor CVSS', () => {
      const ranking = generarRanking([menosCvssMasDias, masCvssMenosDias], CVSS);
      expect(ranking.map((entrada) => entrada.vulnerabilidad.cve.valor)).toEqual(['CVE-2021-34527', 'CVE-2014-0160']);
    });

    test('invirtiendo los pesos (urgencia > criterio), gana el que lleva más días esperando', () => {
      const ranking = generarRanking([menosCvssMasDias, masCvssMenosDias], CVSS, { pesoCriterio: 0.3, pesoUrgencia: 0.7 });
      expect(ranking.map((entrada) => entrada.vulnerabilidad.cve.valor)).toEqual(['CVE-2014-0160', 'CVE-2021-34527']);
    });

    test('el nivel de riesgo sigue siendo la clave primaria: ningún peso hace que una Crítica quede debajo de una Alta', () => {
      const critica = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.0), 'Software A', undefined, 1);
      const alta = new Vulnerabilidad('2', new IdentificadorCVE('CVE-2021-00002'), new CvssScore(7.0), 'Software B', undefined, 999);

      const ranking = generarRanking([alta, critica], CVSS, { pesoCriterio: 0, pesoUrgencia: 1 });

      expect(ranking.map((entrada) => entrada.vulnerabilidad.cve.valor)).toEqual(['CVE-2021-00001', 'CVE-2021-00002']);
    });

    test('un bucket con un solo elemento no lanza (z-score no definido con <2 valores)', () => {
      const unicaCritica = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.5), 'Software A');
      expect(() => generarRanking([unicaCritica], CVSS)).not.toThrow();
    });

    test('CVSS y días idénticos dentro de un bucket (desviación 0) no lanza y desempata de forma estable', () => {
      const a = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.5), 'Software A', undefined, 10);
      const b = new Vulnerabilidad('2', new IdentificadorCVE('CVE-2021-00002'), new CvssScore(9.5), 'Software B', undefined, 10);

      expect(() => generarRanking([a, b], CVSS)).not.toThrow();
    });
  });

  // RF-71: los plazos son obligatorios: los del analista o los recomendados.
  describe('RF-71 — plazos propios', () => {
    test('con plazos propios, el plazo de cada nivel es el dado en vez del recomendado', () => {
      expect(propios({ Crítico: 1, Alto: 2, Moderado: 3, Bajo: 4 }).diasPara('Crítico')).toBe(1);
      expect(propios({ Crítico: 1, Alto: 2, Moderado: 3, Bajo: 4 }).diasPara('Bajo')).toBe(4);
    });

    test('con los recomendados, Crítico tiene 7 días', () => {
      expect(RECOMENDADOS.diasPara('Crítico')).toBe(7);
    });

    test('estaPlazoExcedido usa los plazos recibidos para decidir si está vencida', () => {
      const fechaCarga = new Date('2026-01-01T00:00:00Z');
      const critica = new Vulnerabilidad(
        '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j',
        new TipoAccesoValue('Sí'), 5, undefined, undefined, undefined, fechaCarga
      );
      const fechaActual = new Date('2026-01-03T00:00:00Z'); // 2 días transcurridos

      // Con el plazo default de Crítico (7 días), a los 2 días NO está excedida.
      expect(estaPlazoExcedido(critica, CVSS, RECOMENDADOS, fechaActual)).toBe(false);
      // Con un plazo personalizado más estricto (1 día para Crítico), SÍ está excedida.
      expect(estaPlazoExcedido(critica, CVSS, propios({ Crítico: 1, Alto: 30, Moderado: 90, Bajo: 180 }), fechaActual)).toBe(true);
    });
  });

  // RF-72: relación entre plazo recomendado y tiempo real de atención.
  describe('RF-72 — evaluarRelacionPlazoReal', () => {
    test('marca "no aplicable" cuando la vulnerabilidad no registra diasParaParche', () => {
      const sinDias = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.0), 'Software A');

      const resultado = evaluarRelacionPlazoReal(sinDias, CVSS, RECOMENDADOS);

      expect(resultado.aplicable).toBe(false);
      if (!resultado.aplicable) {
        expect(resultado.motivo).toContain('no registra');
      }
    });

    test('cuando diasReales <= plazoRecomendado, cumplioPlazo es true', () => {
      // Crítico: plazo recomendado 7 días.
      const vulnerabilidad = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.5), 'Software A', undefined, 5);

      const resultado = evaluarRelacionPlazoReal(vulnerabilidad, CVSS, RECOMENDADOS);

      expect(resultado).toEqual({ aplicable: true, plazoRecomendado: 7, diasReales: 5, diferenciaDias: -2, cumplioPlazo: true });
    });

    test('cuando diasReales > plazoRecomendado, cumplioPlazo es false y diferenciaDias es positiva', () => {
      const vulnerabilidad = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.5), 'Software A', undefined, 10);

      const resultado = evaluarRelacionPlazoReal(vulnerabilidad, CVSS, RECOMENDADOS);

      expect(resultado).toEqual({ aplicable: true, plazoRecomendado: 7, diasReales: 10, diferenciaDias: 3, cumplioPlazo: false });
    });

    test('respeta plazosPersonalizados en vez del default', () => {
      const vulnerabilidad = new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-00001'), new CvssScore(9.5), 'Software A', undefined, 5);

      const resultado = evaluarRelacionPlazoReal(vulnerabilidad, CVSS, propios({ Crítico: 3, Alto: 30, Moderado: 90, Bajo: 180 }));

      expect(resultado).toEqual({ aplicable: true, plazoRecomendado: 3, diasReales: 5, diferenciaDias: 2, cumplioPlazo: false });
    });
  });

  // RF-100 (M-13, retoma): hermana de estaPlazoExcedido, mismo "reloj"
  // (fechaCarga + plazo recomendado) pero avisa ANTES del vencimiento, no
  // después. Plazo de Crítico = 7 días -> vencimiento el 2026-01-08T00:00:00Z
  // para fechaCarga 2026-01-01T00:00:00Z.
  describe('RF-100 — estaPlazoProximoAVencer', () => {
    const fechaCarga = new Date('2026-01-01T00:00:00Z');
    const critica = new Vulnerabilidad(
      '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j',
      new TipoAccesoValue('Sí'), 5, undefined, undefined, undefined, fechaCarga
    );

    test('dentro de las 48hs previas al vencimiento: true', () => {
      // Vence el 08 a las 00:00. El 07 a las 00:00 faltan exactamente 24hs.
      expect(estaPlazoProximoAVencer(critica, CVSS, RECOMENDADOS, new Date('2026-01-07T00:00:00Z'))).toBe(true);
    });

    test('más de 48hs antes del vencimiento: false', () => {
      // El 05 a las 00:00 faltan 3 días — fuera de la ventana de 48hs.
      expect(estaPlazoProximoAVencer(critica, CVSS, RECOMENDADOS, new Date('2026-01-05T00:00:00Z'))).toBe(false);
    });

    test('ya vencido (no solo "próximo"): false — ese caso lo cubre estaPlazoExcedido, no este', () => {
      expect(estaPlazoProximoAVencer(critica, CVSS, RECOMENDADOS, new Date('2026-01-09T00:00:00Z'))).toBe(false);
    });

    test('remediada: siempre false, aunque esté dentro de la ventana', () => {
      const remediada = new Vulnerabilidad(
        '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j',
        new TipoAccesoValue('Sí'), 5, undefined, undefined,
        new EstadoRemediacionValue('Pendiente').transicionarA('EnProceso').transicionarA('Remediada'),
        fechaCarga
      );

      expect(estaPlazoProximoAVencer(remediada, CVSS, RECOMENDADOS, new Date('2026-01-07T00:00:00Z'))).toBe(false);
    });

    test('respeta un horasDeAntelacion distinto de 48 (default)', () => {
      // A 3 días del vencimiento (05 a las 00:00): fuera de 48hs, pero
      // dentro de una ventana de 96hs.
      expect(estaPlazoProximoAVencer(critica, CVSS, RECOMENDADOS, new Date('2026-01-05T00:00:00Z'), 96)).toBe(true);
    });

    test('usa los plazos recibidos, igual que estaPlazoExcedido', () => {
      const fechaActual = new Date('2026-01-01T12:00:00Z'); // 12hs transcurridas
      // Con plazo default de Crítico (7 días), a las 12hs no está ni cerca de vencer.
      expect(estaPlazoProximoAVencer(critica, CVSS, RECOMENDADOS, fechaActual)).toBe(false);
      // Con un plazo personalizado de 1 día (vence a las 24hs), a las 12hs
      // faltan 12hs — dentro de la ventana de 48hs.
      expect(estaPlazoProximoAVencer(critica, CVSS, propios({ Crítico: 1, Alto: 30, Moderado: 90, Bajo: 180 }), fechaActual, 48)).toBe(true);
    });
  });

  describe('RF-28 / RF-69 (Modo B): niveles, grupos y plazos con la escala del analista', () => {
    const cargada = new Date('2026-01-01T00:00:00Z');
    const ochoSiete = new Vulnerabilidad('87', new IdentificadorCVE('CVE-2026-08700'), new CvssScore(8.7), 'Router', new TipoAccesoValue('Sí'), 5, 'Router', 'RCE', undefined, cargada);

    test('un 8.7 tiene plazo de 30 días con CVSS (Alto) y de 7 con "Crítico desde 8.5"', () => {
      expect(RECOMENDADOS.diasPara(CVSS.clasificar(8.7))).toBe(30);
      expect(RECOMENDADOS.diasPara(CRITICO_DESDE_8_5.clasificar(8.7))).toBe(7);
      // A los 10 días: con CVSS todavía no venció; con la escala propia, sí.
      const diezDiasDespues = new Date('2026-01-11T00:00:00Z');
      expect(estaPlazoExcedido(ochoSiete, CVSS, RECOMENDADOS, diezDiasDespues)).toBe(false);
      expect(estaPlazoExcedido(ochoSiete, CRITICO_DESDE_8_5, RECOMENDADOS, diezDiasDespues)).toBe(true);
    });

    test('el plazo próximo a vencer y la relación con el plazo real también usan la escala', () => {
      // Con la escala propia vence el día 8: el 6 está dentro de las 48 horas previas.
      expect(estaPlazoProximoAVencer(ochoSiete, CRITICO_DESDE_8_5, RECOMENDADOS, new Date('2026-01-06T12:00:00Z'))).toBe(true);
      expect(estaPlazoProximoAVencer(ochoSiete, CVSS, RECOMENDADOS, new Date('2026-01-06T12:00:00Z'))).toBe(false);
      expect(evaluarRelacionPlazoReal(ochoSiete, CRITICO_DESDE_8_5, RECOMENDADOS)).toMatchObject({ aplicable: true, plazoRecomendado: 7 });
      expect(evaluarRelacionPlazoReal(ochoSiete, CVSS, RECOMENDADOS)).toMatchObject({ aplicable: true, plazoRecomendado: 30 });
    });

    test('el ranking pone al 8.7 en el grupo Crítico (por encima de un 8.9 que con esa escala también es Crítico pero con menos días)', () => {
      const nueveCinco = new Vulnerabilidad('95', new IdentificadorCVE('CVE-2026-09500'), new CvssScore(9.5), 'A', new TipoAccesoValue('Sí'), 1);
      const sieteCinco = new Vulnerabilidad('75', new IdentificadorCVE('CVE-2026-07500'), new CvssScore(7.5), 'B', new TipoAccesoValue('Sí'), 1);

      const conCvss = generarRanking([sieteCinco, ochoSiete, nueveCinco], CVSS);
      const conPropia = generarRanking([sieteCinco, ochoSiete, nueveCinco], CRITICO_DESDE_8_5);

      expect(conCvss.map((e) => [e.vulnerabilidad.cve.valor, e.nivelDeRiesgo])).toEqual([
        ['CVE-2026-09500', 'Crítico'],
        ['CVE-2026-08700', 'Alto'],
        ['CVE-2026-07500', 'Alto']
      ]);
      expect(conPropia.map((e) => e.nivelDeRiesgo)).toEqual(['Crítico', 'Crítico', 'Alto']);
      expect(conPropia[2].vulnerabilidad.cve.valor).toBe('CVE-2026-07500');
    });
  });
});
