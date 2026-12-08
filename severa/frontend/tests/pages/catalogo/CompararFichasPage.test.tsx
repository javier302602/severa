import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CompararFichasPage } from '../../../src/pages/catalogo/CompararFichasPage';
import { vulnerabilidadService, type VulnerabilidadDetalle } from '../../../src/api/vulnerabilidadService';
import { crearQueryClientDePrueba } from '../../testUtils';

vi.mock('../../../src/api/vulnerabilidadService', () => ({
  vulnerabilidadService: { obtenerPorCve: vi.fn() }
}));

const ESCALA = 'Escala CVSS (por defecto)';
const FICHAS: Record<string, VulnerabilidadDetalle> = {
  'CVE-1': { id: '1', cve: 'CVE-1', software: 'Router', cvssScore: 9.1, nivelDeRiesgo: 'Crítico', escala: ESCALA, tipoAcceso: 'Remoto' },
  'CVE-2': { id: '2', cve: 'CVE-2', software: 'Router', cvssScore: 5, nivelDeRiesgo: 'Moderado', escala: ESCALA, tipoAcceso: 'Remoto' }
};

function abrir(ruta: string) {
  vi.mocked(vulnerabilidadService.obtenerPorCve).mockImplementation(async (cve) => FICHAS[cve]);
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <QueryClientProvider client={crearQueryClientDePrueba()}>
        <Routes>
          <Route path="/catalogo/comparar" element={<CompararFichasPage />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

// RF-32 (M-04): dos fichas lado a lado, con los atributos alineados y los
// que difieren marcados.
describe('CompararFichasPage', () => {
  afterEach(() => vi.clearAllMocks());

  test('muestra las dos fichas alineadas y marca solo los campos que difieren', async () => {
    abrir('/catalogo/comparar?a=CVE-1&b=CVE-2');

    expect(await screen.findByRole('link', { name: 'CVE-2' })).toHaveAttribute('href', '/catalogo/CVE-2');
    expect(vulnerabilidadService.obtenerPorCve).toHaveBeenCalledWith('CVE-1');
    const filas = screen.getAllByRole('row').slice(1);
    const fila = (campo: string) => filas.find((f) => within(f).getByRole('rowheader').textContent === campo)!;
    expect(fila('CVSS Score')).toHaveAttribute('data-difiere', 'true');
    expect(fila('Nivel de riesgo')).toHaveTextContent('Difiere');
    expect(fila('Software')).not.toHaveAttribute('data-difiere');
    expect(fila('Tipo de acceso')).not.toHaveTextContent('Difiere');
    expect(within(fila('CVSS Score')).getAllByRole('cell').map((celda) => celda.textContent)).toEqual(['9.1', '5.0', 'Difiere']);
  });

  test('sin las dos fichas elegidas lo dice y no pide nada', async () => {
    abrir('/catalogo/comparar?a=CVE-1');

    expect(await screen.findByText('Elegí dos vulnerabilidades en el catálogo para compararlas.')).toBeInTheDocument();
    expect(vulnerabilidadService.obtenerPorCve).not.toHaveBeenCalledWith('');
  });
});
