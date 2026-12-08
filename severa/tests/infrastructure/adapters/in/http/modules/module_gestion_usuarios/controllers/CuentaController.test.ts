import request from 'supertest';
import jwt from 'jsonwebtoken';
import type { Analista } from '../../../../../../../../src/domain/entities/Analista';
import type { AnalistaRepository, UmbralCriticoPersistido } from '../../../../../../../../src/application/ports/out/persistencia/repositorios/AnalistaRepository';
import type { AuditoriaRepository } from '../../../../../../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';

// Igual que AuthController.test.ts: usa las clases REALES AsignarRol,
// AsignarRolConAuditoria, EliminarCuenta y EliminarCuentaConAuditoria (no un
// mock del caso de uso), solo se reemplazan los repositorios/hasher — así se
// prueba la cadena completa HTTP -> middleware de rol/autenticación ->
// controller -> caso de uso -> entidad -> auditoría.
jest.mock('../../../../../../../../src/infrastructure/config/container', () => {
  const { AsignarRol } = require('../../../../../../../../src/application/usecases/module_gestion_usuarios/AsignarRol');
  const {
    AsignarRolConAuditoria
  } = require('../../../../../../../../src/application/usecases/module_seguridad_auditoria/decoradores/AsignarRolConAuditoria');
  const { EliminarCuenta } = require('../../../../../../../../src/application/usecases/module_gestion_usuarios/EliminarCuenta');
  const {
    EliminarCuentaConAuditoria
  } = require('../../../../../../../../src/application/usecases/module_seguridad_auditoria/decoradores/EliminarCuentaConAuditoria');
  const {
    ConfigurarUmbralCritico
  } = require('../../../../../../../../src/application/usecases/module_notificaciones_alertas/ConfigurarUmbralCritico');
  const { Analista } = require('../../../../../../../../src/domain/entities/Analista');
  const { Correo } = require('../../../../../../../../src/domain/shared/value-objects/Correo');

  // Ids dedicados para los tests de RF-15 (distintos de 'analista-1', que ya
  // usan los tests de RF-04 más abajo) — así un borrado exitoso en un test no
  // afecta a los demás sin importar el orden de ejecución.
  const analistasPorId = new Map<string, Analista>([
    ['analista-1', new Analista('analista-1', 'Ana', new Correo('ana@example.com'), 'hash', 'analista')],
    ['cuenta-a-eliminar', new Analista('cuenta-a-eliminar', 'Carla', new Correo('carla@example.com'), 'hash-real', 'analista')],
    ['cuenta-clave-incorrecta', new Analista('cuenta-clave-incorrecta', 'Beto', new Correo('beto@example.com'), 'hash-real', 'analista')],
    ['admin-unico', new Analista('admin-unico', 'Admin', new Correo('admin-unico@example.com'), 'hash-real', 'administrador')]
  ]);

  // RF-99: Map separado (analistaId -> umbral) en vez de agregar campos a
  // Analista — mismo motivo que la migración real (columnas dedicadas en
  // `analistas`, no tocar el aggregate/constructor).
  const umbralesCriticos = new Map<string, UmbralCriticoPersistido>();

  const analistaRepository: AnalistaRepository = {
    guardar: jest.fn(async (analista: Analista) => {
      analistasPorId.set(analista.id, analista);
    }),
    buscarPorCorreo: jest.fn().mockResolvedValue(null),
    buscarPorId: jest.fn(async (id: string) => analistasPorId.get(id) ?? null),
    eliminar: jest.fn(async (id: string) => {
      analistasPorId.delete(id);
    }),
    actualizarUmbralCritico: jest.fn(async (analistaId: string, variable: UmbralCriticoPersistido["variable"] | null, valor: number | null) => {
      if (variable === null || valor === null) umbralesCriticos.delete(analistaId);
      else umbralesCriticos.set(analistaId, { variable, valor });
    }),
    obtenerUmbralCritico: jest.fn(async (analistaId: string) => umbralesCriticos.get(analistaId) ?? null),
    listarTodos: jest.fn(async () => Array.from(analistasPorId.values()))
  };

  const auditoriaRepository: AuditoriaRepository = {
    registrar: jest.fn().mockResolvedValue(undefined),
    listar: jest.fn().mockResolvedValue([])
  };

  // Fake simple (no bcrypt real): "ClaveCorrecta123" es la única contraseña
  // que hace match, sin importar el hash guardado — alcanza para probar el
  // contrato del puerto sin acoplarse a BcryptHasher.
  const hasher = {
    generarHash: jest.fn().mockResolvedValue('hash'),
    comparar: jest.fn(async (contrasena: string) => contrasena === 'ClaveCorrecta123')
  };

  return {
    container: {
      asignarRolUseCase: new AsignarRolConAuditoria(new AsignarRol(analistaRepository), analistaRepository, auditoriaRepository),
      eliminarCuentaUseCase: new EliminarCuentaConAuditoria(
        new EliminarCuenta(analistaRepository, hasher),
        analistaRepository,
        auditoriaRepository
      ),
      listarAnalistasUseCase: {
        ejecutar: jest.fn(async (busqueda?: string) =>
          [{ id: 'a', nombre: 'Ana', correo: 'ana@example.com', rol: 'analista', creadoEn: new Date('2026-12-01T10:00:00Z') }].filter(
            (a) => !busqueda || a.nombre.toLowerCase().includes(busqueda.toLowerCase())
          )
        )
      },
      configurarUmbralCriticoUseCase: new ConfigurarUmbralCritico(analistaRepository, { obtener: jest.fn().mockResolvedValue(null), guardar: jest.fn(), eliminar: jest.fn() }),
      __auditoriaRepository: auditoriaRepository,
      __analistaRepository: analistaRepository
    }
  };
});

