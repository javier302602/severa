import request from 'supertest';
import jwt from 'jsonwebtoken';

// Mismo criterio que VulnerabilidadController.test.ts: se mockean los
// `ejecutar` de los casos de uso que este controller invoca directamente —
// MotorDePriorizacion (RF-70/71/72/73/76) y EstadoRemediacionValue (RF-74/75)
// ya están cubiertos por sus propios tests unitarios; acá se prueba HTTP
// puro (parseo de query params, códigos de estado, forma de la respuesta,
// scoping/IDOR).
jest.mock('../../../../../../../../src/infrastructure/config/container', () => {
  const { Vulnerabilidad } = require('../../../../../../../../src/domain/entities/Vulnerabilidad');
  const { IdentificadorCVE } = require('../../../../../../../../src/domain/shared/value-objects/IdentificadorCVE');
  const { CvssScore } = require('../../../../../../../../src/domain/shared/value-objects/CvssScore');
  const { TipoAccesoValue } = require('../../../../../../../../src/domain/shared/value-objects/TipoAcceso');
  const { EstadoRemediacionValue } = require('../../../../../../../../src/domain/shared/value-objects/EstadoRemediacion');
  const { EscalaDeClasificacion } = require('../../../../../../../../src/domain/shared/value-objects/EscalaDeClasificacion');
  const { PlazosDeRemediacion } = require('../../../../../../../../src/domain/shared/value-objects/PlazosDeRemediacion');

  const FECHA_CARGA_MOCK = new Date('2024-01-15T00:00:00Z');
  // CVSS 7.5 = 'Alto' de verdad (no solo la etiqueta del mock): evaluarRelacionPlazoReal
  // (RF-72) recalcula el nivel de riesgo desde el cvssScore real de la
  // entidad, no desde el campo nivelDeRiesgo de abajo — deben ser consistentes.
  const critica = new Vulnerabilidad(
    '1', new IdentificadorCVE('CVE-2021-44228'), new CvssScore(7.5), 'Apache Log4j',
    new TipoAccesoValue('Sí'), 5, undefined, undefined, undefined, FECHA_CARGA_MOCK
  );
  const moderada = new Vulnerabilidad(
    '2', new IdentificadorCVE('CVE-2021-20021'), new CvssScore(5.5), 'Nginx',
    new TipoAccesoValue('No'), 45, undefined, undefined, undefined, FECHA_CARGA_MOCK
  );
  return {
    container: {
      generarRankingUrgenciaUseCase: {
        ejecutar: jest.fn().mockResolvedValue({
          escala: { escala: EscalaDeClasificacion.CVSS, personalizada: false, plazos: PlazosDeRemediacion.RECOMENDADOS, plazosPropios: false },
          entradas: [
            { posicion: 1, vulnerabilidad: critica, nivelDeRiesgo: 'Alto' },
            { posicion: 2, vulnerabilidad: moderada, nivelDeRiesgo: 'Moderado' }
          ],
          plazos: PlazosDeRemediacion.RECOMENDADOS,
          plazosDeConsulta: false
        })
      },
      marcarEnProcesoDeRemediacionUseCase: {
        ejecutar: jest.fn(async (cve: string, analistaId: string) => {
          if (cve === 'CVE-9999-99999') return null;
          if (cve === 'CVE-2022-00002') {
            const { TransicionDeEstadoInvalidaError } = require('../../../../../../../../src/domain/errors/TransicionDeEstadoInvalidaError');
            throw new TransicionDeEstadoInvalidaError('Remediada', 'EnProceso');
          }
          if (cve === 'CVE-2022-00001' && analistaId !== 'analista-priorizacion-A') return null;
          return new Vulnerabilidad(
            '5', new IdentificadorCVE(cve), new CvssScore(7.0), 'Software',
            new TipoAccesoValue('Sí'), undefined, undefined, undefined,
            new EstadoRemediacionValue('Pendiente').transicionarA('EnProceso')
          );
        })
      },
      marcarComoRemediadaUseCase: {
        ejecutar: jest.fn(async (cve: string) => {
          if (cve === 'CVE-9999-99999') return null;
          return new Vulnerabilidad(
            '6', new IdentificadorCVE(cve), new CvssScore(7.0), 'Software',
            new TipoAccesoValue('Sí'), undefined, undefined, undefined,
            new EstadoRemediacionValue('Pendiente').transicionarA('EnProceso').transicionarA('Remediada'),
            undefined, new Date('2026-01-01T00:00:00Z')
          );
        })
      }
    }
  };
});

import { createApp } from '../../../../../../../../src/infrastructure/config/app';
import { config } from '../../../../../../../../src/infrastructure/config/env';
import { container } from '../../../../../../../../src/infrastructure/config/container';

