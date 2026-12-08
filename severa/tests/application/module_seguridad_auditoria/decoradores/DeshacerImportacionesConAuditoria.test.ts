import { DeshacerImportacionesConAuditoria } from '../../../../src/application/usecases/module_seguridad_auditoria/decoradores/DeshacerImportacionesConAuditoria';
import { DeshacerImportacionesUseCase } from '../../../../src/application/ports/in/module_carga_gestion_datasets/ImportacionesDelCatalogoUseCases';
import { AuditoriaRepository } from '../../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { ImportacionNoEncontradaError } from '../../../../src/domain/errors/ImportacionNoEncontradaError';

function auditoriaFalsa(): AuditoriaRepository {
  return {
    registrar: jest.fn().mockResolvedValue(undefined),
    listar: jest.fn().mockResolvedValue([])
  };
}

describe('DeshacerImportacionesConAuditoria (RF-22 + RF-94)', () => {
  test('registra una entrada por importación deshecha, en el orden en que se deshicieron', async () => {
    const deshechas = [
      { id: 3, origen: 'tercera.xlsx', fecha: new Date('2026-12-03T10:00:00Z'), quitadas: 5, restauradas: 0 },
      { id: 2, origen: 'segunda.xlsx', fecha: new Date('2026-12-02T10:00:00Z'), quitadas: 1, restauradas: 7 }
    ];
    const usecase: DeshacerImportacionesUseCase = { ejecutar: jest.fn().mockResolvedValue({ deshechas }) };
    const auditoria = auditoriaFalsa();

    const resultado = await new DeshacerImportacionesConAuditoria(usecase, auditoria).ejecutar('analista-1', 2);

    expect(resultado).toEqual({ deshechas });
    expect(usecase.ejecutar).toHaveBeenCalledWith('analista-1', 2);
    const registros = (auditoria.registrar as jest.Mock).mock.calls.map((llamada) => llamada[0]);
    expect(registros).toHaveLength(2);
    expect(registros[0]).toEqual({
      usuario: 'analista-1',
      accion: 'DeshacerImportacion',
      detalle: expect.stringContaining('tercera.xlsx')
    });
    expect(registros[1].detalle).toContain('segunda.xlsx');
    expect(registros[1].detalle).toContain('1 CVE quitado(s), 7 CVE con sus valores anteriores');
    expect(registros[1].detalle).toContain('el estado y la fecha de remediación se conservaron');
  });

  test('si no se pudo deshacer, no registra nada', async () => {
    const usecase: DeshacerImportacionesUseCase = {
      ejecutar: jest.fn().mockRejectedValue(new ImportacionNoEncontradaError())
    };
    const auditoria = auditoriaFalsa();

    await expect(new DeshacerImportacionesConAuditoria(usecase, auditoria).ejecutar('analista-1', 9)).rejects.toBeInstanceOf(
      ImportacionNoEncontradaError
    );
    expect(auditoria.registrar).not.toHaveBeenCalled();
  });
});
