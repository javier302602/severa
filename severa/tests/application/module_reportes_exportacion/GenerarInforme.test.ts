import { PlazosDeRemediacion } from '../../../src/domain/shared/value-objects/PlazosDeRemediacion';
import { GenerarInforme } from '../../../src/application/usecases/module_reportes_exportacion/GenerarInforme';
import { EscalaDeClasificacion } from '../../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { EscalaDeClasificacionRepository } from '../../../src/application/ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { VulnerabilidadRepository } from '../../../src/application/ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { AuditoriaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { AnalistaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import { Analista } from '../../../src/domain/entities/Analista';
import { Correo } from '../../../src/domain/shared/value-objects/Correo';
import { GeneradorDeInformes, DatosInforme, InformeSolicitado, FormatoDeInforme } from '../../../src/application/ports/out/reportes/GeneradorDeInformes';
import { Vulnerabilidad } from '../../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../src/domain/shared/value-objects/TipoAcceso';
import { calcularMedia, calcularMediana } from '../../../src/domain/services/descriptive-statistics/EstadisticaDescriptiva';

function repoFalso(vulnerabilidades: Vulnerabilidad[]): VulnerabilidadRepository {
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    guardarLote: jest.fn().mockResolvedValue(undefined),
    contar: jest.fn().mockResolvedValue(0),
    listar: jest.fn().mockResolvedValue(vulnerabilidades),
    buscarPorCve: jest.fn().mockResolvedValue(null),
    filtrarPorRangoCvss: jest.fn().mockResolvedValue([]),
    filtrarPorNivelDeRiesgo: jest.fn().mockResolvedValue([]),
    filtrarPorRango: jest.fn(),
    filtrarPorCategoria: jest.fn(),
    listarPorTipoAcceso: jest.fn().mockResolvedValue([]),
    listarPorTipoVulnerabilidad: jest.fn().mockResolvedValue([]),
    listarSoftwareDisponible: jest.fn().mockResolvedValue([]),
    listarPorSoftware: jest.fn().mockResolvedValue([]),
    actualizarEstado: jest.fn().mockResolvedValue(undefined),
    buscarConFiltros: jest.fn().mockResolvedValue([]),
    eliminarTodas: jest.fn().mockResolvedValue(0)
  };
}

// RF-28 / RF-69: la escala del analista. null = no configuró ninguna (CVSS).
// RF-71: con los plazos que se pasen (por defecto, los recomendados).
function escalaRepositoryFalso(
  escala: EscalaDeClasificacion | null = null,
  plazos: PlazosDeRemediacion = PlazosDeRemediacion.RECOMENDADOS
): EscalaDeClasificacionRepository {
  return {
    obtener: jest.fn().mockResolvedValue(escala ? { escala, plazos } : null),
    guardar: jest.fn().mockResolvedValue(undefined),
    eliminar: jest.fn().mockResolvedValue(undefined)
  };
}

function auditoriaRepositoryFalso(): AuditoriaRepository {
  return {
    registrar: jest.fn().mockResolvedValue(undefined),
    listar: jest.fn().mockResolvedValue([])
  };
}

function analistaRepositoryFalso(): AnalistaRepository {
  const analista = new Analista('analista-A', 'Ana Torres', new Correo('ana@example.com'), 'hash', 'analista');
  return {
    guardar: jest.fn().mockResolvedValue(undefined),
    buscarPorCorreo: jest.fn().mockResolvedValue(null),
    buscarPorId: jest.fn().mockResolvedValue(analista),
    eliminar: jest.fn().mockResolvedValue(undefined),
    actualizarUmbralCritico: jest.fn().mockResolvedValue(undefined),
    obtenerUmbralCritico: jest.fn().mockResolvedValue(null),
    listarTodos: jest.fn().mockResolvedValue([])
  };
}

// El puerto tiene una sola entrada para el informe completo
// (generarInformeEnFormato): el fake devuelve un archivo cuyo contenido dice
// con qué formato se lo llamó, y guarda los datos recibidos.
function generadorDeInformesFalso(): jest.Mocked<GeneradorDeInformes> & { datosRecibidos: DatosInforme[] } {
  const datosRecibidos: DatosInforme[] = [];
  return {
    datosRecibidos,
    generarInformeEnFormato: jest.fn(async (informe: InformeSolicitado, formato: FormatoDeInforme) => {
      if (informe.pipeline === 'cvss') datosRecibidos.push(informe.datos);
      return { contenido: Buffer.from(`${formato}-falso`), tipoMime: `tipo/${formato}`, extension: formato };
    }),
    generarResumenEjecutivo: jest.fn(async (datos: DatosInforme) => { datosRecibidos.push(datos); return Buffer.from('resumen-falso'); })
  };
}

