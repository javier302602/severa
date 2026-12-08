import { PlazosDeRemediacion } from '../../../../../src/domain/shared/value-objects/PlazosDeRemediacion';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { EscalaDeClasificacion } from '../../../../../src/domain/shared/value-objects/EscalaDeClasificacion';
import { recopilarDatosDeInforme } from '../../../../../src/application/usecases/module_reportes_exportacion/RecopilarDatosDeInforme';
import { DatosInforme } from '../../../../../src/application/ports/out/reportes/GeneradorDeInformes';
import { VulnerabilidadRepository } from '../../../../../src/application/ports/out/persistencia/repositorios/VulnerabilidadRepository';
import { AuditoriaRepository } from '../../../../../src/application/ports/out/persistencia/repositorios/AuditoriaRepository';
import { Vulnerabilidad } from '../../../../../src/domain/entities/Vulnerabilidad';
import { IdentificadorCVE } from '../../../../../src/domain/shared/value-objects/IdentificadorCVE';
import { CvssScore } from '../../../../../src/domain/shared/value-objects/CvssScore';
import { TipoAccesoValue } from '../../../../../src/domain/shared/value-objects/TipoAcceso';
import {
  contarCriticoOAlto,
  notaDeReferenciaCvss,
  parrafosDeEscala,
  tablaDeRangosDeEscala,
  leyendaDeRanking
} from '../../../../../src/infrastructure/adapters/out/reportes/EscalaEnInforme';
import { renderizarInformeUniversal } from '../../../../../src/infrastructure/adapters/out/reportes/InformeUniversalRF130';
import { GeneradorInformePDF } from '../../../../../src/infrastructure/adapters/out/reportes/GeneradorInformePDF';
import { construirContenidoInforme } from '../../../../../src/infrastructure/adapters/out/reportes/ContenidoInformeUniversalRF130';
import { BloqueDeInforme, textoPlano } from '../../../../../src/infrastructure/adapters/out/reportes/BloquesDeInforme';
import { construirExcelDeTablasDeInforme } from '../../../../../src/infrastructure/adapters/out/reportes/ExportadorTablasDeInformeExcel';

// RF-28 / RF-69, Paso 2 tanda (e): los informes del catálogo (completo en
// todos los formatos y resumen ejecutivo) clasifican con la escala del
// analista, la nombran donde aparecen niveles, y no le atribuyen a la
// especificación CVSS unos cortes que puso el analista.

const CVSS = EscalaDeClasificacion.CVSS;
const CRITICO_85 = EscalaDeClasificacion.personalizada({ moderado: 4, alto: 7, critico: 8.5 });
const DESCRIPCION_CRITICO_85 = 'Escala personalizada: Moderado desde 4.0, Alto desde 7.0, Crítico desde 8.5';

// Con CVSS: Crítico 1 (9.5), Alto 3 (8.6, 8.9, 7.2), Bajo 1.
// Con "Crítico desde 8.5": Crítico 3, Alto 1, Bajo 1.
function vuln(id: string, cvss: number, acceso: 'Sí' | 'No', dias: number): Vulnerabilidad {
  return new Vulnerabilidad(id, new IdentificadorCVE(`CVE-2024-0000${id}`), new CvssScore(cvss), `Software ${id}`, new TipoAccesoValue(acceso), dias, `Software ${id}`, 'RCE');
}
const CATALOGO = [vuln('1', 8.6, 'Sí', 3), vuln('2', 8.9, 'No', 10), vuln('3', 9.5, 'Sí', 5), vuln('4', 7.2, 'No', 20), vuln('5', 3.0, 'Sí', 40)];

async function datosCon(escala: EscalaDeClasificacion): Promise<DatosInforme> {
  const repositorio = { listar: jest.fn().mockResolvedValue(CATALOGO) } as unknown as VulnerabilidadRepository;
  const auditoria: AuditoriaRepository = { registrar: jest.fn(), listar: jest.fn().mockResolvedValue([]) };
  return recopilarDatosDeInforme(repositorio, auditoria, 'Analista de Prueba', 'analista-1', escala, PlazosDeRemediacion.RECOMENDADOS);
}

// Todo lo que pdfkit escribe pasa por doc.text(): se junta para leer el PDF
// sin parsear el binario (mismo criterio que InformeUniversalRF130.test.ts).
async function textoDePdf(generar: () => Promise<Buffer>): Promise<string> {
  const spy = jest.spyOn(PDFDocument.prototype, 'text');
  try {
    await generar();
    return spy.mock.calls.map((llamada) => String(llamada[0])).join('\n');
  } finally {
    spy.mockRestore();
  }
}

