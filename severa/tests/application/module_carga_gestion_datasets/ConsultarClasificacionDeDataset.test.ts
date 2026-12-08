import { ConsultarClasificacionDeDataset } from '../../../src/application/usecases/module_carga_gestion_datasets/ConsultarClasificacionDeDataset';
import { DatasetGenericoRepository } from '../../../src/application/ports/out/persistencia/repositorios/DatasetGenericoRepository';
import { DatasetGenerico } from '../../../src/domain/entities/DatasetGenerico';
import { RegistroDatasetGenerico } from '../../../src/domain/entities/RegistroDatasetGenerico';
import { DatasetGenericoNoEncontradoError } from '../../../src/domain/errors/DatasetGenericoNoEncontradoError';
import { ColumnaDeDatasetInvalidaError } from '../../../src/domain/errors/ColumnaDeDatasetInvalidaError';
import { CriterioDeClasificacionValue } from '../../../src/domain/shared/value-objects/CriterioDeClasificacion';

function repositorioFalso(dataset: DatasetGenerico | null, registros: RegistroDatasetGenerico[]): DatasetGenericoRepository {
  return {
    buscarPorId: jest.fn().mockResolvedValue(dataset),
    listarRegistros: jest.fn().mockResolvedValue(registros)
  } as unknown as DatasetGenericoRepository;
}

const COLUMNAS = ['Activo', 'Puntaje', 'Impacto'];
const registros = [
  { Activo: 'Router', Puntaje: 3, Impacto: 2 },
  { Activo: 'Switch', Puntaje: 8, Impacto: 1 },
  { Activo: 'Firewall', Puntaje: 8, Impacto: 5 },
  { Activo: 'Hub', Puntaje: null, Impacto: 4 }
].map((valores, indice) => new RegistroDatasetGenerico(`r${indice}`, 'd1', 'analista-A', valores, new Date(), indice));

const escala = CriterioDeClasificacionValue.numerica('Puntaje', [
  { minimo: 0, etiqueta: 'Bajo' },
  { minimo: 7, etiqueta: 'Alto' }
]);

function dataset(criterio: CriterioDeClasificacionValue | null): DatasetGenerico {
  return new DatasetGenerico('d1', 'analista-A', 'activos.csv', COLUMNAS, 'archivo', null, 0, new Date(), criterio, null);
}

describe('ConsultarClasificacionDeDataset — RF-139 / RF-69 / RF-70', () => {
  test('aplica el criterio guardado: conteo por nivel y ranking de mayor a menor', async () => {
    const casoDeUso = new ConsultarClasificacionDeDataset(repositorioFalso(dataset(escala), registros));

    const resultado = await casoDeUso.ejecutar('d1', 'analista-A');

    expect(resultado.criterio).toMatchObject({ nombreColumna: 'Puntaje', tipo: 'numerica' });
    expect(resultado.columnasNumericas).toEqual([
      { nombre: 'Puntaje', minimo: 3, maximo: 8 },
      { nombre: 'Impacto', minimo: 1, maximo: 5 }
    ]);
    expect(resultado.clasificacion?.niveles).toEqual([
      { etiqueta: 'Alto', desde: 7, cantidad: 2 },
      { etiqueta: 'Bajo', desde: 0, cantidad: 1 }
    ]);
    expect(resultado.clasificacion?.sinClasificar).toBe(1);
    // Empate en 8 sin desempate: orden original (Switch antes que Firewall).
    expect(resultado.clasificacion?.ranking.map((puesto) => puesto.valores.Activo)).toEqual(['Switch', 'Firewall', 'Router']);
  });

  test('con desempate, el empate se decide por esa columna; el límite recorta solo el ranking', async () => {
    const casoDeUso = new ConsultarClasificacionDeDataset(repositorioFalso(dataset(escala), registros));

    const resultado = await casoDeUso.ejecutar('d1', 'analista-A', { desempate: 'Impacto', limite: 1 });

    expect(resultado.clasificacion?.ranking.map((puesto) => puesto.valores.Activo)).toEqual(['Firewall']);
    expect(resultado.clasificacion?.total).toBe(4);
  });

  test('sin criterio guardado devuelve las columnas numéricas y ninguna clasificación', async () => {
    const casoDeUso = new ConsultarClasificacionDeDataset(repositorioFalso(dataset(null), registros));

    const resultado = await casoDeUso.ejecutar('d1', 'analista-A');

    expect(resultado.criterio).toBeNull();
    expect(resultado.clasificacion).toBeNull();
    expect(resultado.columnasNumericas.map((columna) => columna.nombre)).toEqual(['Puntaje', 'Impacto']);
  });

  test('rechaza un desempate que no es numérico o que es la misma columna que clasifica', async () => {
    const casoDeUso = new ConsultarClasificacionDeDataset(repositorioFalso(dataset(escala), registros));

    await expect(casoDeUso.ejecutar('d1', 'analista-A', { desempate: 'Activo' })).rejects.toThrow(ColumnaDeDatasetInvalidaError);
    await expect(casoDeUso.ejecutar('d1', 'analista-A', { desempate: 'Puntaje' })).rejects.toThrow(ColumnaDeDatasetInvalidaError);
  });

  test('dataset inexistente o ajeno', async () => {
    const casoDeUso = new ConsultarClasificacionDeDataset(repositorioFalso(null, []));

    await expect(casoDeUso.ejecutar('d1', 'analista-B')).rejects.toThrow(DatasetGenericoNoEncontradoError);
  });
});
