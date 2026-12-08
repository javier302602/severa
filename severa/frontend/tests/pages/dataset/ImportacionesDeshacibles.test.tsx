import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ImportarDatasetPage } from '../../../src/pages/dataset/ImportarDatasetPage';
import { datasetService, type ImportacionDelCatalogo } from '../../../src/api/datasetService';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/datasetService', () => ({
  datasetService: {
    detectarColumnas: vi.fn(),
    importar: vi.fn(),
    importarDesdeUrl: vi.fn(),
    exportar: vi.fn(),
    reiniciar: vi.fn(),
    convertirUrlAExcel: vi.fn(),
    listarImportaciones: vi.fn(),
    deshacerImportacion: vi.fn()
  }
}));

const tercera: ImportacionDelCatalogo = { id: 30, origen: 'tercera.xlsx', fecha: '2026-12-03T10:00:00.000Z', agregadas: 5, actualizadas: 0 };
const segunda: ImportacionDelCatalogo = { id: 20, origen: 'segunda.xlsx', fecha: '2026-12-02T10:00:00.000Z', agregadas: 1, actualizadas: 7 };
const primera: ImportacionDelCatalogo = { id: 10, origen: 'datos.example/catalogo.csv', fecha: '2026-12-01T10:00:00.000Z', agregadas: 100, actualizadas: 0 };

function conImportaciones(importaciones: ImportacionDelCatalogo[]) {
  vi.mocked(datasetService.listarImportaciones).mockResolvedValue({
    importaciones,
    maximo: 3,
    alImportarSeDescarta: importaciones.length >= 3 ? importaciones[importaciones.length - 1] : null
  });
}

// RF-22 (M-03): deshacer importaciones del catálogo desde la pantalla de
// importar.
describe('ImportarDatasetPage — importaciones que podés deshacer (RF-22)', () => {
  afterEach(() => vi.clearAllMocks());

  test('lista las importaciones con lo que cambió cada una', async () => {
    conImportaciones([tercera, segunda]);
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    const seccion = (await screen.findByRole('heading', { name: 'Importaciones que podés deshacer' })).closest('section') as HTMLElement;
    expect(await within(seccion).findByText('tercera.xlsx')).toBeInTheDocument();
    expect(within(seccion).getByText(/1 CVE nuevo\(s\), 7 actualizado\(s\)/)).toBeInTheDocument();
    expect(within(seccion).getByRole('button', { name: 'Deshacer esta' })).toBeInTheDocument();
    expect(within(seccion).getByRole('button', { name: 'Deshacer esta y las posteriores' })).toBeInTheDocument();
  });

  test('sin importaciones lo dice, y no hay aviso antes de importar', async () => {
    conImportaciones([]);
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByText('Todavía no hay importaciones para deshacer.')).toBeInTheDocument();
    expect(screen.queryByText(/deja de poder deshacerse/)).not.toBeInTheDocument();
  });

  test('con 3 deshacibles avisa, antes de importar, cuál deja de poder deshacerse', async () => {
    conImportaciones([tercera, segunda, primera]);
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    const aviso = await screen.findByText(/deja de poder deshacerse/);
    expect(aviso).toHaveTextContent('Ya tenés 3 importaciones que podés deshacer.');
    expect(aviso).toHaveTextContent('(datos.example/catalogo.csv)');
  });

  test('deshacer una del medio pide confirmación listando también las posteriores, y muestra el resultado', async () => {
    conImportaciones([tercera, segunda]);
    vi.mocked(datasetService.deshacerImportacion).mockResolvedValue({
      deshechas: [
        { id: 30, origen: 'tercera.xlsx', fecha: tercera.fecha, quitadas: 5, restauradas: 0 },
        { id: 20, origen: 'segunda.xlsx', fecha: segunda.fecha, quitadas: 1, restauradas: 7 }
      ]
    });
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer esta y las posteriores' }));

    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText('¿Deshacer 2 importaciones?')).toBeInTheDocument();
    expect(within(dialogo).getByText(/tercera.xlsx/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/segunda.xlsx/)).toBeInTheDocument();
    expect(dialogo).toHaveTextContent('El estado y la fecha de remediación que pusiste se conservan.');
    expect(datasetService.deshacerImportacion).not.toHaveBeenCalled();

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, deshacer' }));

    await waitFor(() => expect(datasetService.deshacerImportacion).toHaveBeenCalledWith(20));
    expect(await screen.findByText('Se deshicieron 2 importación(es): 6 CVE quitado(s) y 7 con sus valores anteriores.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('cancelar no deshace nada', async () => {
    conImportaciones([tercera]);
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer esta' }));
    expect(screen.getByText('¿Deshacer esta importación?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(datasetService.deshacerImportacion).not.toHaveBeenCalled();
  });

  test('si el backend ya no la puede deshacer, muestra su mensaje', async () => {
    conImportaciones([tercera]);
    vi.mocked(datasetService.deshacerImportacion).mockRejectedValue(
      new Error('Esa importación ya no se puede deshacer: no está entre tus últimas importaciones.')
    );
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer esta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, deshacer' }));

    expect(await screen.findByText(/ya no se puede deshacer: no está entre tus últimas importaciones/)).toBeInTheDocument();
  });

  test('el resultado de una importación dice qué cambió en el catálogo y cuál dejó de poder deshacerse', async () => {
    conImportaciones([]);
    vi.mocked(datasetService.importarDesdeUrl).mockResolvedValue({
      importados: 6,
      rechazados: 0,
      errores: [],
      excelDescartadosBase64: null,
      cambiosEnElCatalogo: {
        importacionId: 40,
        agregadas: 4,
        actualizadas: 2,
        descartadas: [{ origen: 'datos.example/catalogo.csv', fecha: primera.fecha }]
      }
    });
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(screen.getByRole('button', { name: 'Importar desde link' }));
    fireEvent.change(screen.getByLabelText('Link del dataset'), { target: { value: 'https://datos.example/nuevo.csv' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Importar desde link' }).at(-1) as HTMLElement);

    expect(await screen.findByText(/En tu catálogo: 4 CVE nuevo\(s\) y 2 actualizado\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/Ya no se puede deshacer la del .*\(datos.example\/catalogo.csv\)/)).toBeInTheDocument();
  });

  test('una importación que no cambió nada lo dice', async () => {
    conImportaciones([]);
    vi.mocked(datasetService.importarDesdeUrl).mockResolvedValue({
      importados: 6,
      rechazados: 0,
      errores: [],
      excelDescartadosBase64: null,
      cambiosEnElCatalogo: { importacionId: null, agregadas: 0, actualizadas: 0, descartadas: [] }
    });
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(screen.getByRole('button', { name: 'Importar desde link' }));
    fireEvent.change(screen.getByLabelText('Link del dataset'), { target: { value: 'https://datos.example/igual.csv' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Importar desde link' }).at(-1) as HTMLElement);

    expect(await screen.findByText(/No cambió nada en tu catálogo/)).toBeInTheDocument();
  });

  test('restablecer avisa que también se pierden las importaciones que podías deshacer', async () => {
    conImportaciones([]);
    render(<ImportarDatasetPage />, { wrapper: EnvoltorioQuery });

    fireEvent.click(screen.getByRole('button', { name: 'Restablecer mis datos' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('Las importaciones que podías deshacer también se borran.');
  });
});