function textoDeBloques(bloques: BloqueDeInforme[]): string {
  return bloques
    .map((bloque) => {
      switch (bloque.tipo) {
        case 'parrafo':
          return textoPlano(bloque.fragmentos);
        case 'tabla':
          return [bloque.encabezados.join(' | '), ...bloque.filas.map((fila) => fila.join(' | '))].join('\n');
        case 'figura':
          return bloque.titulo;
        case 'indice':
          return '';
        default:
          return bloque.texto;
      }
    })
    .join('\n');
}

const PLAZOS_PROPIOS = PlazosDeRemediacion.personalizados({ Crítico: 1, Alto: 15, Moderado: 60, Bajo: 120 });

describe('EscalaEnInforme — textos', () => {
  test('la tabla de rangos sale de los cortes de la escala, con el plazo de cada nivel (RF-71)', () => {
    const tablaCon = tablaDeRangosDeEscala(CRITICO_85, PLAZOS_PROPIOS);
    expect(tablaCon.encabezados).toEqual(['Nivel de riesgo', 'CVSS Score desde (incluido)', 'Hasta', 'Plazo de remediación']);
    expect(tablaCon.filas).toEqual([
      ['Bajo', '0.0', 'menos de 4.0', '120 días'],
      ['Moderado', '4.0', 'menos de 7.0', '60 días'],
      ['Alto', '7.0', 'menos de 8.5', '15 días'],
      ['Crítico', '8.5', '10.0 (incluido)', '1 día']
    ]);
  });

  test('RF-71: la metodología dice qué plazos se usaron, y si son los por defecto o propios', () => {
    const recomendados = parrafosDeEscala(CVSS, PlazosDeRemediacion.RECOMENDADOS).join(' ');
    expect(recomendados).toContain('Crítico 7 días, Alto 30 días, Moderado 90 días, Bajo 180 días. Son los plazos por defecto de SIADE.');

    const propios = parrafosDeEscala(CVSS, PLAZOS_PROPIOS).join(' ');
    expect(propios).toContain('Crítico 1 día, Alto 15 días, Moderado 60 días, Bajo 120 días. Son plazos propios: los fijó el analista');
    expect(leyendaDeRanking(CRITICO_85, PLAZOS_PROPIOS)).toBe(
      `Niveles de riesgo según: ${DESCRIPCION_CRITICO_85}. Plazos propios: Crítico 1 día, Alto 15 días, Moderado 60 días, Bajo 120 días.`
    );
  });

  test('con CVSS, la metodología atribuye los cortes a la especificación CVSS v3.1', () => {
    const texto = parrafosDeEscala(CVSS, PlazosDeRemediacion.RECOMENDADOS).join(' ');
    expect(texto).toContain('Escala usada: Escala CVSS (por defecto).');
    expect(texto).toContain('sus cortes son los rangos cualitativos de la especificación CVSS v3.1');
    expect(notaDeReferenciaCvss(CVSS, 'la sección 3')).toContain('Fuente del CVSS Score y de los cortes');
  });

  test('con escala personalizada, la metodología y la referencia NO le atribuyen los cortes a la especificación', () => {
    const texto = parrafosDeEscala(CRITICO_85, PlazosDeRemediacion.RECOMENDADOS).join(' ');
    expect(texto).toContain(`Escala usada: ${DESCRIPCION_CRITICO_85}.`);
    expect(texto).toContain('sus cortes los fijó el analista y no son los de la especificación CVSS v3.1');
    expect(texto).not.toContain('sus cortes son los rangos cualitativos');

    const referencia = notaDeReferenciaCvss(CRITICO_85, 'la sección 3');
    expect(referencia).toContain('no salen de esta especificación');
    expect(referencia).toContain('(ver la sección 3)');
  });

  test('el conteo de "Crítico o Alto" usa los nombres de nivel actuales (antes filtraba "Crítica"/"Alta" y daba 0)', () => {
    expect(
      contarCriticoOAlto([
        { etiqueta: 'Bajo', valor: 1 },
        { etiqueta: 'Moderado', valor: 0 },
        { etiqueta: 'Alto', valor: 1 },
        { etiqueta: 'Crítico', valor: 3 }
      ])
    ).toBe(4);
  });
});

