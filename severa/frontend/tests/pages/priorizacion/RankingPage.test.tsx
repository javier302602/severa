import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RankingPage } from '../../../src/pages/priorizacion/RankingPage';
import { priorizacionService } from '../../../src/api/priorizacionService';
import { escalaService } from '../../../src/api/escalaService';
import { EnvoltorioQueryConRutas } from '../../testUtils';

vi.mock('../../../src/api/priorizacionService', () => ({
  priorizacionService: { obtenerRanking: vi.fn(), marcarEstado: vi.fn() }
}));
vi.mock('../../../src/api/escalaService', () => ({
  escalaService: { obtener: vi.fn() }
}));

// RF-70/RF-71 + RF-28/RF-69: el ranking se pide por nivel de riesgo (con el
// vocabulario unificado), cada fila muestra el plazo de su nivel, y la
// pantalla dice con qué escala se armaron los niveles.
const DESCRIPCION = 'Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 8.5';
const PLAZOS = 'Plazos propios: Crítico 3 días, Alto 15 días, Moderado 60 días, Bajo 120 días';

function preparar() {
  vi.mocked(escalaService.obtener).mockResolvedValue({
    personalizada: true,
    cortes: { moderado: 4, alto: 7, critico: 8.5 },
    rangos: [],
    descripcion: DESCRIPCION,
    cortesCvss: { moderado: 4, alto: 7, critico: 9 },
    plazosPropios: true,
    plazos: { critico: 3, alto: 15, moderado: 60, bajo: 120 },
    descripcionPlazos: PLAZOS,
    plazosRecomendados: { critico: 7, alto: 30, moderado: 90, bajo: 180 }
  });
  vi.mocked(priorizacionService.obtenerRanking).mockImplementation(async (nivel) => ({
    escala: DESCRIPCION,
    plazos: { critico: 3, alto: 15, moderado: 60, bajo: 120, descripcion: PLAZOS, deConsulta: false },
    entradas:
      nivel === 'Crítico'
        ? [{ posicion: 1, cve: 'CVE-2026-0870', cvssScore: 8.7, nivelDeRiesgo: 'Crítico', plazoRecomendado: 3, diasParaParche: 5, estado: 'Pendiente' }]
        : []
  }));
  render(<RankingPage />, { wrapper: EnvoltorioQueryConRutas });
}

describe('RankingPage — niveles con la escala del analista', () => {
  afterEach(() => vi.clearAllMocks());

  test('las pestañas usan el vocabulario unificado y piden por `nivel`', async () => {
    preparar();
    const usuario = userEvent.setup();

    const pestanas = screen.getByRole('tablist', { name: 'Nivel de riesgo' });
    expect(within(pestanas).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Crítico', 'Alto', 'Moderado', 'Bajo']);
    expect(priorizacionService.obtenerRanking).toHaveBeenCalledWith('Crítico');

    await usuario.click(within(pestanas).getByRole('tab', { name: 'Moderado' }));
    expect(priorizacionService.obtenerRanking).toHaveBeenLastCalledWith('Moderado');
    expect(await screen.findByText(/No hay vulnerabilidades de nivel de riesgo "Moderado"/)).toBeInTheDocument();
  });

  test('cada fila muestra el plazo de su nivel, y la pantalla dice con qué escala y con qué plazos (rótulo enlazado a Perfil)', async () => {
    preparar();

    const fila = (await screen.findByText('CVE-2026-0870')).closest('tr') as HTMLElement;
    expect(within(fila).getByText('3 días')).toBeInTheDocument();
    expect(screen.getByTestId('plazos-del-ranking')).toHaveTextContent(PLAZOS);
    expect(within(fila).getByText('Crítico')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: DESCRIPCION })).toHaveAttribute('href', '/perfil#escala-de-clasificacion');
  });
});

