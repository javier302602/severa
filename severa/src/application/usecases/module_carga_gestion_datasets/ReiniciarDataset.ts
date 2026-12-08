import { VulnerabilidadRepository } from '../../ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { ImportacionesDelCatalogoRepository } from '../../ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';
import { ReiniciarDatasetUseCase, ResumenReinicioDataset } from '../../ports/in/module_carga_gestion_datasets/ReiniciarDatasetUseCase';

// "Restablecer mis datos": borra SOLO las vulnerabilidades del analista que
// la invoca, para permitirle cargar un dataset nuevo sin arrastrar el
// anterior. Con la multi-tenancy de este módulo (migración 006), ya no hace
// falta que esto sea una acción administrativa — un analista nunca puede
// borrar datos de otro, porque eliminarTodas(analistaId) ya viene acotado al
// propio catálogo (ver PostgresVulnerabilidadRepository.eliminarTodas).
//
// Alcance confirmado: solo borra las filas propias de `vulnerabilidades`. No
// toca `filtros_favoritos` ni `notificaciones` — ninguna de las dos
// referencia vulnerabilidades (ambas referencian analista_id directamente,
// ver migraciones 004/005), así que no quedan filas huérfanas por limpiar.
export class ReiniciarDataset implements ReiniciarDatasetUseCase {
  constructor(
    private readonly vulnerabilidadRepository: VulnerabilidadRepository,
    private readonly importaciones: ImportacionesDelCatalogoRepository
  ) {}

  async ejecutar(analistaId: string): Promise<ResumenReinicioDataset> {
    const eliminados = await this.vulnerabilidadRepository.eliminarTodas(analistaId);
    // RF-22: con el catálogo vacío, las importaciones registradas ya no
    // tienen sobre qué deshacerse.
    await this.importaciones.olvidarTodas(analistaId);
    return { eliminados };
  }
}
