import request from 'supertest';
import jwt from 'jsonwebtoken';
import { compararModelos, ajustarModelo } from '../../../../../../../../src/domain/services/prediction/ModelosDeRegresion';
import { PrediccionNoDisponibleError } from '../../../../../../../../src/domain/errors/PrediccionErrors';
import { SesionAnalisisNoEncontradaError } from '../../../../../../../../src/domain/errors/SesionAnalisisNoEncontradaError';

jest.mock('../../../../../../../../src/infrastructure/config/container', () => ({
  container: {
    evaluarAptitudParaPrediccionUseCase: { ejecutar: jest.fn() },
    ajustarModelosDePrediccionUseCase: { ejecutar: jest.fn() },
    elegirModeloDePrediccionUseCase: { ejecutar: jest.fn() },
    predecirConModeloUseCase: { ejecutar: jest.fn() }
  }
}));

import { createApp } from '../../../../../../../../src/infrastructure/config/app';
import { config } from '../../../../../../../../src/infrastructure/config/env';
import { container } from '../../../../../../../../src/infrastructure/config/container';

const app = createApp();
const token = jwt.sign({ sub: 'analista-A', rol: 'analista' }, config.jwtSecret, { expiresIn: '1h' });
const conHttps = (req: request.Test) => req.set('x-forwarded-proto', 'https').set('Authorization', `Bearer ${token}`);

const X = [[1], [1.6], [2], [2.5], [3], [3.5]];
const Y = [1, 2, 2.5, 3, 3.5, 4];

// M-16: rutas /analisis-datos/:sesionId/prediccion…
describe('PrediccionController', () => {
  afterEach(() => jest.clearAllMocks());

  test('GET aptitud: pasa la objetivo elegida y devuelve el resultado; 404 si la sesión no es del analista', async () => {
    (container.evaluarAptitudParaPrediccionUseCase.ejecutar as jest.Mock)
      .mockResolvedValueOnce({ objetivo: 'Y' })
      .mockRejectedValueOnce(new SesionAnalisisNoEncontradaError());

    const ok = await conHttps(request(app).get('/analisis-datos/s-1/prediccion?objetivo=Y'));
    const ajena = await conHttps(request(app).get('/analisis-datos/s-2/prediccion'));

    expect(ok.status).toBe(200);
    expect(container.evaluarAptitudParaPrediccionUseCase.ejecutar).toHaveBeenCalledWith('analista-A', 's-1', 'Y');
    expect(ajena.status).toBe(404);
  });

  test('POST modelos: devuelve la tabla con los gráficos SVG de cada modelo aplicable (dispersión con curva y residuos)', async () => {
    (container.ajustarModelosDePrediccionUseCase.ejecutar as jest.Mock).mockResolvedValueOnce({
      ...compararModelos(X, Y, 'Y', ['X']),
      objetivo: 'Y',
      predictoras: ['X'],
      n: 6,
      descartados: 0,
      x: X,
      y: Y
    });

    const res = await conHttps(request(app).post('/analisis-datos/s-1/prediccion/modelos').send({ objetivo: 'Y', predictoras: ['X'] }));

    expect(res.status).toBe(200);
    expect(res.body.sugerido).toBe('parabolico');
    expect(res.body).not.toHaveProperty('x');
    expect(res.body.modelos).toHaveLength(5);
    expect(res.body.modelos[0].graficos.dispersion).toContain('<polyline');
    expect(res.body.modelos[0].graficos.residuos).toContain('stroke-dasharray');
  });

  test('POST modelos con una objetivo categórica: 400 con el mensaje del material', async () => {
    (container.ajustarModelosDePrediccionUseCase.ejecutar as jest.Mock).mockRejectedValueOnce(
      new PrediccionNoDisponibleError('Clasificación no disponible: no hay método autorizado en el material académico')
    );

    const res = await conHttps(request(app).post('/analisis-datos/s-1/prediccion/modelos').send({ objetivo: 'grupo', predictoras: ['X'] }));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Clasificación no disponible: no hay método autorizado en el material académico');
  });

  test('validación: sin predictoras, modelo desconocido o valores que no son números → 400 sin llamar al caso de uso', async () => {
    const sinPredictoras = await conHttps(request(app).post('/analisis-datos/s-1/prediccion/modelos').send({ objetivo: 'Y', predictoras: [] }));
    const modeloRaro = await conHttps(
      request(app).put('/analisis-datos/s-1/prediccion/modelo').send({ objetivo: 'Y', predictoras: ['X'], modelo: 'logistica' })
    );
    const valoresRaros = await conHttps(request(app).post('/analisis-datos/s-1/prediccion/predecir').send({ valores: ['dos'] }));

    expect([sinPredictoras.status, modeloRaro.status, valoresRaros.status]).toEqual([400, 400, 400]);
    expect(container.ajustarModelosDePrediccionUseCase.ejecutar).not.toHaveBeenCalled();
    expect(container.elegirModeloDePrediccionUseCase.ejecutar).not.toHaveBeenCalled();
    expect(container.predecirConModeloUseCase.ejecutar).not.toHaveBeenCalled();
  });

  test('PUT modelo y POST predecir pasan lo pedido al caso de uso', async () => {
    const lineal = ajustarModelo('lineal', X, Y, 'Y', ['X']);
    (container.elegirModeloDePrediccionUseCase.ejecutar as jest.Mock).mockResolvedValueOnce(lineal);
    (container.predecirConModeloUseCase.ejecutar as jest.Mock).mockResolvedValueOnce({ yEstimado: 11.68, extrapolacion: true });

    await conHttps(request(app).put('/analisis-datos/s-1/prediccion/modelo').send({ objetivo: 'Y', predictoras: ['X'], modelo: 'lineal' }));
    const res = await conHttps(request(app).post('/analisis-datos/s-1/prediccion/predecir').send({ valores: [10] }));

    expect(container.elegirModeloDePrediccionUseCase.ejecutar).toHaveBeenCalledWith('analista-A', 's-1', { objetivo: 'Y', predictoras: ['X'], modelo: 'lineal' });
    expect(container.predecirConModeloUseCase.ejecutar).toHaveBeenCalledWith('analista-A', 's-1', [10]);
    expect(res.body).toEqual({ yEstimado: 11.68, extrapolacion: true });
  });
});
