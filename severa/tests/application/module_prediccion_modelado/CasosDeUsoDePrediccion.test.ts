import {
  AjustarModelosDePrediccion,
  ElegirModeloDePrediccion,
  EvaluarAptitudParaPrediccion,
  PredecirConModelo
} from '../../../src/application/usecases/module_prediccion_modelado/CasosDeUsoDePrediccion';
import { SesionAnalisisStoreEnMemoria } from '../../../src/infrastructure/adapters/out/dataset/SesionAnalisisStoreEnMemoria';
import { DatasetGenericoRepositoryEnMemoria, cargarDatasetDePrueba } from '../../dobles/DatasetGenericoRepositoryEnMemoria';
import { DefinirVariableObjetivo } from '../../../src/application/usecases/module_deteccion_variables/DefinirVariableObjetivo';
import { PrediccionNoDisponibleError, SinModeloDePrediccionElegidoError } from '../../../src/domain/errors/PrediccionErrors';
import { ColumnaDeDatasetInvalidaError } from '../../../src/domain/errors/ColumnaDeDatasetInvalidaError';
import { SesionAnalisisNoEncontradaError } from '../../../src/domain/errors/SesionAnalisisNoEncontradaError';

// Caso A del material académico, más una categórica y una fila incompleta.
const COLUMNAS = {
  X: [1, 1.6, 2, 2.5, 3, 3.5, 4],
  Y: [1, 2, 2.5, 3, 3.5, 4, null],
  grupo: ['a', 'b', 'a', 'b', 'a', 'b', 'a']
};

async function preparar() {
  const repositorio = new DatasetGenericoRepositoryEnMemoria();
  const store = new SesionAnalisisStoreEnMemoria();
  const { sesionId } = await cargarDatasetDePrueba(repositorio, store, { columnas: COLUMNAS });
  return {
    repositorio,
    store,
    sesionId,
    aptitud: new EvaluarAptitudParaPrediccion(store, repositorio),
    ajustar: new AjustarModelosDePrediccion(store),
    elegir: new ElegirModeloDePrediccion(store),
    predecir: new PredecirConModelo(store)
  };
}

describe('M-16 — casos de uso de predicción', () => {
  test('RF-125: sugiere la objetivo confirmada en RF-110 y ordena las predictoras por |r|', async () => {
    const { repositorio, store, sesionId, aptitud } = await preparar();
    await new DefinirVariableObjetivo(store, repositorio).ejecutar('analista-A', sesionId, 'Y');

    const resultado = await aptitud.ejecutar('analista-A', sesionId);

    expect(resultado.objetivoSugerida).toBe('Y');
    expect(resultado.objetivo).toBe('Y');
    expect(resultado.tipoDeProblema).toBe('regresion');
    expect(resultado.predictoras.map((p) => p.nombre)).toEqual(['X']);
    expect(resultado.predictoras[0].r).toBeCloseTo(0.9928, 3);
    expect(resultado.modeloElegido).toBeNull();
  });

  test('RF-126: con una objetivo categórica responde «Clasificación no disponible»', async () => {
    const { sesionId, aptitud, ajustar } = await preparar();

    const resultado = await aptitud.ejecutar('analista-A', sesionId, 'grupo');

    expect(resultado.mensajeNoDisponible).toBe('Clasificación no disponible: no hay método autorizado en el material académico');
    await expect(ajustar.ejecutar('analista-A', sesionId, { objetivo: 'grupo', predictoras: ['X'] })).rejects.toThrow(PrediccionNoDisponibleError);
  });

  test('RF-127: una predictora ajusta los cinco modelos con los registros completos y sugiere el de mayor R² ajustado', async () => {
    const { sesionId, ajustar } = await preparar();

    const resultado = await ajustar.ejecutar('analista-A', sesionId, { objetivo: 'Y', predictoras: ['X'] });

    expect(resultado.n).toBe(6);
    expect(resultado.descartados).toBe(1);
    expect(resultado.modelos).toHaveLength(5);
    expect(resultado.sugerido).toBe('parabolico');
  });

  test('valida la selección: predictora no numérica o igual a la objetivo', async () => {
    const { sesionId, ajustar } = await preparar();

    await expect(ajustar.ejecutar('analista-A', sesionId, { objetivo: 'Y', predictoras: ['grupo'] })).rejects.toThrow(ColumnaDeDatasetInvalidaError);
    await expect(ajustar.ejecutar('analista-A', sesionId, { objetivo: 'Y', predictoras: ['Y'] })).rejects.toThrow(ColumnaDeDatasetInvalidaError);
  });

  test('sección 7: el analista elige un modelo y predice; fuera del rango se marca extrapolación y todo queda en la sesión', async () => {
    const { store, sesionId, elegir, predecir, aptitud } = await preparar();
    await expect(predecir.ejecutar('analista-A', sesionId, [2.2])).rejects.toThrow(SinModeloDePrediccionElegidoError);

    await elegir.ejecutar('analista-A', sesionId, { objetivo: 'Y', predictoras: ['X'], modelo: 'lineal' });
    const dentro = await predecir.ejecutar('analista-A', sesionId, [2.2]);
    const fuera = await predecir.ejecutar('analista-A', sesionId, [10]);

    expect(dentro.yEstimado).toBeCloseTo(2.589, 3);
    expect(dentro.extrapolacion).toBe(false);
    expect(fuera.extrapolacion).toBe(true);
    expect(fuera.fueraDeRango).toEqual([{ predictora: 'X', valor: 10, minimo: 1, maximo: 3.5 }]);
    expect(store.obtener('analista-A', sesionId)?.prediccion?.predicciones).toHaveLength(2);
    expect((await aptitud.ejecutar('analista-A', sesionId)).modeloElegido?.modelo).toBe('lineal');
  });

  test('un modelo no aplicable no se puede elegir, y un valor que el modelo no evalúa (ln de 0) se rechaza', async () => {
    const { sesionId, elegir, predecir } = await preparar();
    await elegir.ejecutar('analista-A', sesionId, { objetivo: 'Y', predictoras: ['X'], modelo: 'logaritmico' });

    await expect(predecir.ejecutar('analista-A', sesionId, [0])).rejects.toThrow(PrediccionNoDisponibleError);
  });

  test('la sesión de otro analista no existe', async () => {
    const { sesionId, aptitud } = await preparar();
    await expect(aptitud.ejecutar('analista-B', sesionId)).rejects.toThrow(SesionAnalisisNoEncontradaError);
  });
});