import { createApp } from '../../../../../../../../src/infrastructure/config/app';
import { config } from '../../../../../../../../src/infrastructure/config/env';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { container } = require('../../../../../../../../src/infrastructure/config/container');

const app = createApp();

function conHttps(req: request.Test): request.Test {
  return req.set('x-forwarded-proto', 'https');
}

function conToken(rol: 'analista' | 'administrador', sub = 'quien-ejecuta'): (req: request.Test) => request.Test {
  return (req) => {
    const token = jwt.sign({ sub, rol }, config.jwtSecret, { expiresIn: '1h' });
    return req.set('Authorization', `Bearer ${token}`);
  };
}

describe('PATCH /analistas/:id/rol — RF-04', () => {
  test('un administrador puede asignar un rol válido a otro analista', async () => {
    const conAdmin = conToken('administrador', 'admin-1');

    const res = await conAdmin(
      conHttps(request(app).patch('/analistas/analista-1/rol')).send({ rol: 'administrador' })
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 'analista-1', rol: 'administrador' });
    expect(container.__auditoriaRepository.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'admin-1', accion: 'AsignacionDeRol' })
    );
  });

  test('rechaza un rol que no existe en el dominio', async () => {
    const conAdmin = conToken('administrador', 'admin-1');

    const res = await conAdmin(
      conHttps(request(app).patch('/analistas/analista-1/rol')).send({ rol: 'superadmin' })
    );

    expect(res.status).toBe(400);
  });

  test('un analista sin permisos de administrador no puede asignar roles', async () => {
    const conAnalista = conToken('analista', 'analista-2');

    const res = await conAnalista(
      conHttps(request(app).patch('/analistas/analista-1/rol')).send({ rol: 'administrador' })
    );

    expect(res.status).toBe(403);
  });
});

describe('DELETE /analistas/me — RF-15', () => {
  test('elimina la cuenta con la contraseña correcta y queda auditado', async () => {
    const conAnalista = conToken('analista', 'cuenta-a-eliminar');

    const res = await conAnalista(
      conHttps(request(app).delete('/analistas/me')).send({ contrasena: 'ClaveCorrecta123' })
    );

    expect(res.status).toBe(204);
    expect(container.__auditoriaRepository.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'cuenta-a-eliminar', accion: 'EliminacionDeCuenta' })
    );
    expect(await container.__analistaRepository.buscarPorId('cuenta-a-eliminar')).toBeNull();
  });

  test('rechaza con 401 y NO borra la cuenta si la contraseña es incorrecta', async () => {
    const conAnalista = conToken('analista', 'cuenta-clave-incorrecta');

    const res = await conAnalista(
      conHttps(request(app).delete('/analistas/me')).send({ contrasena: 'ClaveIncorrecta' })
    );

    expect(res.status).toBe(401);
    expect(await container.__analistaRepository.buscarPorId('cuenta-clave-incorrecta')).not.toBeNull();
    // Scopeado a este actor concreto: __auditoriaRepository.registrar es un
    // único jest.fn() compartido por todo el archivo (el mock del container
    // se crea una sola vez), así que ya acumula la llamada del test anterior
    // (borrado exitoso de 'cuenta-a-eliminar') — un simple "no llamado con
    // accion: EliminacionDeCuenta" daría falso negativo por esa llamada ajena.
    expect(container.__auditoriaRepository.registrar).not.toHaveBeenCalledWith(
      expect.objectContaining({ usuario: 'cuenta-clave-incorrecta', accion: 'EliminacionDeCuenta' })
    );
  });

  test('rechaza con 400 si no se envía contraseña en el body', async () => {
    const conAnalista = conToken('analista', 'cuenta-clave-incorrecta');

    const res = await conAnalista(conHttps(request(app).delete('/analistas/me')).send({}));

    expect(res.status).toBe(400);
    expect(await container.__analistaRepository.buscarPorId('cuenta-clave-incorrecta')).not.toBeNull();
  });
});