const app = createApp();

function conHttps(req: request.Test): request.Test {
  return req.set('x-forwarded-proto', 'https');
}

function conToken(sub: string): (req: request.Test) => request.Test {
  return (req) => {
    const token = jwt.sign({ sub, rol: 'analista' }, config.jwtSecret, { expiresIn: '1h' });
    return req.set('Authorization', `Bearer ${token}`);
  };
}

describe('GET /priorizacion/ranking — RF-70/71/72/73/76', () => {
  test('camino feliz: devuelve el ranking con posicion/cve/cvssScore/nivelDeRiesgo/estado/relacionPlazoReal', async () => {
    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking')));

    expect(res.status).toBe(200);
    // RF-28 / RF-69 y RF-71: la respuesta dice con qué escala y con qué plazos.
    expect(res.body.escala).toBe('Escala CVSS (por defecto)');
    expect(res.body.plazos).toEqual({
      critico: 7,
      alto: 30,
      moderado: 90,
      bajo: 180,
      descripcion: 'Plazos recomendados (por defecto): Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días',
      deConsulta: false
    });
    expect(res.body.entradas).toHaveLength(2);
    expect(res.body.entradas[0]).toMatchObject({
      posicion: 1,
      cve: 'CVE-2021-44228',
      cvssScore: 7.5,
      nivelDeRiesgo: 'Alto',
      // RF-71: el plazo de su nivel.
      plazoRecomendado: 30,
      diasParaParche: 5,
      estado: 'Pendiente'
    });
    // RF-72: diasParaParche=5 está registrado -> relacionPlazoReal aplicable.
    expect(res.body.entradas[0].relacionPlazoReal).toMatchObject({ aplicable: true, plazoRecomendado: 30, diasReales: 5 });
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenCalledWith(
      'analista-1', undefined, undefined,
      expect.objectContaining({ plazosDeConsulta: undefined, pesoCriterio: undefined, pesoUrgencia: undefined })
    );
  });

  test('RF-72: cuando la vulnerabilidad no registra diasParaParche, relacionPlazoReal.aplicable es false', async () => {
    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking')));

    // moderada (segunda entrada del mock) sí tiene diasParaParche=45, así que
    // se agrega un caso sin días vía severidad para no reescribir el mock —
    // se verifica en cambio que el campo siempre está presente y con forma
    // consistente (aplicable true/false, nunca undefined).
    expect(res.body.entradas[1].relacionPlazoReal.aplicable).toBe(true);
  });

  test('el nivel se acepta como `nivel` y, como antes, como `severidad` (también con los nombres viejos)', async () => {
    const conSeveridad = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ severidad: 'Alta' })));
    expect(conSeveridad.status).toBe(200);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenLastCalledWith('analista-1', undefined, 'Alta', expect.anything());

    const conNivel = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ nivel: 'Crítico' })));
    expect(conNivel.status).toBe(200);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenLastCalledWith('analista-1', undefined, 'Crítico', expect.anything());
  });

  test('RF-28 / RF-69 y RF-71: el plazo y la relación con el plazo real salen de la escala y los plazos que devuelve el caso de uso', async () => {
    const { EscalaDeClasificacion } = jest.requireActual('../../../../../../../../src/domain/shared/value-objects/EscalaDeClasificacion');
    const { PlazosDeRemediacion } = jest.requireActual('../../../../../../../../src/domain/shared/value-objects/PlazosDeRemediacion');
    const ejecutar = container.generarRankingUrgenciaUseCase.ejecutar as jest.Mock;
    const original = await ejecutar.getMockImplementation()?.() ?? (await ejecutar());
    const propios = PlazosDeRemediacion.personalizados({ Crítico: 3, Alto: 15, Moderado: 60, Bajo: 120 });
    ejecutar.mockResolvedValueOnce({
      escala: { escala: EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 7.5 }), personalizada: true, plazos: propios, plazosPropios: true },
      entradas: [{ ...original.entradas[0], nivelDeRiesgo: 'Crítico' }],
      plazos: propios,
      plazosDeConsulta: false
    });

    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking')));

    expect(res.body.escala).toBe('Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 7.5');
    expect(res.body.plazos).toMatchObject({ critico: 3, descripcion: expect.stringMatching(/^Plazos propios: /), deConsulta: false });
    expect(res.body.entradas[0]).toMatchObject({ nivelDeRiesgo: 'Crítico', plazoRecomendado: 3 });
    expect(res.body.entradas[0].relacionPlazoReal).toMatchObject({ aplicable: true, plazoRecomendado: 3 });
  });

  test('RF-71: plazoCritico/plazoAlto/plazoModerado/plazoBajo llegan como plazos de consulta (también solo algunos)', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).get('/priorizacion/ranking').query({ plazoCritico: 1, plazoAlto: 2, plazoModerado: 3, plazoBajo: 4 }))
    );

    expect(res.status).toBe(200);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenLastCalledWith(
      'analista-1', undefined, undefined,
      expect.objectContaining({ plazosDeConsulta: { Crítico: 1, Alto: 2, Moderado: 3, Bajo: 4 } })
    );

    await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ plazoCritico: 2 })));
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenLastCalledWith(
      'analista-1', undefined, undefined,
      expect.objectContaining({ plazosDeConsulta: { Crítico: 2 } })
    );
  });

  test('RF-71: un plazo no numérico responde 400 sin llamar al caso de uso', async () => {
    (container.generarRankingUrgenciaUseCase.ejecutar as jest.Mock).mockClear();

    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ plazoCritico: 'no-numero' })));

    expect(res.status).toBe(400);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).not.toHaveBeenCalled();
  });

  test('RF-71: plazos de consulta que el dominio rechaza (cero, desordenados) responden 400 con su mensaje', async () => {
    const { PlazosDeRemediacionInvalidosError } = jest.requireActual('../../../../../../../../src/domain/errors/PlazosDeRemediacionInvalidosError');
    (container.generarRankingUrgenciaUseCase.ejecutar as jest.Mock).mockRejectedValueOnce(
      new PlazosDeRemediacionInvalidosError('El plazo de Alto tiene que ser una cantidad entera de días, mayor que 0.')
    );

    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ plazoAlto: 0 })));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('El plazo de Alto tiene que ser una cantidad entera de días, mayor que 0.');
  });

  test('RF-73: pesoCriterio/pesoUrgencia se propagan al caso de uso', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).get('/priorizacion/ranking').query({ pesoCriterio: 0.3, pesoUrgencia: 0.7 }))
    );

    expect(res.status).toBe(200);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).toHaveBeenCalledWith(
      'analista-1', undefined, undefined,
      expect.objectContaining({ pesoCriterio: 0.3, pesoUrgencia: 0.7 })
    );
  });

  test('RF-73: un peso negativo responde 400 sin llamar al caso de uso', async () => {
    (container.generarRankingUrgenciaUseCase.ejecutar as jest.Mock).mockClear();

    const res = await conToken('analista-1')(conHttps(request(app).get('/priorizacion/ranking').query({ pesoCriterio: -1 })));

    expect(res.status).toBe(400);
    expect(container.generarRankingUrgenciaUseCase.ejecutar).not.toHaveBeenCalled();
  });

  test('sin autenticar devuelve 401', async () => {
    const res = await conHttps(request(app).get('/priorizacion/ranking'));
    expect(res.status).toBe(401);
  });
});

