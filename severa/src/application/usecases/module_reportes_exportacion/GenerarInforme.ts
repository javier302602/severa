import { GenerarInformeUseCase } from '../../ports/in/module_reportes_exportacion/GenerarInformeUseCase';
import { VulnerabilidadRepository } from '../../ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { AuditoriaRepository } from '../../ports/out/persistencia/repositorios/AuditoriaRepository';
import { AnalistaRepository } from '../../ports/out/persistencia/repositorios/AnalistaRepository';
import { GeneradorDeInformes, ArchivoGenerado, FormatoDeInforme, OpcionesDeInforme } from '../../ports/out/reportes/GeneradorDeInformes';
import { EscalaDeClasificacionRepository } from '../../ports/out/persistencia/repositorios/EscalaDeClasificacionRepository';
import { recopilarDatosDeInforme } from './RecopilarDatosDeInforme';
import { escalaVigente } from '../module_priorizacion_clasificacion/EscalaDeClasificacion';
import { resolverNombreAnalistaParaInforme } from '../../utils/ResolverNombreAnalistaParaInforme';

export class GenerarInforme implements GenerarInformeUseCase {
  constructor(
    private readonly vulnerabilidadRepository: VulnerabilidadRepository,
    private readonly geradorDeInformes: GeneradorDeInformes,
    private readonly auditoriaRepository: AuditoriaRepository,
    private readonly analistaRepository: AnalistaRepository,
    // RF-28 / RF-69 y RF-71: el informe clasifica con la escala del analista
    // y usa sus plazos de remediación.
    private readonly escalaDeClasificacionRepository: EscalaDeClasificacionRepository
  ) {}

  async ejecutar(formato: FormatoDeInforme, analistaId: string, opciones: OpcionesDeInforme = {}): Promise<ArchivoGenerado> {
    const generadoPara = await resolverNombreAnalistaParaInforme(this.analistaRepository, analistaId);
    const { escala, plazos } = await escalaVigente(this.escalaDeClasificacionRepository, analistaId);
    const datos = await recopilarDatosDeInforme(
      this.vulnerabilidadRepository,
      this.auditoriaRepository,
      generadoPara,
      analistaId,
      escala,
      plazos
    );

    return this.geradorDeInformes.generarInformeEnFormato({ pipeline: 'cvss', datos }, formato, opciones);
  }
}
