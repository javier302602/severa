import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { UmbralCriticoSeccion } from '../../../src/pages/perfil/UmbralCriticoSeccion';
import { perfilService } from '../../../src/api/perfilService';
import { EnvoltorioQuery } from '../../testUtils';

vi.mock('../../../src/api/perfilService', () => ({
  perfilService: { obtenerUmbralCritico: vi.fn(), guardarUmbralCritico: vi.fn(), quitarUmbralCritico: vi.fn() }
}));

const DE_LA_ESCALA = { umbralPropio: null, corteDeLaEscala: 8.5, descripcion: 'según el corte de Crítico de tu escala: CVSS desde 8.5' };

// RF-99 (M-13): el analista elige con qué regla se avisa de una vulnerabilidad
// crítica nueva: el corte de Crítico de su escala o un umbral propio.
describe('UmbralCriticoSeccion — RF-99', () => {
  afterEach(() => vi.clearAllMocks());

  test('sin umbral propio, muestra la regla vigente y marca el corte de la escala', async () => {
    vi.mocked(perfilService.obtenerUmbralCritico).mockResolvedValue(DE_LA_ESCALA);
    render(<UmbralCriticoSeccion />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByTestId('umbral-vigente')).toHaveTextContent('Vigente: según el corte de Crítico de tu escala: CVSS desde 8.5');
    expect(screen.getByLabelText('Usar el corte de Crítico de mi escala (CVSS desde 8.5)')).toBeChecked();
    expect(screen.queryByLabelText('Crítica desde')).not.toBeInTheDocument();
  });

  test('guarda un umbral propio por días para parche', async () => {
    vi.mocked(perfilService.obtenerUmbralCritico).mockResolvedValue(DE_LA_ESCALA);
    vi.mocked(perfilService.guardarUmbralCritico).mockResolvedValue(undefined);
    render(<UmbralCriticoSeccion />, { wrapper: EnvoltorioQuery });

    fireEvent.click(await screen.findByLabelText('Usar un umbral propio'));
    fireEvent.change(screen.getByLabelText('Variable'), { target: { value: 'diasParaParche' } });
    fireEvent.change(screen.getByLabelText('Crítica desde'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar umbral' }));

    await waitFor(() => expect(perfilService.guardarUmbralCritico).toHaveBeenCalledWith({ variable: 'diasParaParche', valor: 30 }));
    expect(await screen.findByText('Guardaste tu umbral de alerta.')).toBeInTheDocument();
  });

  test('un CVSS fuera de 0 a 10 no se puede guardar', async () => {
    vi.mocked(perfilService.obtenerUmbralCritico).mockResolvedValue(DE_LA_ESCALA);
    render(<UmbralCriticoSeccion />, { wrapper: EnvoltorioQuery });

    fireEvent.click(await screen.findByLabelText('Usar un umbral propio'));
    fireEvent.change(screen.getByLabelText('Crítica desde'), { target: { value: '11' } });

    expect(screen.getByRole('alert')).toHaveTextContent('El CVSS va de 0 a 10.');
    expect(screen.getByRole('button', { name: 'Guardar umbral' })).toBeDisabled();
  });

  test('con umbral propio, volver al corte de la escala lo quita', async () => {
    vi.mocked(perfilService.obtenerUmbralCritico).mockResolvedValue({
      umbralPropio: { variable: 'cvssScore', valor: 8 },
      corteDeLaEscala: 9,
      descripcion: 'según tu umbral de alerta: CVSS desde 8.0'
    });
    vi.mocked(perfilService.quitarUmbralCritico).mockResolvedValue(undefined);
    render(<UmbralCriticoSeccion />, { wrapper: EnvoltorioQuery });

    expect(await screen.findByLabelText('Usar un umbral propio')).toBeChecked();
    expect(screen.getByLabelText('Crítica desde')).toHaveValue(8);

    fireEvent.click(screen.getByLabelText('Usar el corte de Crítico de mi escala (CVSS desde 9.0)'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar umbral' }));

    await waitFor(() => expect(perfilService.quitarUmbralCritico).toHaveBeenCalled());
    expect(perfilService.guardarUmbralCritico).not.toHaveBeenCalled();
    expect(await screen.findByText('Ahora se usa el corte de Crítico de tu escala.')).toBeInTheDocument();
  });
});
