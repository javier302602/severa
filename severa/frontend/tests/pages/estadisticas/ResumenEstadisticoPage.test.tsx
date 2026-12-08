import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ResumenEstadisticoPage } from '../../../src/pages/estadisticas/ResumenEstadisticoPage';
import { estadisticaService, type ResumenEstadistico } from '../../../src/api/estadisticaService';
import { EnvoltorioQueryConRutas } from '../../testUtils';

vi.mock('../../../src/api/estadisticaService', async (original) => ({
  ...(await original<typeof import('../../../src/api/estadisticaService')>()),
  estadisticaService: { obtenerResumen: vi.fn() }
}));

const RESUMEN: ResumenEstadistico = {
  media: 6.5,
  mediana: 6.8,
  moda: [7.5],
  q1: 5,
  q3: 8,
  rango: 6,
  varianza: 2.25,
  desviacionEstandar: 1.5,
  coeficienteVariacion: 23.08,
  mediaGeometrica: 6.3214,
  mediaArmonica: 6.1187
};

// RF-50 (M-06): el resumen del catálogo muestra la media geométrica y la armónica.
describe('ResumenEstadisticoPage — RF-50', () => {
  afterEach(() => vi.clearAllMocks());

  test('muestra la media geométrica y la armónica', async () => {
    vi.mocked(estadisticaService.obtenerResumen).mockResolvedValue(RESUMEN);
    render(<ResumenEstadisticoPage />, { wrapper: EnvoltorioQueryConRutas });

    expect((await screen.findByText('Media geométrica')).nextSibling).toHaveTextContent('6.32');
    expect(screen.getByText('Media armónica').nextSibling).toHaveTextContent('6.12');
  });

  test('si no están definidas (valores en 0 o negativos) lo dice', async () => {
    vi.mocked(estadisticaService.obtenerResumen).mockResolvedValue({ ...RESUMEN, mediaGeometrica: null, mediaArmonica: null });
    render(<ResumenEstadisticoPage />, { wrapper: EnvoltorioQueryConRutas });

    expect(await screen.findAllByText('N/D (hay valores en 0 o negativos)')).toHaveLength(2);
  });
});
