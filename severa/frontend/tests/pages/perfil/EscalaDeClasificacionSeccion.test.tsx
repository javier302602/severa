import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { EscalaDeClasificacionSeccion } from '../../../src/pages/perfil/EscalaDeClasificacionSeccion';
import { RotuloEscala } from '../../../src/components/ui/RotuloEscala';
import { escalaService, type EscalaDeClasificacion } from '../../../src/api/escalaService';
import { HttpError } from '../../../src/api/httpClient';
import { crearQueryClientDePrueba } from '../../testUtils';

vi.mock('../../../src/api/escalaService', () => ({
  escalaService: { obtener: vi.fn(), guardar: vi.fn(), volverACvss: vi.fn() }
}));

// RF-28 / RF-69 (Modo B): el analista configura dónde empieza cada nivel de
// riesgo. Los nombres no cambian; se valida antes de guardar; se puede volver
// a la escala CVSS; y al guardar se refresca todo lo que depende de ella.
const CVSS: EscalaDeClasificacion = {
  personalizada: false,
  cortes: { moderado: 4, alto: 7, critico: 9 },
  rangos: [],
  descripcion: 'Escala CVSS (por defecto)',
  cortesCvss: { moderado: 4, alto: 7, critico: 9 },
  plazosPropios: false,
  plazos: { critico: 7, alto: 30, moderado: 90, bajo: 180 },
  descripcionPlazos: 'Plazos recomendados (por defecto): Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días',
  plazosRecomendados: { critico: 7, alto: 30, moderado: 90, bajo: 180 }
};

const PROPIA: EscalaDeClasificacion = {
  ...CVSS,
  personalizada: true,
  cortes: { moderado: 4, alto: 7, critico: 8.5 },
  descripcion: 'Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 8.5'
};

// RF-71: cortes de CVSS con plazos propios.
const PLAZOS_PROPIOS: EscalaDeClasificacion = {
  ...CVSS,
  plazosPropios: true,
  plazos: { critico: 3, alto: 15, moderado: 60, bajo: 120 },
  descripcionPlazos: 'Plazos propios: Crítico 3 días, Alto 15 días, Moderado 60 días, Bajo 120 días'
};

const VOLVER = 'Volver a la escala CVSS (4.0 / 7.0 / 9.0; plazos 7 / 30 / 90 / 180 días)';
const GUARDAR = 'Guardar escala y plazos';

const pedidosDelCatalogo = vi.fn();

// Una consulta del catálogo abierta en otra pantalla, para comprobar que se
// vuelve a pedir al cambiar la escala.
function CatalogoAbierto() {
  const consulta = useQuery({ queryKey: ['catalogo', 'buscar', {}], queryFn: () => pedidosDelCatalogo() });
  return <p>catálogo: {consulta.isSuccess ? 'listo' : 'cargando'}</p>;
}

