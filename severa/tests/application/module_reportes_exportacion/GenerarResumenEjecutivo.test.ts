import { PlazosDeRemediacion } from '../../../src/domain/shared/value-objects/PlazosDeRemediacion';
import { GenerarResumenEjecutivo } from '../../../src/application/usecases/module_reportes_exportacion/GenerarResumenEjecutivo';
import { EscalaDeClasificacion } from '../../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { EscalaDeClasificacionRepository } from '../../../src/application/ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { VulnerabilidadRepository } from '../../../src/application/ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { AuditoriaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { AnalistaRepository } from '../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import { Analista } from '../../../src/domain/entities/Analista';
import { Correo } from '../../../src/domain/shared/value-objects/Correo';
import { GeneradorDeInformes, DatosInforme } from '../../../src/application/ports/out/reportes/GeneradorDeInformes';
import { Vulnerabilidad } from '../../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../src/domain/shared/value-objects/TipoAcceso';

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

const dataset = [
  new Vulnerabilidad('1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(10.0), 'Apache Log4j', new TipoAccesoValue('Sí')),
  new Vulnerabilidad('2', new IdentificadorCVE('CVE-2021-35587'), new CvssScore(9.8), 'OpenSSL', new TipoAccesoValue('No')),
  new Vulnerabilidad('3', new IdentificadorCVE('CVE-2021-34527'), new CvssScore(7.8), 'Microsoft Windows', new TipoAccesoValue('Sí')),
  new Vulnerabilidad('4', new IdentificadorCVE('CVE-2021-20021'), new CvssScore(5.5), 'Nginx', new TipoAccesoValue('No'))
];

describe('GenerarResumenEjecutivo', () => {
  test('arma los datos y llama únicamente a generarResumenEjecutivo', async () => {
    let datosRecibidos: DatosInforme | undefined;
    const geradorDeInformes: GeneradorDeInformes = {
      generarInformeEnFormato: jest.fn(),
      generarResumenEjecutivo: jest.fn(async (datos: DatosInforme) => { datosRecibidos = datos; return Buffer.from('resumen-falso'); })
    };

    const usecase = new GenerarResumenEjecutivo(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalaRepositoryFalso());
    const resultado = await usecase.ejecutar('analista-A');

    expect(resultado.toString()).toBe('resumen-falso');
    expect(geradorDeInformes.generarResumenEjecutivo).toHaveBeenCalledTimes(1);
    expect(geradorDeInformes.generarInformeEnFormato).not.toHaveBeenCalled();
    expect(datosRecibidos?.totalVulnerabilidades).toBe(4);
    // RF-28 / RF-69: sin escala configurada, la de CVSS, explícita en los datos.
    expect(datosRecibidos?.escalaDeClasificacion.esCvss).toBe(true);
    expect(datosRecibidos?.interpretacion).toHaveLength(4);
    expect(datosRecibidos?.generadoPara).toBe('Ana Torres');
  });

  test('RF-28 / RF-69: el resumen clasifica con la escala del analista', async () => {
    let datosRecibidos: DatosInforme | undefined;
    const geradorDeInformes: GeneradorDeInformes = {
      generarInformeEnFormato: jest.fn(),
      generarResumenEjecutivo: jest.fn(async (datos: DatosInforme) => { datosRecibidos = datos; return Buffer.from('resumen-falso'); })
    };
    const critico85 = EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 });

    await new GenerarResumenEjecutivo(repoFalso(dataset), geradorDeInformes, auditoriaRepositoryFalso(), analistaRepositoryFalso(), escalaRepositoryFalso(critico85)).ejecutar('analista-A');

    expect(datosRecibidos?.escalaDeClasificacion.esIgualA(critico85)).toBe(true);
  });
});
