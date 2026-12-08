import {
  CierreDeImportacion,
  ImportacionDelCatalogo,
  ImportacionDeshecha,
  ImportacionesDelCatalogoRepository
} from '../../src/application/ports/out/persistencia/repositorios/ImportacionesDelCatalogoRepository';
import { ImportacionNoEncontradaError } from '../../src/domain/errors/ImportacionNoEncontradaError';

// Doble en memoria del registro de importaciones del catálogo (RF-22). No
// mira el catálogo: los conteos de cada importación los fija el test con
// `cambiosDeLaProxima` (por defecto, la importación no cambia nada y no se
// guarda, igual que en Postgres).
export class ImportacionesDelCatalogoRepositoryEnMemoria implements ImportacionesDelCatalogoRepository {
  private siguienteId = 1;
  private readonly registradas: Array<ImportacionDelCatalogo & { analistaId: string; cerrada: boolean }> = [];
  cambiosDeLaProxima = { agregadas: 0, actualizadas: 0 };
  readonly olvidadasDe: string[] = [];

  async iniciar(analistaId: string, origen: string, fecha: Date): Promise<number> {
    const id = this.siguienteId++;
    this.registradas.push({ id, analistaId, origen, fecha, agregadas: 0, actualizadas: 0, cerrada: false });
    return id;
  }

  async finalizar(importacionId: number, analistaId: string, maximo: number): Promise<CierreDeImportacion> {
    const registrada = this.registradas.find((r) => r.id === importacionId)!;
    const { agregadas, actualizadas } = this.cambiosDeLaProxima;
    if (agregadas + actualizadas === 0) {
      this.registradas.splice(this.registradas.indexOf(registrada), 1);
      return { agregadas, actualizadas, sinCambios: true, descartadas: [] };
    }
    Object.assign(registrada, { agregadas, actualizadas, cerrada: true });
    const delAnalista = this.delAnalista(analistaId);
    const descartadas = delAnalista.slice(maximo);
    for (const d of descartadas) {
      this.registradas.splice(this.registradas.indexOf(d), 1);
    }
    return {
      agregadas,
      actualizadas,
      sinCambios: false,
      descartadas: descartadas.map(({ id, origen, fecha }) => ({ id, origen, fecha }))
    };
  }

  async listar(analistaId: string): Promise<ImportacionDelCatalogo[]> {
    return this.delAnalista(analistaId).map(({ id, origen, fecha, agregadas, actualizadas }) => ({
      id,
      origen,
      fecha,
      agregadas,
      actualizadas
    }));
  }

  async deshacerDesde(analistaId: string, importacionId: number): Promise<ImportacionDeshecha[]> {
    const delAnalista = this.delAnalista(analistaId);
    const posicion = delAnalista.findIndex((r) => r.id === importacionId);
    if (posicion < 0) {
      throw new ImportacionNoEncontradaError();
    }
    const deshechas = delAnalista.slice(0, posicion + 1);
    for (const d of deshechas) {
      this.registradas.splice(this.registradas.indexOf(d), 1);
    }
    return deshechas.map(({ id, origen, fecha, agregadas, actualizadas }) => ({
      id,
      origen,
      fecha,
      quitadas: agregadas,
      restauradas: actualizadas
    }));
  }

  async olvidarTodas(analistaId: string): Promise<void> {
    this.olvidadasDe.push(analistaId);
    for (const r of this.delAnalista(analistaId)) {
      this.registradas.splice(this.registradas.indexOf(r), 1);
    }
  }

  private delAnalista(analistaId: string) {
    return this.registradas.filter((r) => r.analistaId === analistaId).sort((a, b) => b.id - a.id);
  }
}