function renderizar(ruta = '/perfil') {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <QueryClientProvider client={crearQueryClientDePrueba()}>
        <EscalaDeClasificacionSeccion />
        <RotuloEscala />
        <CatalogoAbierto />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

const campo = (nombre: string) => screen.getByRole('spinbutton', { name: nombre });

describe('EscalaDeClasificacionSeccion — RF-28 / RF-69', () => {
  afterEach(() => vi.clearAllMocks());

  test('muestra la escala vigente con sus cortes y los cuatro rangos', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    renderizar();

    expect(await screen.findByTestId('escala-vigente')).toHaveTextContent('Vigente: Escala CVSS (por defecto)');
    expect(campo('Moderado desde')).toHaveValue(4);
    expect(campo('Crítico desde')).toHaveValue(9);
    const rangos = within(screen.getByRole('list', { name: 'Cómo queda la escala' })).getAllByRole('listitem');
    expect(rangos.map((item) => item.textContent)).toEqual([
      'BajoCVSS menor que 4.0 · plazo de 180 días',
      'ModeradoCVSS desde 4.0 y menor que 7.0 · plazo de 90 días',
      'AltoCVSS desde 7.0 y menor que 9.0 · plazo de 30 días',
      'CríticoCVSS 9.0 o más · plazo de 7 días'
    ]);
    // RF-71: y los plazos vigentes.
    expect(screen.getByTestId('plazos-vigentes')).toHaveTextContent(CVSS.descripcionPlazos);
    expect(campo('Plazo de Crítico en días')).toHaveValue(7);
    expect(campo('Plazo de Bajo en días')).toHaveValue(180);
    // Con la escala CVSS no hay nada a qué volver, y sin cambios no hay nada que guardar.
    expect(screen.getByRole('button', { name: VOLVER })).toBeDisabled();
    expect(screen.getByRole('button', { name: GUARDAR })).toBeDisabled();
  });

  test('la vista previa sigue lo que se escribe y valida orden, rango y decimales antes de guardar', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByTestId('escala-vigente');

    await usuario.clear(campo('Crítico desde'));
    await usuario.type(campo('Crítico desde'), '6');
    expect(screen.getByRole('alert')).toHaveTextContent('Los cortes tienen que ir en orden');
    expect(screen.getByRole('button', { name: GUARDAR })).toBeDisabled();

    await usuario.clear(campo('Crítico desde'));
    await usuario.type(campo('Crítico desde'), '8.55');
    expect(screen.getByRole('alert')).toHaveTextContent('como máximo un decimal');

    await usuario.clear(campo('Crítico desde'));
    await usuario.type(campo('Crítico desde'), '11');
    expect(screen.getByRole('alert')).toHaveTextContent('entre 0.1 y 10.0');

    await usuario.clear(campo('Crítico desde'));
    await usuario.type(campo('Crítico desde'), '8.5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('CVSS 8.5 o más · plazo de 7 días')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: GUARDAR })).toBeEnabled();
  });

  test('guardar manda los cortes, avisa, actualiza el rótulo y vuelve a pedir lo que depende de la escala', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    vi.mocked(escalaService.guardar).mockResolvedValue(PROPIA);
    pedidosDelCatalogo.mockResolvedValue([]);
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByText('catálogo: listo');
    expect(pedidosDelCatalogo).toHaveBeenCalledTimes(1);

    await usuario.clear(campo('Crítico desde'));
    await usuario.type(campo('Crítico desde'), '8.5');
    await usuario.click(screen.getByRole('button', { name: GUARDAR }));

    expect(escalaService.guardar).toHaveBeenCalledWith({
      moderado: 4,
      alto: 7,
      critico: 8.5,
      plazos: { critico: 7, alto: 30, moderado: 90, bajo: 180 }
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Guardaste tu escala y tus plazos.');
    expect(screen.getByTestId('escala-vigente')).toHaveTextContent(PROPIA.descripcion);
    expect(screen.getByRole('link', { name: PROPIA.descripcion })).toBeInTheDocument();
    await waitFor(() => expect(pedidosDelCatalogo).toHaveBeenCalledTimes(2));
  });

  test('si el backend rechaza la escala, muestra su motivo', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    vi.mocked(escalaService.guardar).mockRejectedValue(new HttpError(400, 'El corte de Crítico tiene que estar entre 0.1 y 10.0.'));
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByTestId('escala-vigente');

    await usuario.clear(campo('Moderado desde'));
    await usuario.type(campo('Moderado desde'), '3.5');
    await usuario.click(screen.getByRole('button', { name: GUARDAR }));

    expect(await screen.findByText('El corte de Crítico tiene que estar entre 0.1 y 10.0.')).toBeInTheDocument();
  });

  test('con una escala personalizada, se puede volver a la escala CVSS', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(PROPIA);
    vi.mocked(escalaService.volverACvss).mockResolvedValue(CVSS);
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(await screen.findByRole('button', { name: VOLVER }));

    expect(escalaService.volverACvss).toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('Volviste a la escala CVSS y a los plazos recomendados (por defecto).');
    await waitFor(() => expect(campo('Crítico desde')).toHaveValue(9));
  });

  // RF-71 / RF-100 (tanda f): los plazos se editan en la misma sección.
  test('los plazos se validan antes de guardar: enteros, positivos, y un nivel más grave no más largo que uno menos grave', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByTestId('escala-vigente');

    await usuario.clear(campo('Plazo de Crítico en días'));
    await usuario.type(campo('Plazo de Crítico en días'), '40');
    expect(screen.getByRole('alert')).toHaveTextContent('El plazo de Crítico (40 días) no puede ser más largo que el de Alto (30 días)');
    expect(screen.getByRole('button', { name: GUARDAR })).toBeDisabled();

    await usuario.clear(campo('Plazo de Crítico en días'));
    await usuario.type(campo('Plazo de Crítico en días'), '0');
    expect(screen.getByRole('alert')).toHaveTextContent('El plazo de Crítico tiene que ser una cantidad entera de días, mayor que 0.');

    await usuario.clear(campo('Plazo de Crítico en días'));
    await usuario.type(campo('Plazo de Crítico en días'), '2.5');
    expect(screen.getByRole('alert')).toHaveTextContent('cantidad entera de días');

    await usuario.clear(campo('Plazo de Crítico en días'));
    await usuario.type(campo('Plazo de Crítico en días'), '30');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('CVSS 9.0 o más · plazo de 30 días')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: GUARDAR })).toBeEnabled();
  });

  test('guardar plazos propios con los cortes de CVSS los manda junto a los cortes', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    vi.mocked(escalaService.guardar).mockResolvedValue(PLAZOS_PROPIOS);
    const usuario = userEvent.setup();
    renderizar();
    await screen.findByTestId('escala-vigente');

    for (const [nivel, valor] of [['Crítico', '3'], ['Alto', '15'], ['Moderado', '60'], ['Bajo', '120']]) {
      await usuario.clear(campo(`Plazo de ${nivel} en días`));
      await usuario.type(campo(`Plazo de ${nivel} en días`), valor);
    }
    await usuario.click(screen.getByRole('button', { name: GUARDAR }));

    expect(escalaService.guardar).toHaveBeenCalledWith({
      moderado: 4,
      alto: 7,
      critico: 9,
      plazos: { critico: 3, alto: 15, moderado: 60, bajo: 120 }
    });
    expect(await screen.findByTestId('plazos-vigentes')).toHaveTextContent(PLAZOS_PROPIOS.descripcionPlazos);
  });

  test('con plazos propios (aunque los cortes sean los de CVSS) se puede volver a lo de por defecto', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(PLAZOS_PROPIOS);
    vi.mocked(escalaService.volverACvss).mockResolvedValue(CVSS);
    const usuario = userEvent.setup();
    renderizar();

    const volver = await screen.findByRole('button', { name: VOLVER });
    expect(volver).toBeEnabled();
    await usuario.click(volver);

    expect(escalaService.volverACvss).toHaveBeenCalled();
    await waitFor(() => expect(campo('Plazo de Crítico en días')).toHaveValue(7));
  });

  test('el rótulo de escala es un enlace a esta configuración', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(PROPIA);
    renderizar();

    const enlace = await screen.findByRole('link', { name: PROPIA.descripcion });
    expect(enlace).toHaveAttribute('href', '/perfil#escala-de-clasificacion');
    expect(document.getElementById('escala-de-clasificacion')).toBe(screen.getByRole('region', { name: 'Escala de niveles de riesgo' }));
  });

  test('al llegar desde un rótulo (con el ancla en la URL) se desplaza hasta la sección', async () => {
    vi.mocked(escalaService.obtener).mockResolvedValue(CVSS);
    const desplazar = vi.fn();
    Element.prototype.scrollIntoView = desplazar;
    renderizar('/perfil#escala-de-clasificacion');

    await screen.findByTestId('escala-vigente');

    await waitFor(() => expect(desplazar).toHaveBeenCalled());
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });
});

