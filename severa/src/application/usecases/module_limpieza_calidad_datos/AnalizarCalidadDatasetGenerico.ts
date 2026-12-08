import {
  AnalizarCalidadDatasetGenericoUseCase,
  OpcionesAnalisisCalidad,
  ResultadoAnalisisCalidad
} from '../../ports/in/module_limpieza_calidad_datos/AnalizarCalidadDatasetGenericoUseCase';
import { SesionAnalisisStore } from '../../ports/out/dataset/SesionAnalisisStore';
import { analizarDataset, detectarFilasIncompletas, detectarFilasDuplicadas, validarRango } from '../../../domain/services/data-cleaning/CalidadDeDatosGenerico';
import { SesionAnalisisNoEncontradaError } from '../../../domain/errors/SesionAnalisisNoEncontradaError';
import { ColumnaDeDatasetInvalidaError } from '../../../domain/errors/ColumnaDeDatasetInvalidaError';

const UMBRAL_FILA_INCOMPLETA_DEFECTO = 50;

// M-15 (RF-114/RF-116/RF-117), Ronda 1. Solo detección/diagnóstico
// configurable — nada de esto persiste un dataset "procesado" ni imputa
// nada, eso es RF-120/121/122/123, Ronda 2 (deliberadamente fuera de
// alcance acá).
export class AnalizarCalidadDatasetGenerico implements AnalizarCalidadDatasetGenericoUseCase {
  constructor(private readonly sesionAnalisisStore: SesionAnalisisStore) {}

  async ejecutar(analistaId: string, sesionId: string, opciones: OpcionesAnalisisCalidad): Promise<ResultadoAnalisisCalidad> {
    const datos = this.sesionAnalisisStore.obtener(analistaId, sesionId);
    if (!datos) {
      throw new SesionAnalisisNoEncontradaError();
    }

    const umbralFilaIncompleta = opciones.umbralFilaIncompleta ?? UMBRAL_FILA_INCOMPLETA_DEFECTO;
    if (!Number.isFinite(umbralFilaIncompleta) || umbralFilaIncompleta < 0 || umbralFilaIncompleta > 100) {
      throw new Error('umbralFilaIncompleta debe ser un número entre 0 y 100');
    }

    // RF-116: sin columnasClave, se comparan TODAS las columnas — mismo
    // criterio (y mismo total) que contarFilasDuplicadas() usa siempre para
    // el diagnóstico embebido en /analizar.
    const columnasClave = opciones.columnasClave ?? datos.columnas;
    columnasClave.forEach((columna) => {
      if (!datos.columnas.includes(columna)) {
        throw new ColumnaDeDatasetInvalidaError(`La columna clave "${columna}" no existe en este dataset`);
      }
    });

    const diagnostico = analizarDataset(datos.columnas, datos.filas, datos.tiposCorregidos);
    const filasIncompletas = detectarFilasIncompletas(datos.columnas, datos.filas, umbralFilaIncompleta);
    const duplicados = detectarFilasDuplicadas(columnasClave, datos.filas);
    const validar = (columna: string, minimo: number | undefined, maximo: number | undefined) =>
      this.validarUnRango(columna, minimo, maximo, datos.columnas, datos.filas, diagnostico);
    const validacionRango = opciones.rangoColumna === undefined ? undefined : validar(opciones.rangoColumna, opciones.rangoMinimo, opciones.rangoMaximo);
    // RF-117: varias columnas, cada una con su rango (pantalla de Calidad).
    const validacionesRango = opciones.rangos?.map((rango) => validar(rango.columna, rango.minimo, rango.maximo));

    return { diagnostico, filasIncompletas, duplicados, validacionRango, ...(validacionesRango ? { validacionesRango } : {}) };
  }

  private validarUnRango(
    columna: string,
    minimo: number | undefined,
    maximo: number | undefined,
    columnasDelDataset: string[],
    filas: Array<Record<string, unknown>>,
    diagnostico: ReturnType<typeof analizarDataset>
  ) {
    if (!columnasDelDataset.includes(columna)) {
      throw new ColumnaDeDatasetInvalidaError(`La columna "${columna}" no existe en este dataset`);
    }

    if (minimo === undefined || maximo === undefined) {
      throw new Error('Debe indicar rangoMinimo y rangoMaximo junto con rangoColumna');
    }
    if (!Number.isFinite(minimo) || !Number.isFinite(maximo)) {
      throw new Error('rangoMinimo y rangoMaximo deben ser números finitos');
    }
    if (minimo > maximo) {
      throw new Error('rangoMinimo no puede ser mayor que rangoMaximo');
    }

    // RF-117: solo columnas numéricas esta ronda (decisión tomada al
    // planear) — se usa el tipo ya calculado en el mismo diagnóstico, sin
    // volver a inferirlo.
    const columnaInfo = diagnostico.columnas.find((info) => info.nombre === columna);
    if (!columnaInfo || columnaInfo.tipo !== 'numerica') {
      throw new ColumnaDeDatasetInvalidaError(`La columna "${columna}" no es numérica`);
    }

    return validarRango(columna, filas, minimo, maximo);
  }
}