describe.each([
  ['CVSS', CVSS, 'Escala CVSS (por defecto)', { critico: 1, alto: 3 }],
  ['"Crítico desde 8.5"', CRITICO_85, DESCRIPCION_CRITICO_85, { critico: 3, alto: 1 }]
] as const)('informe del catálogo con escala %s', (_nombre, escala, descripcion, conteos) => {
  let datos: DatosInforme;

  beforeAll(async () => {
    datos = await datosCon(escala);
  });

  test('los conteos por nivel del informe son los de esa escala', () => {
    const porNivel = Object.fromEntries(datos.graficos.barrasSeveridad.map((item) => [item.etiqueta, item.valor]));
    expect(porNivel).toEqual({ Bajo: 1, Moderado: 0, Alto: conteos.alto, Crítico: conteos.critico });
  });

  test('PDF completo: nombra la escala, sus rangos y la proporción urgente real', async () => {
    const texto = await textoDePdf(() => renderizarInformeUniversal({ pipeline: 'cvss', datos }));

    expect(texto).toContain('Escala de clasificación de los niveles de riesgo');
    expect(texto).toContain(`Escala usada: ${descripcion}.`);
    expect(texto).toContain(`Niveles de riesgo según: ${descripcion}`);
    expect(texto).toContain(`4 de 5 vulnerabilidades (80.0%) son de nivel Crítico o Alto (${descripcion}).`);
    // Nivel promedio (§2, §9, §17, §18): la media, 7.44, es Alto con las dos escalas.
    expect(texto).toContain(`un nivel de riesgo típico "Alto" (${descripcion})`);
    expect(texto).toContain(`nivel de riesgo Alto (${descripcion})`);
    expect(texto).toContain('Nivel de riesgo');
    expect(texto).not.toContain('Severidad (derivada');
    expect(texto).not.toContain('en la escala CVSS, un nivel');
  });

  test('resumen ejecutivo (PDF): también describe la escala y la nombra junto al ranking', async () => {
    const texto = await textoDePdf(() => new GeneradorInformePDF().generarResumenEjecutivo(datos));

    expect(texto).toContain('Escala de clasificación de los niveles de riesgo');
    expect(texto).toContain(`Escala usada: ${descripcion}.`);
    expect(texto).toContain(`Niveles de riesgo según: ${descripcion}.`);
    expect(texto).toContain(`son de nivel Crítico o Alto (${descripcion}).`);
  });

  test('Word/HTML/LaTeX (bloques): mismos textos que el PDF', async () => {
    const texto = textoDeBloques(await construirContenidoInforme({ pipeline: 'cvss', datos }));

    expect(texto).toContain('Escala de clasificación de los niveles de riesgo');
    expect(texto).toContain(`Escala usada: ${descripcion}.`);
    expect(texto).toContain(`4 de 5 vulnerabilidades (80.0%) son de nivel Crítico o Alto (${descripcion}).`);
    expect(texto).toContain(`Nivel de riesgo | Cantidad\nBajo | 1\nModerado | 0\nAlto | ${conteos.alto}\nCrítico | ${conteos.critico}`);
  });

  test('Excel (RF-79): cada hoja con niveles de riesgo dice la escala arriba del encabezado', async () => {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load((await construirExcelDeTablasDeInforme(await construirContenidoInforme({ pipeline: 'cvss', datos }))) as unknown as ExcelJS.Buffer);

    const hojasConNiveles = libro.worksheets.filter((hoja) =>
      hoja.getRow(2).values && (hoja.getRow(2).values as unknown[]).includes('Nivel de riesgo')
    );
    // Tabla de la escala, primeros registros, muestra representativa, barras,
    // pastel, ranking y Anexo A.
    expect(hojasConNiveles).toHaveLength(7);
    hojasConNiveles.forEach((hoja) => {
      // Las hojas de la escala y del ranking agregan los plazos (RF-71).
      const nota = String(hoja.getCell('A1').value);
      const leyenda = `Niveles de riesgo según: ${descripcion}`;
      expect([leyenda, `${leyenda}. ${PlazosDeRemediacion.RECOMENDADOS.describir()}.`]).toContain(nota);
    });
    // Una hoja sin niveles no lleva nota: el encabezado sigue en la fila 1.
    const sinNota = libro.worksheets.filter((hoja) => hoja.name !== 'Índice' && !hojasConNiveles.includes(hoja));
    expect(sinNota.length).toBeGreaterThan(0);
    sinNota.forEach((hoja) => expect(String(hoja.getCell('A1').value)).not.toContain('Niveles de riesgo según'));
  });
});

describe('con escala personalizada, ningún formato le atribuye los cortes a la especificación CVSS', () => {
  test('PDF completo, resumen ejecutivo y bloques', async () => {
    const datos = await datosCon(CRITICO_85);
    const textos = [
      await textoDePdf(() => renderizarInformeUniversal({ pipeline: 'cvss', datos })),
      await textoDePdf(() => new GeneradorInformePDF().generarResumenEjecutivo(datos)),
      textoDeBloques(await construirContenidoInforme({ pipeline: 'cvss', datos }))
    ];
    textos.forEach((texto) => {
      expect(texto).not.toContain('rangos cualitativos de la especificación');
      expect(texto).not.toContain('Escala CVSS (por defecto)');
      expect(texto).not.toContain('según la escala CVSS');
    });
    // La referencia a la especificación se conserva (es la fuente del CVSS
    // Score), con la aclaración.
    expect(textos[0]).toContain('Common Vulnerability Scoring System (CVSS)');
    expect(textos[0]).toContain('no salen de esta especificación: son la escala personalizada del analista (ver la sección 3 (Descripción del dataset))');
  });
});
