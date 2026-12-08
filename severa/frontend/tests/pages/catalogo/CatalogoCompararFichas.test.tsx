import { describe, test, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CatalogoPage } from '../../../src/pages/catalogo/CatalogoPage';
import { busquedaService } from '../../../src/api/busquedaService';
import { crearQueryClientDePrueba } from '../../testUtils';

vi.mock('../../../src/api/busquedaService', () => ({
  TAMANO_PAGINA: 20,
  busquedaService: { buscar: vi.fn() }
}));

function Destino() {
  const { pathname, search } = useLocation();
  return <p data-testid="destino">{pathname + search}</p>;
}

// RF-32: desde el catálogo se eligen dos fichas y se abren lado a lado.
describe('CatalogoPage — elegir dos fichas para comparar', () => {
  test('con dos elegidas se habilita «Comparar» y no deja elegir una tercera', async () => {
    const item = (cve: string) => ({
      cve,
      software: 'Router',
      cvssScore: 7,
      nivelDeRiesgo: 'Alto',
      estadoRemediacion: 'Pendiente',
      fechaCarga: '2026-01-01T00:00:00Z'
    });
    vi.mocked(busquedaService.buscar).mockResolvedValue([item('CVE-1'), item('CVE-2'), item('CVE-3')] as never);
    const usuario = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/catalogo']}>
        <QueryClientProvider client={crearQueryClientDePrueba()}>
          <Routes>
            <Route path="/catalogo" element={<CatalogoPage />} />
            <Route path="/catalogo/comparar" element={<Destino />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>
    );

    await usuario.type(screen.getByLabelText('CVSS mín.'), '1');
    await usuario.click(screen.getByRole('button', { name: 'Buscar' }));
    const comparar = await screen.findByRole('button', { name: 'Comparar las dos fichas' });
    expect(comparar).toBeDisabled();

    await usuario.click(screen.getByLabelText('Comparar CVE-1'));
    await usuario.click(screen.getByLabelText('Comparar CVE-3'));
    expect(screen.getByLabelText('Comparar CVE-2')).toBeDisabled();
    await usuario.click(comparar);

    expect(screen.getByTestId('destino')).toHaveTextContent('/catalogo/comparar?a=CVE-1&b=CVE-3');
  });
});
