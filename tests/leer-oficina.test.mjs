// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// carpeta-de-documentos/leer-oficina.mjs: arma la ficha de DOCX (títulos), XLSX (hojas, rango, encabezados), PDF
// (páginas y rangos) y CSV; manda a NO ABRIR lo que parece tener datos personales (por nombre o por columna) sin anotar
// su contenido; reporta dañados y cifrados y sigue; lee un rango de filas o párrafos con tope; pide --si para leer un
// archivo personal; nunca abre secretos; escribe solo en .token-architect/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leerZip, parteZip, parrafosDocx, infoPdf, rangos, describir, armarFicha, recorrer, desescapar, TOPE_FILAS, TOPE_FICHA } from '../skills/carpeta-de-documentos/scripts/leer-oficina.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'carpeta-de-documentos', 'scripts', 'leer-oficina.mjs');

// Zip mínimo propio para las pruebas (deflate o guardado), con CRC32 calculado aquí.
const TABLA = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(partes, { guardar = false } = {}) {
  const locales = [];
  const centrales = [];
  let offset = 0;
  for (const [nombre, texto] of Object.entries(partes)) {
    const datos = Buffer.from(texto, 'utf8');
    const comp = guardar ? datos : zlib.deflateRawSync(datos);
    const n = Buffer.from(nombre);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(guardar ? 0 : 8, 8);
    l.writeUInt32LE(crc32(datos), 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(datos.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(guardar ? 0 : 8, 10);
    c.writeUInt32LE(crc32(datos), 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locales.push(l, n, comp);
    centrales.push(c, n);
    offset += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(centrales.length / 2, 8); fin.writeUInt16LE(centrales.length / 2, 10);
  fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, cd, fin]);
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const p = (texto, estilo) => `<w:p>${estilo ? `<w:pPr><w:pStyle w:val="${estilo}"/></w:pPr>` : ''}<w:r><w:t>${texto}</w:t></w:r></w:p>`;
const docx = (cuerpo) => zip({ 'word/document.xml': `<?xml version="1.0"?><w:document ${W}><w:body>${cuerpo}</w:body></w:document>` });
function xlsx(hojas) {
  const compartidos = [];
  const idx = (s) => { let i = compartidos.indexOf(s); if (i < 0) { compartidos.push(s); i = compartidos.length - 1; } return i; };
  const partes = {};
  const col = (n) => String.fromCharCode(65 + n);
  hojas.forEach(([, filas], k) => {
    const rows = filas.map((f, r) => `<row r="${r + 1}">${f.map((v, c) => (typeof v === 'number' ? `<c r="${col(c)}${r + 1}"><v>${v}</v></c>` : `<c r="${col(c)}${r + 1}" t="s"><v>${idx(v)}</v></c>`)).join('')}</row>`).join('');
    partes[`xl/worksheets/sheet${k + 1}.xml`] = `<worksheet><dimension ref="A1:${col(Math.max(0, filas[0].length - 1))}${filas.length}"/><sheetData>${rows}</sheetData></worksheet>`;
  });
  partes['xl/workbook.xml'] = `<workbook><sheets>${hojas.map(([n], k) => `<sheet name="${n}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>`;
  partes['xl/_rels/workbook.xml.rels'] = `<Relationships>${hojas.map((_, k) => `<Relationship Id="rId${k + 1}" Type="x" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}</Relationships>`;
  partes['xl/sharedStrings.xml'] = `<sst>${compartidos.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`;
  return zip(partes);
}
const pdf = (paginas, extra = '') => Buffer.from(`%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count ${paginas} >> endobj\n${Array.from({ length: paginas }, (_, i) => `${i + 3} 0 obj << /Type /Page /Parent 2 0 R >> endobj`).join('\n')}\n${extra}%%EOF`, 'latin1');

function carpeta() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'ofi-'));
  const poner = (rel, buf) => { fs.mkdirSync(path.dirname(path.join(t, rel)), { recursive: true }); fs.writeFileSync(path.join(t, rel), buf); };
  poner('contratos/acuerdo.pdf', pdf(42));
  poner('contratos/corto.pdf', pdf(3));
  poner('contratos/propuesta.docx', docx(p('Propuesta', 'Title') + p('Alcance', 'Heading1') + p('Texto del alcance') + p('Precios &amp; pagos', 'Ttulo2') + p('Detalle')));
  poner('ventas/2026.xlsx', xlsx([['Enero', [['Fecha', 'Producto', 'Total'], ['2026-01-02', 'Pan', 30], ['2026-01-03', 'Café', 45]]], ['Resumen', [['Mes', 'Total'], ['Enero', 75]]]]));
  poner('ventas/compradores.xlsx', xlsx([['Hoja1', [['Nombre', 'Correo'], ['Ana', 'ana@x.mx']]]]));
  poner('clientes.csv', Buffer.from('nombre,ciudad\nAna,Puebla\n'));
  poner('inventario.csv', Buffer.from('sku,cantidad\nA1,3\nB2,5\n'));
  poner('roto.docx', Buffer.from('esto no es un zip'));
  poner('.env', Buffer.from('X=1'));
  return t;
}
const correr = (args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd });

test('--help sale 0; combinaciones inválidas y opciones raras salen 2', () => {
  const t = carpeta();
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--hoja', '1', '--raiz', t]).status, 2);
  assert.equal(correr(['--archivo', 'ventas/2026.xlsx', '--escribir'], t).status, 2);
  assert.equal(correr(['--archivo', 'ventas/2026.xlsx', '--hoja', '1', '--filas', 'x'], t).status, 2);
  assert.equal(correr(['--archivo', 'ventas/2026.xlsx', '--hoja', '1', '--filas', '5-2'], t).status, 2);
  assert.equal(correr(['--archivo', 'no-existe.xlsx'], t).status, 2);
  assert.equal(correr(['--archivo', 'inventario.csv'], t).status, 2);
  assert.equal(correr(['--raiz', '/no/existe/de/verdad']).status, 2);
});

test('zip: guardado y comprimido se leen igual; un zip roto lanza en español', () => {
  for (const guardar of [true, false]) {
    const b = zip({ 'a.txt': 'hola ñ' }, { guardar });
    assert.equal(parteZip(b, leerZip(b), 'a.txt'), 'hola ñ');
    assert.equal(parteZip(b, leerZip(b), 'falta.txt'), null);
  }
  assert.throws(() => leerZip(Buffer.from('nada')), /no es un zip válido/);
});

test('docx: títulos por estilo (en inglés y como los guarda Word en español) y entidades', () => {
  const ps = parrafosDocx(`<w:body>${p('Uno', 'Heading1')}${p('normal')}${p('Dos', 'Ttulo2')}<w:p/></w:body>`);
  assert.deepEqual(ps, [{ texto: 'Uno', nivel: 1 }, { texto: 'normal', nivel: 0 }, { texto: 'Dos', nivel: 2 }]);
  assert.equal(desescapar('a &amp; b &#233; &#x41;'), 'a & b é A');
});

test('pdf: cuenta páginas, sugiere rangos de 20, detecta cifrado y rechaza lo que no es PDF', () => {
  assert.deepEqual(infoPdf(pdf(42)), { paginas: 42, cifrado: false });
  assert.equal(infoPdf(pdf(2, '/Encrypt 9 0 R\n')).cifrado, true);
  assert.equal(infoPdf(Buffer.from('%PDF-1.5\n<< /Type /Pages /Count 7 >>')).paginas, 7);
  assert.throws(() => infoPdf(Buffer.from('hola')), /no empieza como PDF/);
  assert.deepEqual(rangos(42), ['1-20', '21-40', '41-42']);
  assert.deepEqual(rangos(10), []);
  assert.deepEqual(rangos(null), []);
});

test('ficha: títulos, hojas, páginas; NO ABRIR por nombre o columna sin contenido; dañados reportados; sin secretos', () => {
  const t = carpeta();
  const { fichas } = recorrer(t);
  const de = (r) => fichas.find((f) => f.ruta === r);
  assert.equal(de('.env'), undefined);
  assert.deepEqual(de('contratos/propuesta.docx').titulos.map((x) => x.texto), ['Propuesta', 'Alcance', 'Precios & pagos']);
  assert.deepEqual(de('ventas/2026.xlsx').hojas[0], { nombre: 'Enero', rango: 'A1:C3', encabezados: ['Fecha', 'Producto', 'Total'] });
  assert.equal(de('contratos/acuerdo.pdf').paginas, 42);
  assert.equal(de('ventas/compradores.xlsx').personal, true);
  assert.equal(de('ventas/compradores.xlsx').hojas, undefined);
  assert.equal(de('clientes.csv').personal, true);
  assert.deepEqual(de('inventario.csv').encabezados, ['sku', 'cantidad']);
  assert.equal(de('inventario.csv').filas, 2);
  assert.match(de('roto.docx').problema, /no se pudo leer/);
  const md = armarFicha({ fichas, omitidos: 0 }, '2026-12-14');
  assert.match(md, /42 págs\. · leer por rango: 1-20, 21-40, 41-42/);
  assert.match(md, /## NO ABRIR[\s\S]*`clientes\.csv`[\s\S]*`ventas\/compradores\.xlsx`/);
  assert.doesNotMatch(md, /ana@x\.mx|Correo|Puebla/);
  assert.ok(md.length <= TOPE_FICHA);
});

test('la ficha nunca pasa de 8,000 caracteres aunque haya muchos documentos', () => {
  const fichas = Array.from({ length: 500 }, (_, i) => ({ ruta: `docs/c${i % 30}/reporte-trimestral-${i}.pdf`, tipo: 'PDF', bytes: 2048, paginas: 50, rangos: rangos(50), personal: false, problema: null }));
  const md = armarFicha({ fichas, omitidos: 3 });
  assert.ok(md.length <= TOPE_FICHA, String(md.length));
  assert.match(md, /no cupieron/);
  assert.match(md, /3 documentos más no entraron/);
});

test('CLI: --escribir deja documentos.md y .json en .token-architect/ y sale 1 por el dañado', () => {
  const t = carpeta();
  const r = correr(['--raiz', t, '--escribir', '--json']);
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.problemas, 1);
  assert.equal(j.personales, 2);
  assert.ok(fs.existsSync(path.join(t, '.token-architect', 'documentos.md')));
  assert.ok(fs.existsSync(path.join(t, '.token-architect', 'documentos.json')));
  fs.unlinkSync(path.join(t, 'roto.docx'));
  assert.equal(correr(['--raiz', t]).status, 0);
});

test('lector: lista hojas, lee un rango de filas, recorta al tope y avisa; hoja inexistente sale 1', () => {
  const t = carpeta();
  const lista = correr(['--archivo', 'ventas/2026.xlsx'], t);
  assert.equal(lista.status, 0);
  assert.match(lista.stdout, /1\. Enero \[A1:C3\]: Fecha, Producto, Total/);
  const filas = correr(['--archivo', 'ventas/2026.xlsx', '--hoja', 'Enero', '--filas', '2-3'], t);
  assert.equal(filas.status, 0);
  assert.match(filas.stdout, /^2\t2026-01-02\tPan\t30$/m);
  assert.match(filas.stdout, /^3\t2026-01-03\tCafé\t45$/m);
  const grande = correr(['--archivo', 'ventas/2026.xlsx', '--hoja', '2', '--filas', `1-${TOPE_FILAS + 50}`, '--json'], t);
  assert.match(JSON.parse(grande.stdout).mensaje, new RegExp(`Recortado a ${TOPE_FILAS} filas`));
  assert.equal(correr(['--archivo', 'ventas/2026.xlsx', '--hoja', 'Nada'], t).status, 1);
  assert.equal(correr(['--archivo', 'ventas/2026.xlsx', '--hoja', '1', '--filas', '90-95'], t).status, 1);
});

test('lector: párrafos de un docx, pdf con sugerencia de rango, personal pide --si, secretos nunca', () => {
  const t = carpeta();
  const ps = correr(['--archivo', 'contratos/propuesta.docx', '--parrafos', '2-3'], t);
  assert.equal(ps.status, 0);
  assert.match(ps.stdout, /¶2\tAlcance\n¶3\tTexto del alcance/);
  assert.match(correr(['--archivo', 'contratos/propuesta.docx'], t).stdout, /¶2 # Alcance/);
  assert.match(correr(['--archivo', 'contratos/acuerdo.pdf'], t).stdout, /pages: "1-20"/);
  assert.match(correr(['--archivo', 'contratos/corto.pdf'], t).stdout, /Read lo abre completo/);
  const personal = correr(['--archivo', 'ventas/compradores.xlsx', '--hoja', '1'], t);
  assert.equal(personal.status, 1);
  assert.match(personal.stdout, /datos personales/);
  assert.equal(correr(['--archivo', 'ventas/compradores.xlsx', '--hoja', '1', '--si'], t).status, 0);
  const secreto = correr(['--archivo', '.env'], t);
  assert.equal(secreto.status, 1);
  assert.match(secreto.stdout, /archivo de secretos/);
});

test('describir no lanza con un archivo que desaparece', () => {
  const t = carpeta();
  assert.match(describir(t, 'no-esta.pdf').problema, /no se pudo leer/);
});