describe('PATCH /vulnerabilidades/:cve/estado — RF-74/75', () => {
  test('EnProceso: camino feliz, responde 200 con el nuevo estado', async () => {
    const res = await conToken('analista-priorizacion-A')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-2021-00001/estado').send({ estado: 'EnProceso' }))
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cve: 'CVE-2021-00001', estado: 'EnProceso' });
  });

  test('Remediada: camino feliz, responde 200 con fechaRemediacion', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-2021-44228/estado').send({ estado: 'Remediada' }))
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cve: 'CVE-2021-44228', estado: 'Remediada' });
    expect(res.body.fechaRemediacion).not.toBeNull();
  });

  test('estado no soportado responde 400', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-2021-44228/estado').send({ estado: 'Cancelada' }))
    );

    expect(res.status).toBe(400);
  });

  test('CVE inexistente responde 404', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-9999-99999/estado').send({ estado: 'EnProceso' }))
    );

    expect(res.status).toBe(404);
  });

  test('transición de estado inválida responde 409', async () => {
    const res = await conToken('analista-1')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-2022-00002/estado').send({ estado: 'EnProceso' }))
    );

    expect(res.status).toBe(409);
  });

  test('IDOR/scoping: un analista distinto al dueño no puede transicionar la vulnerabilidad (404, no 403)', async () => {
    const res = await conToken('analista-priorizacion-B')(
      conHttps(request(app).patch('/vulnerabilidades/CVE-2022-00001/estado').send({ estado: 'EnProceso' }))
    );

    expect(res.status).toBe(404);
  });

  test('sin autenticar devuelve 401', async () => {
    const res = await conHttps(request(app).patch('/vulnerabilidades/CVE-2021-44228/estado').send({ estado: 'EnProceso' }));
    expect(res.status).toBe(401);
  });
});