const dataset = [
  new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j', new TipoAccesoValue('Sí')),
  new Vulnerabilidad('2', new IdentificadorCVE('CVE-2021-35587'), new CvssScore(9.8), 'OpenSSL', new TipoAccesoValue('No')),
  new Vulnerabilidad('3', new IdentificadorCVE('CVE-2021-34527'), new CvssScore(7.8), 'Microsoft Windows', new TipoAccesoValue('Sí')),
  new Vulnerabilidad('4', new IdentificadorCVE('CVE-2021-20021'), new CvssScore(5.5), 'Nginx', new TipoAccesoValue('No'))
];
const scores = [10.0, 9.8, 7.8, 5.5];

describe('GenerarInforme', () => {
  test('formato pdf: arma los datos correctos y pide el informe del pipeline CVSS en ese formato', async () => {
    const geradorDeInformes = generadorDeInformesFalso();
    const usecase = new GenerarInforme(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalaRepositoryFalso());

    const resultado = await usecase.ejecutar('pdf', 'analista-A');

    expect(resultado.contenido.toString()).toBe('pdf-falso');
    expect(geradorDeInformes.generarInformeEnFormato).toHaveBeenCalledTimes(1);
    expect(geradorDeInformes.generarInformeEnFormato).toHaveBeenCalledWith(expect.objectContaining({ pipeline: 'cvss' }), 'pdf', {});

    const datos = geradorDeInformes.datosRecibidos[0];
    expect(datos.totalVulnerabilidades).toBe(4);
    expect(datos.resumenEstadistico.media).toBeCloseTo(calcularMedia(scores), 10);
    expect(datos.resumenEstadistico.mediana).toBeCloseTo(calcularMediana(scores), 10);
    expect(datos.comparacionAccesoRemotoLocal).toEqual({
      mediaA: 8.9,
      mediaB: 7.65,
      diferenciaMedias: 1.25,
      sdA: 1.5556349186104046,
      sdB: 3.040559159102155,
      // RecopilarDatosDeInforme.ts llama a compararGrupos sin pasar
      // etiquetas (fuera de alcance de M-08) — default 'A'/'B', campo que
      // este flujo no lee (ver interpretarComparacionAcceso).
      categoriaConMayorPromedio: 'A'
    });
    expect(datos.rankingUrgencia).toHaveLength(4);
    expect(datos.rankingUrgencia[0].vulnerabilidad.cve.valor).toBe('CVE-2021-44228');
    expect(datos.interpretacion).toHaveLength(4);
    expect(datos.generadoEn).toBeInstanceOf(Date);
    expect(datos.generadoPara).toBe('Ana Torres');
  });

  test.each(['docx', 'html', 'latex', 'xlsx'] as const)('formato %s: pasa el formato pedido tal cual al generador y devuelve su archivo', async (formato) => {
    const geradorDeInformes = generadorDeInformesFalso();
    const usecase = new GenerarInforme(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalaRepositoryFalso());

    const resultado = await usecase.ejecutar(formato, 'analista-A');

    expect(resultado).toEqual({ contenido: Buffer.from(`${formato}-falso`), tipoMime: `tipo/${formato}`, extension: formato });
    expect(geradorDeInformes.generarInformeEnFormato).toHaveBeenCalledWith(expect.objectContaining({ pipeline: 'cvss' }), formato, {});
  });

  test('RF-80: la opción de adjuntar gráficos llega al generador', async () => {
    const geradorDeInformes = generadorDeInformesFalso();
    const usecase = new GenerarInforme(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalaRepositoryFalso());

    await usecase.ejecutar('pdf', 'analista-A', { adjuntarGraficos: true });

    expect(geradorDeInformes.generarInformeEnFormato).toHaveBeenCalledWith(expect.anything(), 'pdf', { adjuntarGraficos: true });
  });

  test('si el analista del token ya no existe, usa un nombre por defecto en vez de fallar', async () => {
    const geradorDeInformes = generadorDeInformesFalso();
    const analistaRepository: AnalistaRepository = { ...analistaRepositoryFalso(), buscarPorId: jest.fn().mockResolvedValue(null) };
    const usecase = new GenerarInforme(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepository, escalaRepositoryFalso());

    await usecase.ejecutar('pdf', 'analista-borrado');

    expect(geradorDeInformes.datosRecibidos[0].generadoPara).toBe('Analista SIADE');
  });

  describe('RF-28 / RF-69: clasifica con la escala del analista', () => {
    // 8.6 y 8.9 son Alto con CVSS y Crítico con "Crítico desde 8.5"; la media
    // (8.55) también cruza el corte.
    const catalogo = [
      new Vulnerabilidad('1', new IdentificadorCVE('CVE-2024-00001'), new CvssScore(8.6), 'A', new TipoAccesoValue('Sí')),
      new Vulnerabilidad('2', new IdentificadorCVE('CVE-2024-00002'), new CvssScore(8.9), 'B', new TipoAccesoValue('No')),
      new Vulnerabilidad('3', new IdentificadorCVE('CVE-2024-00003'), new CvssScore(9.5), 'C', new TipoAccesoValue('Sí')),
      new Vulnerabilidad('4', new IdentificadorCVE('CVE-2024-00004'), new CvssScore(7.2), 'D', new TipoAccesoValue('No'))
    ];
    const critico85 = EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 });

    async function datosCon(escala: EscalaDeClasificacion | null) {
      const geradorDeInformes = generadorDeInformesFalso();
      const escalas = escalaRepositoryFalso(escala);
      const usecase = new GenerarInforme(repoFalso(catalogo), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalas);
      await usecase.ejecutar('pdf', 'analista-A');
      expect(escalas.obtener).toHaveBeenCalledWith('analista-A');
      return geradorDeInformes.datosRecibidos[0];
    }

    test('RF-71: los plazos guardados del analista llegan al informe y la interpretación los nombra', async () => {
      const geradorDeInformes = generadorDeInformesFalso();
      const propios = PlazosDeRemediacion.personalizados({ Crítico: 3, Alto: 15, Moderado: 60, Bajo: 120 });
      const usecase = new GenerarInforme(
        repoFalso(catalogo),
        geradorDeInformes,
        auditoriaRepositoryFalso(),
        analistaRepositoryFalso(),
        escalaRepositoryFalso(critico85, propios)
      );
      await usecase.ejecutar('pdf', 'analista-A');
      const datos = geradorDeInformes.datosRecibidos[0];

      expect(datos.plazosDeRemediacion.esIgualA(propios)).toBe(true);
      expect(datos.interpretacion[3]).toContain('según el plazo propio del analista deben remediarse en un máximo de 3 días');
    });

    test('sin escala configurada: CVSS, y el informe lo dice', async () => {
      const datos = await datosCon(null);

      expect(datos.escalaDeClasificacion.esCvss).toBe(true);
      expect(datos.plazosDeRemediacion.sonLosRecomendados).toBe(true);
      expect(datos.graficos.barrasSeveridad).toEqual([
        { etiqueta: 'Bajo', valor: 0 },
        { etiqueta: 'Moderado', valor: 0 },
        { etiqueta: 'Alto', valor: 3 },
        { etiqueta: 'Crítico', valor: 1 }
      ]);
      expect(datos.interpretacion[0]).toContain('nivel de riesgo Alto (Escala CVSS (por defecto))');
    });

    test('con "Crítico desde 8.5": conteos, filas, ranking y nivel promedio salen de esa escala', async () => {
      const datos = await datosCon(critico85);

      expect(datos.escalaDeClasificacion.esIgualA(critico85)).toBe(true);
      const conteos = [
        { etiqueta: 'Bajo', valor: 0 },
        { etiqueta: 'Moderado', valor: 0 },
        { etiqueta: 'Alto', valor: 1 },
        { etiqueta: 'Crítico', valor: 3 }
      ];
      expect(datos.graficos.barrasSeveridad).toEqual(conteos);
      expect(datos.graficos.pastelSeveridad).toEqual(conteos);
      expect(datos.muestraDeRegistros.primeros.map((fila) => fila.nivelDeRiesgo)).toEqual(['Crítico', 'Crítico', 'Crítico', 'Alto']);
      expect(datos.anexoDataset.filas.map((fila) => fila.nivelDeRiesgo)).toEqual(['Crítico', 'Crítico', 'Crítico', 'Alto']);
      const nivelDelRanking = new Map(datos.rankingUrgencia.map((entrada) => [entrada.vulnerabilidad.cve.valor, entrada.nivelDeRiesgo]));
      expect(nivelDelRanking.get('CVE-2024-00001')).toBe('Crítico');
      expect(nivelDelRanking.get('CVE-2024-00004')).toBe('Alto');
      expect(datos.interpretacion[0]).toContain(
        'nivel de riesgo Crítico (Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 8.5)'
      );
      expect(datos.interpretacion[3]).toContain('Se identificaron 3 vulnerabilidad(es) de riesgo Crítico');
    });
  });
});