// RF-73: la pantalla explica el orden dentro de cada nivel y deja cambiar los
// pesos (solo de consulta). RF-72: plazo recomendado frente al tiempo real.
describe('RankingPage — orden dentro del nivel (RF-73) y tiempo real (RF-72)', () => {
  afterEach(() => vi.clearAllMocks());

  test('explica el orden con los pesos por defecto (70 % CVSS, 30 % días)', async () => {
    preparar();

    expect(screen.getByTestId('explicacion-del-orden')).toHaveTextContent('el orden combina el CVSS (70 %) y los días para parche (30 %)');
    expect(screen.getByTestId('explicacion-del-orden')).toHaveTextContent('una vulnerabilidad Crítica siempre queda antes que una Alta');
  });

  test('aplicar otros pesos vuelve a pedir el ranking con esos pesos, y se puede volver a 70/30', async () => {
    preparar();
    const usuario = userEvent.setup();

    await usuario.clear(screen.getByLabelText('Peso del CVSS'));
    await usuario.type(screen.getByLabelText('Peso del CVSS'), '1');
    await usuario.clear(screen.getByLabelText('Peso de los días para parche'));
    await usuario.type(screen.getByLabelText('Peso de los días para parche'), '1');
    await usuario.click(screen.getByRole('button', { name: 'Aplicar pesos' }));

    expect(priorizacionService.obtenerRanking).toHaveBeenLastCalledWith('Crítico', { pesoCriterio: 1, pesoUrgencia: 1 });
    expect(screen.getByTestId('explicacion-del-orden')).toHaveTextContent('el CVSS (50 %) y los días para parche (50 %)');

    await usuario.click(screen.getByRole('button', { name: 'Volver a 70 % / 30 %' }));
    expect(screen.getByTestId('explicacion-del-orden')).toHaveTextContent('el CVSS (70 %)');
  });

  test('dos pesos en 0 no se pueden aplicar', async () => {
    preparar();
    const usuario = userEvent.setup();

    await usuario.clear(screen.getByLabelText('Peso del CVSS'));
    await usuario.type(screen.getByLabelText('Peso del CVSS'), '0');
    await usuario.clear(screen.getByLabelText('Peso de los días para parche'));
    await usuario.type(screen.getByLabelText('Peso de los días para parche'), '0');

    expect(screen.getByRole('alert')).toHaveTextContent('Al menos uno de los dos pesos tiene que ser mayor que 0.');
    expect(screen.getByRole('button', { name: 'Aplicar pesos' })).toBeDisabled();
  });

  test('cada fila compara el plazo recomendado con el tiempo real, o dice que no hay dato', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue({
      personalizada: false,
      cortes: { moderado: 4, alto: 7, critico: 9 },
      rangos: [],
      descripcion: 'Escala CVSS (por defecto)',
      cortesCvss: { moderado: 4, alto: 7, critico: 9 },
      plazosPropios: false,
      plazos: { critico: 7, alto: 30, moderado: 90, bajo: 180 },
      descripcionPlazos: PLAZOS,
      plazosRecomendados: { critico: 7, alto: 30, moderado: 90, bajo: 180 }
    });
    vi.mocked(priorizacionService.obtenerRanking).mockResolvedValue({
      escala: 'Escala CVSS (por defecto)',
      plazos: { critico: 7, alto: 30, moderado: 90, bajo: 180, descripcion: PLAZOS, deConsulta: false },
      entradas: [
        {
          posicion: 1, cve: 'CVE-2026-0001', cvssScore: 9.8, nivelDeRiesgo: 'Crítico', plazoRecomendado: 7, diasParaParche: 12, estado: 'Pendiente',
          relacionPlazoReal: { aplicable: true, plazoRecomendado: 7, diasReales: 12, diferenciaDias: 5, cumplioPlazo: false }
        },
        {
          posicion: 2, cve: 'CVE-2026-0002', cvssScore: 9.5, nivelDeRiesgo: 'Crítico', plazoRecomendado: 7, diasParaParche: 4, estado: 'Pendiente',
          relacionPlazoReal: { aplicable: true, plazoRecomendado: 7, diasReales: 4, diferenciaDias: -3, cumplioPlazo: true }
        },
        {
          posicion: 3, cve: 'CVE-2026-0003', cvssScore: 9.1, nivelDeRiesgo: 'Crítico', plazoRecomendado: 7, diasParaParche: null, estado: 'Pendiente',
          relacionPlazoReal: { aplicable: false, motivo: 'La vulnerabilidad no registra la variable temporal de atención real (Días para Parche)' }
        }
      ]
    });
    render(<RankingPage />, { wrapper: EnvoltorioQueryConRutas });

    expect(await screen.findByRole('columnheader', { name: 'Plazo frente al tiempo real' })).toBeInTheDocument();
    expect(screen.getByText('Excedió el plazo por 5 días')).toBeInTheDocument();
    expect(screen.getByText('Dentro del plazo (3 días antes)')).toBeInTheDocument();
    expect(screen.getByText('Sin dato')).toHaveAttribute('title', expect.stringContaining('Días para Parche'));
  });
});