describe('PATCH /analistas/me/umbral-critico — RF-99 (M-13, retoma)', () => {
  test('un analista autenticado configura su propio umbral crítico', async () => {
    const conAnalista = conToken('analista', 'analista-1');

    const res = await conAnalista(
      conHttps(request(app).patch('/analistas/me/umbral-critico')).send({ variable: 'diasParaParche', valor: 30 })
    );

    expect(res.status).toBe(204);
    expect(await container.__analistaRepository.obtenerUmbralCritico('analista-1')).toEqual({
      variable: 'diasParaParche',
      valor: 30
    });
  });

  test('rechaza una variable que no es numérica válida (400, vía el error-handler genérico)', async () => {
    const conAnalista = conToken('analista', 'analista-1');

    const res = await conAnalista(
      conHttps(request(app).patch('/analistas/me/umbral-critico')).send({ variable: 'severidad', valor: 5 })
    );

    expect(res.status).toBe(400);
  });

  test('rechaza un valor no numérico', async () => {
    const conAnalista = conToken('analista', 'analista-1');

    const res = await conAnalista(
      conHttps(request(app).patch('/analistas/me/umbral-critico')).send({ variable: 'cvssScore', valor: 'no-es-un-numero' })
    );

    expect(res.status).toBe(400);
  });

  // El id sale del token (req.analistaAutenticado!.id), la ruta no recibe
  // ningún id en la URL/body — imposible configurar el umbral de otra cuenta.
  test('el umbral queda asociado al analista del token, nunca a otro id', async () => {
    const conAnalista = conToken('analista', 'cuenta-a-eliminar');

    await conAnalista(
      conHttps(request(app).patch('/analistas/me/umbral-critico')).send({ variable: 'cvssScore', valor: 7.5 })
    );

    expect(await container.__analistaRepository.obtenerUmbralCritico('cuenta-a-eliminar')).toEqual({
      variable: 'cvssScore',
      valor: 7.5
    });
    expect(await container.__analistaRepository.obtenerUmbralCritico('analista-1')).not.toEqual({
      variable: 'cvssScore',
      valor: 7.5
    });
  });
});

describe('GET y DELETE /analistas/me/umbral-critico — RF-99 (pantalla de Perfil)', () => {
  test('sin umbral propio, dice que se usa el corte de Crítico de la escala', async () => {
    const conAnalista = conToken('analista', 'sin-umbral-propio');

    const res = await conAnalista(conHttps(request(app).get('/analistas/me/umbral-critico')));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      umbralPropio: null,
      corteDeLaEscala: 9,
      descripcion: 'según el corte de Crítico de tu escala: CVSS desde 9.0'
    });
  });

  test('con umbral propio lo devuelve, y DELETE vuelve al corte de la escala', async () => {
    const conAnalista = conToken('analista', 'con-umbral-propio');
    await conAnalista(conHttps(request(app).patch('/analistas/me/umbral-critico')).send({ variable: 'cvssScore', valor: 8 }));

    const conPropio = await conAnalista(conHttps(request(app).get('/analistas/me/umbral-critico')));
    expect(conPropio.body.umbralPropio).toEqual({ variable: 'cvssScore', valor: 8 });
    expect(conPropio.body.descripcion).toBe('según tu umbral de alerta: CVSS desde 8.0');

    const borrado = await conAnalista(conHttps(request(app).delete('/analistas/me/umbral-critico')));
    expect(borrado.status).toBe(204);
    const despues = await conAnalista(conHttps(request(app).get('/analistas/me/umbral-critico')));
    expect(despues.body.umbralPropio).toBeNull();
  });
});

// RF-04: pantalla de administración de usuarios.
describe('GET /analistas y reglas de administradores — RF-04', () => {
  test('un administrador lista las cuentas (con búsqueda) y la fecha de alta va en ISO', async () => {
    const res = await conToken('administrador', 'admin-1')(conHttps(request(app).get('/analistas?busqueda=an')));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: 'a', nombre: 'Ana', correo: 'ana@example.com', rol: 'analista', creadoEn: '2026-12-01T10:00:00.000Z' }]);
    expect(container.listarAnalistasUseCase.ejecutar).toHaveBeenCalledWith('an');
  });

  test('un analista no puede listar las cuentas (403)', async () => {
    const res = await conToken('analista', 'analista-1')(conHttps(request(app).get('/analistas')));

    expect(res.status).toBe(403);
  });

  test('un administrador no puede quitarse su propio rol (409 con el mensaje)', async () => {
    const res = await conToken('administrador', 'admin-unico')(
      conHttps(request(app).patch('/analistas/admin-unico/rol')).send({ rol: 'analista' })
    );

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('No podés quitarte tu propio rol de administrador. Otro administrador tiene que hacerlo.');
  });

  test('el único administrador no puede eliminar su cuenta (409)', async () => {
    const repo = container.__analistaRepository;
    jest.mocked(repo.listarTodos).mockResolvedValueOnce([await repo.buscarPorId('admin-unico')]);

    const res = await conToken('administrador', 'admin-unico')(
      conHttps(request(app).delete('/analistas/me')).send({ contrasena: 'ClaveCorrecta123' })
    );

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/sos el único administrador/);
    expect(await repo.buscarPorId('admin-unico')).not.toBeNull();
  });
});
