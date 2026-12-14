#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// leer-oficina.mjs: arma la ficha de los documentos que Read no puede o no debe abrir enteros (PDF, DOCX, XLSX y CSV)
// y lee solo el pedazo que se pide. DOCX y XLSX se abren como zip con node:zlib; del PDF solo se cuentan páginas por su
// estructura, sin sacar texto. Los archivos que parecen tener datos personales se anotan solo por ruta, tamaño y tipo
// y van a NO ABRIR. Escribe solo en .token-architect/. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, encontrarRaiz, esSecreto, fechaLocal, leerArgs, limpiarTexto, listarArchivos, relativa, salirUso,
} from './_base.mjs';

// Un PDF de más de 10 páginas no se abre completo: Read lo lee por rangos de hasta 20 páginas.
export const PAGINAS_POR_RANGO = 20;
export const PDF_LARGO = 10;
// Máximo de filas o párrafos por consulta: 200 filas (o 100 párrafos) caben en una respuesta corta y obligan a pedir
// por partes lo que sea más grande.
export const TOPE_FILAS = 200;
export const TOPE_PARRAFOS = 100;
// Cada celda o título se corta a 160 caracteres, la misma medida de una línea de resultado de los buscadores.
export const TOPE_CELDA = 160;
// Por documento se anotan hasta 25 títulos y 12 encabezados de columna: más que eso ya no es un índice, es el documento.
export const TOPE_TITULOS = 25;
export const TOPE_ENCABEZADOS = 12;
// documentos.md no pasa de 8,000 caracteres: es lo que Claude lee de una vez, igual que el mapa.
export const TOPE_FICHA = 8000;
// Un zip que descomprime a más de 50 MB por parte se trata como dañado (protege contra zips bomba).
const TOPE_DESCOMPRIMIDO = 50 * 1024 * 1024;
// No se abren archivos de más de 200 MB: contarlos tardaría más de lo que un turno puede esperar.
const TOPE_ARCHIVO = 200 * 1024 * 1024;
// Máximo de documentos por recorrido: arriba de 2,000 conviene correrlo por subcarpeta con --raiz.
export const TOPE_DOCUMENTOS = 2000;

export const TIPOS = { pdf: 'PDF', docx: 'DOCX', xlsx: 'XLSX', csv: 'CSV' };

// Señales propias de datos personales. Por nombre de archivo y por encabezado de columna. Es una red gruesa: si
// atrapa de más, la persona lo saca de NO ABRIR; si atrapa de menos, el documento solo queda indexado por títulos.
const RE_NOMBRE_PERSONAL = /(client[ea]s?|contactos?|n[oó]mina|pacientes?|emplead[oa]s|alumn[oa]s|padr[oó]n|directorio|leads?|suscriptor|soci[oa]s|usuarios|curp|rfc|correos|tel[eé]fonos|expedientes?)/i;
const RE_COLUMNA_PERSONAL = /(e-?mail|correo|tel[eé]fono|celular|whats?app|\brfc\b|\bcurp\b|\bnss\b|\bdni\b|\bcuit\b|\brut\b|c[eé]dula|direcci[oó]n|domicilio|nacimiento|cumplea|pasaporte|\bine\b)/i;

export const pareceNombrePersonal = (rel) => RE_NOMBRE_PERSONAL.test(path.basename(rel));
export const hayColumnaPersonal = (encabezados) => encabezados.some((e) => RE_COLUMNA_PERSONAL.test(e));

// ---------- zip ----------

/** Lee el directorio central de un zip. Devuelve Map nombre → entrada, o lanza Error en español. */
export function leerZip(buf) {
  const minimo = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minimo; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('no es un zip válido (falta el directorio central)');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (p === 0xffffffff) throw new Error('zip de 64 bits: no soportado');
  const entradas = new Map();
  for (let k = 0; k < total; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('directorio central dañado');
    const bandera = buf.readUInt16LE(p + 8);
    const metodo = buf.readUInt16LE(p + 10);
    const comprimido = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + largoNombre);
    entradas.set(nombre, { metodo, comprimido, local, cifrado: Boolean(bandera & 1) });
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return entradas;
}

/** Saca una parte del zip como texto. null si no existe. */
export function parteZip(buf, entradas, nombre) {
  const e = entradas.get(nombre);
  if (!e) return null;
  if (e.cifrado) throw new Error('está cifrado con contraseña');
  if (e.local + 30 > buf.length || buf.readUInt32LE(e.local) !== 0x04034b50) throw new Error('encabezado local dañado');
  const inicio = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const datos = buf.subarray(inicio, inicio + e.comprimido);
  if (e.metodo === 0) return datos.toString('utf8');
  if (e.metodo === 8) return zlib.inflateRawSync(datos, { maxOutputLength: TOPE_DESCOMPRIMIDO }).toString('utf8');
  throw new Error(`método de compresión ${e.metodo} no soportado`);
}

// ---------- xml ----------

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function desescapar(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return ''; }
    }
    return ENTIDADES[e.toLowerCase()] ?? '';
  });
}
const corto = (s, n = TOPE_CELDA) => {
  const t = limpiarTexto(desescapar(s)).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const atributo = (etiqueta, nombre) => {
  const m = new RegExp(`\\b${nombre}="([^"]*)"`).exec(etiqueta);
  return m ? m[1] : null;
};

// ---------- docx ----------

const RE_ESTILO_TITULO = /^(heading|t[ií]?tulo|ttulo|titre|berschrift|title)\s*(\d?)$/i;

/** Párrafos de un document.xml: [{ texto, nivel }] (nivel 0 = párrafo normal). */
export function parrafosDocx(xml) {
  const salida = [];
  for (const m of xml.matchAll(/<w:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:p>)/g)) {
    const cuerpo = m[1] || '';
    const estilo = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(cuerpo);
    let nivel = 0;
    if (estilo) {
      const t = RE_ESTILO_TITULO.exec(estilo[1]);
      if (t) nivel = Number(t[2] || 1);
    }
    const texto = [...cuerpo.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join('');
    if (texto.trim()) salida.push({ texto, nivel });
  }
  return salida;
}

// ---------- xlsx ----------

export function textosCompartidos(xml) {
  if (!xml) return [];
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join(''));
}

/** Hojas del libro en orden: [{ nombre, ruta }]. */
export function hojasXlsx(buf, entradas) {
  const libro = parteZip(buf, entradas, 'xl/workbook.xml');
  if (!libro) throw new Error('le falta xl/workbook.xml');
  const rels = parteZip(buf, entradas, 'xl/_rels/workbook.xml.rels') || '';
  const destino = new Map();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = atributo(m[0], 'Id');
    const t = atributo(m[0], 'Target');
    if (id && t) destino.set(id, t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`);
  }
  return [...libro.matchAll(/<sheet\b[^>]*>/g)].map((m, i) => {
    const id = atributo(m[0], 'r:id');
    return { nombre: desescapar(atributo(m[0], 'name') || `Hoja${i + 1}`), ruta: destino.get(id) || `xl/worksheets/sheet${i + 1}.xml` };
  });
}

const colANum = (letras) => [...letras].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0);

/** Filas de una hoja: Map número de fila → arreglo de celdas (texto). */
export function filasHoja(xml, compartidos, desde = 1, hasta = Infinity) {
  const filas = new Map();
  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(atributo(m[1], 'r'));
    if (!r || r < desde) continue;
    if (r > hasta) break;
    const celdas = [];
    for (const c of (m[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = atributo(c[1], 'r') || '';
      const col = colANum((/^[A-Z]+/.exec(ref) || ['A'])[0]);
      const tipo = atributo(c[1], 't');
      const cuerpo = c[2] || '';
      let valor = '';
      if (tipo === 'inlineStr') valor = [...cuerpo.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((x) => x[1]).join('');
      else {
        const v = /<v>([^<]*)<\/v>/.exec(cuerpo);
        valor = v ? v[1] : '';
        if (tipo === 's' && valor !== '') valor = compartidos[Number(valor)] ?? '';
      }
      celdas[col - 1] = corto(valor);
    }
    filas.set(r, Array.from(celdas, (x) => x ?? ''));
  }
  return filas;
}

// ---------- pdf ----------

/** Cuenta páginas de un PDF por su estructura. Devuelve { paginas, cifrado } o lanza si no parece PDF. */
export function infoPdf(buf) {
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('no empieza como PDF');
  const texto = buf.toString('latin1');
  const cifrado = /\/Encrypt\b/.test(texto);
  let paginas = (texto.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  if (!paginas) {
    // Con objetos comprimidos las páginas no se ven sueltas; el árbol de páginas trae el total en /Count.
    const cuentas = [...texto.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)]
      .map((m) => Number(m[1] || m[2]));
    paginas = cuentas.length ? Math.max(...cuentas) : 0;
  }
  return { paginas: paginas || null, cifrado };
}

/** Rangos sugeridos para leer un PDF largo con Read (pages). */
export function rangos(paginas) {
  if (!paginas || paginas <= PDF_LARGO) return [];
  const r = [];
  for (let i = 1; i <= paginas; i += PAGINAS_POR_RANGO) r.push(`${i}-${Math.min(paginas, i + PAGINAS_POR_RANGO - 1)}`);
  return r;
}

// ---------- ficha de un documento ----------

/** Describe un documento. Nunca lanza: los problemas quedan en «problema». */
export function describir(raiz, rel) {
  const abs = path.join(raiz, rel);
  const ext = path.extname(rel).slice(1).toLowerCase();
  const ficha = { ruta: rel, tipo: TIPOS[ext], bytes: 0, personal: false, problema: null };
  try {
    const st = fs.statSync(abs);
    ficha.bytes = st.size;
    if (st.size > TOPE_ARCHIVO) { ficha.problema = 'pesa más de 200 MB; no se abrió'; return ficha; }
    if (pareceNombrePersonal(rel)) { ficha.personal = true; return ficha; }
    const buf = fs.readFileSync(abs);
    if (ext === 'pdf') {
      const i = infoPdf(buf);
      ficha.paginas = i.paginas;
      if (i.cifrado) ficha.problema = 'está cifrado; Read no lo podrá abrir';
      ficha.rangos = rangos(i.paginas);
    } else if (ext === 'docx') {
      const z = leerZip(buf);
      const xml = parteZip(buf, z, 'word/document.xml');
      if (!xml) throw new Error('le falta word/document.xml');
      const ps = parrafosDocx(xml);
      ficha.parrafos = ps.length;
      ficha.titulos = ps.map((p, i) => ({ ...p, n: i + 1 })).filter((p) => p.nivel > 0).slice(0, TOPE_TITULOS)
        .map((p) => ({ n: p.n, nivel: p.nivel, texto: corto(p.texto, 80) }));
    } else if (ext === 'xlsx') {
      const z = leerZip(buf);
      const comp = textosCompartidos(parteZip(buf, z, 'xl/sharedStrings.xml'));
      ficha.hojas = hojasXlsx(buf, z).map((h) => {
        const xml = parteZip(buf, z, h.ruta) || '';
        const dim = /<dimension\b[^>]*ref="([^"]+)"/.exec(xml);
        const primera = [...filasHoja(xml, comp, 1, 1).values()][0] || [];
        return { nombre: corto(h.nombre, 60), rango: dim ? dim[1] : null, encabezados: primera.filter(Boolean).slice(0, TOPE_ENCABEZADOS) };
      });
      if (ficha.hojas.some((h) => hayColumnaPersonal(h.encabezados))) {
        ficha.personal = true;
        delete ficha.hojas;
      }
    } else if (ext === 'csv') {
      const texto = buf.toString('utf8');
      const primera = (texto.split(/\r?\n/, 1)[0] || '').split(/[,;\t]/).map((c) => corto(c.replace(/^"|"$/g, ''), 60));
      ficha.filas = Math.max(0, texto.split('\n').filter((l) => l.trim()).length - 1);
      if (hayColumnaPersonal(primera)) ficha.personal = true;
      else ficha.encabezados = primera.filter(Boolean).slice(0, TOPE_ENCABEZADOS);
    }
  } catch (e) {
    ficha.problema = `no se pudo leer: ${e.message}`;
  }
  return ficha;
}

/** Recorre el proyecto y describe cada documento. */
export function recorrer(raiz) {
  const docs = listarArchivos(raiz).filter((rel) => TIPOS[path.extname(rel).slice(1).toLowerCase()]);
  const fichas = docs.slice(0, TOPE_DOCUMENTOS).map((rel) => describir(raiz, rel));
  return { fichas, omitidos: Math.max(0, docs.length - TOPE_DOCUMENTOS) };
}

const tam = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Arma documentos.md (bajo TOPE_FICHA) con lo útil arriba y NO ABRIR al final. */
export function armarFicha({ fichas, omitidos }, fecha = fechaLocal()) {
  const normales = fichas.filter((f) => !f.personal);
  const personales = fichas.filter((f) => f.personal);
  const linea = (f) => {
    const base = `- \`${f.ruta}\` · ${f.tipo} · ${tam(f.bytes)}`;
    if (f.problema) return `${base} · ${f.problema}`;
    if (f.tipo === 'PDF') {
      if (!f.paginas) return `${base} · páginas sin contar · leer por rango`;
      return f.rangos.length ? `${base} · ${f.paginas} págs. · leer por rango: ${f.rangos.slice(0, 4).join(', ')}${f.rangos.length > 4 ? ', …' : ''}` : `${base} · ${f.paginas} págs.`;
    }
    if (f.tipo === 'DOCX') return `${base} · ${f.parrafos} párrafos${f.titulos.length ? ` · títulos: ${f.titulos.map((t) => `${t.texto} (¶${t.n})`).join('; ')}` : ''}`;
    if (f.tipo === 'XLSX') return `${base} · hojas: ${f.hojas.map((h) => `${h.nombre}${h.rango ? ` [${h.rango}]` : ''}${h.encabezados.length ? ` (${h.encabezados.join(', ')})` : ''}`).join('; ')}`;
    return `${base} · ${f.filas} filas${f.encabezados?.length ? ` · columnas: ${f.encabezados.join(', ')}` : ''}`;
  };
  const porCarpeta = new Map();
  for (const f of normales) {
    const c = path.posix.dirname(f.ruta);
    if (!porCarpeta.has(c)) porCarpeta.set(c, []);
    porCarpeta.get(c).push(f);
  }
  const arriba = [
    `# Documentos del proyecto (${fecha})`,
    '',
    'Lo arma la skill «carpeta-de-documentos». Solo rutas, páginas, títulos, hojas y encabezados: nada del contenido.',
    'PDF largos: Read con pages, de 20 en 20. DOCX y XLSX: leer-oficina.mjs con --parrafos o --hoja y --filas.',
  ];
  const abajo = ['', '## NO ABRIR (parecen tener datos personales; solo ruta, tamaño y tipo)'];
  abajo.push(...(personales.length ? personales.map((f) => `- \`${f.ruta}\` · ${f.tipo} · ${tam(f.bytes)}`) : ['- Ninguno detectado.']));
  if (omitidos) abajo.push('', `(${omitidos} documentos más no entraron; corre por subcarpeta con --raiz.)`);
  const cola = abajo.join('\n');
  const cuerpo = [];
  let usado = arriba.join('\n').length + cola.length + 80;
  let fuera = 0;
  for (const [carpeta, fs_] of [...porCarpeta.entries()].sort()) {
    const bloque = ['', `## ${carpeta === '.' ? '(raíz)' : `${carpeta}/`}`, ...fs_.map(linea)].join('\n');
    if (usado + bloque.length > TOPE_FICHA) { fuera += fs_.length; continue; }
    cuerpo.push(bloque);
    usado += bloque.length;
  }
  if (fuera) cuerpo.push('', `(${fuera} documentos no cupieron en esta ficha; están en documentos.json.)`);
  return `${[...arriba, ...cuerpo].join('\n')}\n${cola}\n`;
}

// ---------- lectura de un pedazo ----------

const rango = (s, tope, nombre) => {
  const m = /^(\d+)-(\d+)$/.exec(String(s));
  if (!m) salirUso(`--${nombre} va como «a-b», por ejemplo 1-50`);
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a < 1 || b < a) salirUso(`--${nombre}: el rango debe empezar en 1 o más y terminar después de empezar`);
  return { a, b: Math.min(b, a + tope - 1), recortado: b - a + 1 > tope };
};

/** Lee un pedazo de un archivo. Devuelve { codigo, texto, datos }. */
export function leerPedazo(raiz, archivo, o) {
  const abs = path.resolve(process.cwd(), archivo);
  const rel = relativa(raiz, abs) || archivo;
  if (esSecreto(rel)) return { codigo: 1, texto: `No abro ${rel}: es un archivo de secretos.` };
  if (!fs.existsSync(abs)) return { codigo: 2, texto: `No existe ${archivo}.` };
  const ext = path.extname(abs).slice(1).toLowerCase();
  if (!['xlsx', 'docx', 'pdf'].includes(ext)) return { codigo: 2, texto: 'Con --archivo solo leo .xlsx, .docx o .pdf.' };
  const ficha = describir(path.dirname(abs), path.basename(abs));
  ficha.ruta = rel;
  if (ficha.problema) return { codigo: 1, texto: `${rel}: ${ficha.problema}.`, datos: ficha };
  if (ficha.personal && !o.si) {
    return { codigo: 1, texto: `${rel} parece tener datos personales. Lo que leas aquí viaja a Anthropic como el resto de la conversación. Si la persona lo pide de todos modos, repite con --si.`, datos: { ruta: rel, personal: true } };
  }
  const buf = fs.readFileSync(abs);
  if (ext === 'pdf') {
    const r = ficha.rangos?.length ? `Léelo con Read y pages, por ejemplo pages: "${ficha.rangos[0]}".` : 'Es corto: Read lo abre completo.';
    return { codigo: 0, texto: `${rel}: ${ficha.paginas ?? 'sin contar'} páginas. ${r} Para sacar texto, pdftotext (si lo tienes instalado).`, datos: ficha };
  }
  const z = leerZip(buf);
  if (ext === 'docx') {
    const ps = parrafosDocx(parteZip(buf, z, 'word/document.xml') || '');
    if (!o.parrafos) {
      const t = ficha.titulos?.length ? ficha.titulos.map((x) => `¶${x.n} ${'#'.repeat(x.nivel)} ${x.texto}`).join('\n') : '(sin títulos con estilo)';
      return { codigo: 0, texto: `${rel}: ${ps.length} párrafos.\n${t}\nPide párrafos con --parrafos a-b (hasta ${TOPE_PARRAFOS}).`, datos: ficha };
    }
    const { a, b, recortado } = rango(o.parrafos, TOPE_PARRAFOS, 'parrafos');
    const filas = ps.slice(a - 1, b).map((p, i) => `¶${a + i}\t${limpiarTexto(desescapar(p.texto))}`);
    const pie = recortado ? `\n[Recortado a ${TOPE_PARRAFOS} párrafos; pide el siguiente rango desde ¶${b + 1}.]` : '';
    return { codigo: filas.length ? 0 : 1, texto: filas.length ? `${filas.join('\n')}${pie}` : `No hay párrafos en ese rango (el documento tiene ${ps.length}).`, datos: { ruta: rel, desde: a, hasta: b, parrafos: filas.length } };
  }
  const hojas = hojasXlsx(buf, z);
  if (o.hoja === undefined) {
    const t = (ficha.hojas || []).map((h, i) => `${i + 1}. ${h.nombre}${h.rango ? ` [${h.rango}]` : ''}${h.encabezados.length ? `: ${h.encabezados.join(', ')}` : ''}`).join('\n');
    return { codigo: 0, texto: `${rel}: ${hojas.length} hoja(s).\n${t || hojas.map((h, i) => `${i + 1}. ${h.nombre}`).join('\n')}\nPide filas con --hoja <número o nombre> --filas a-b (hasta ${TOPE_FILAS}).`, datos: ficha };
  }
  const n = Number(o.hoja);
  const hoja = Number.isInteger(n) && n >= 1 ? hojas[n - 1] : hojas.find((h) => h.nombre === o.hoja);
  if (!hoja) return { codigo: 1, texto: `No encontré la hoja «${o.hoja}». Hay: ${hojas.map((h) => h.nombre).join(', ')}.` };
  const { a, b, recortado } = rango(o.filas ?? '1-20', TOPE_FILAS, 'filas');
  const comp = textosCompartidos(parteZip(buf, z, 'xl/sharedStrings.xml'));
  const filas = filasHoja(parteZip(buf, z, hoja.ruta) || '', comp, a, b);
  const lineas = [...filas.entries()].map(([r, celdas]) => `${r}\t${celdas.join('\t')}`);
  const pie = recortado ? `\n[Recortado a ${TOPE_FILAS} filas; pide el siguiente rango desde la fila ${b + 1}.]` : '';
  return {
    codigo: lineas.length ? 0 : 1,
    texto: lineas.length ? `${rel} · hoja «${hoja.nombre}» · filas ${a}-${b}\n${lineas.join('\n')}${pie}` : `La hoja «${hoja.nombre}» no tiene filas en ${a}-${b}.`,
    datos: { ruta: rel, hoja: hoja.nombre, desde: a, hasta: b, filas: lineas.length },
  };
}

const AYUDA = `leer-oficina.mjs: ficha de PDF, DOCX, XLSX y CSV sin abrirlos enteros, y lectura de un pedazo

Uso:
  node leer-oficina.mjs [--raiz <carpeta>] [--json] [--escribir]
  node leer-oficina.mjs --archivo <x.xlsx> [--hoja <número o nombre>] [--filas a-b] [--si] [--json]
  node leer-oficina.mjs --archivo <x.docx> [--parrafos a-b] [--si] [--json]
  node leer-oficina.mjs --archivo <x.pdf> [--json]

Sin --archivo recorre el proyecto (respeta .gitignore; nunca abre .env ni llaves) y, con --escribir, deja
${CARPETA}/documentos.md (hasta ${TOPE_FICHA.toLocaleString('en-US')} caracteres) y ${CARPETA}/documentos.json. Del PDF
solo cuenta páginas; para el texto sugiere pdftotext. Por consulta: hasta ${TOPE_FILAS} filas o ${TOPE_PARRAFOS} párrafos,
celdas de hasta ${TOPE_CELDA} caracteres. Los archivos que parecen tener datos personales van a NO ABRIR y para
leerlos hace falta --si (lo pide la persona).

Salida: 0 = listo · 1 = hubo documentos dañados o cifrados, la hoja o el rango no existen, o el archivo parece
personal y falta --si · 2 = error de uso.`;

function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'archivo', 'hoja', 'filas', 'parrafos'], ['json', 'escribir', 'si', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  if (o.raiz && !fs.existsSync(path.resolve(o.raiz))) salirUso(`no existe la carpeta ${o.raiz}`);
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  if (o.archivo !== undefined) {
    if (o.escribir) salirUso('--escribir va sin --archivo');
    if ((o.hoja !== undefined || o.filas !== undefined) && o.parrafos !== undefined) salirUso('--hoja/--filas son de XLSX y --parrafos de DOCX: elige uno');
    const r = leerPedazo(raiz, o.archivo, o);
    if (r.codigo === 2) salirUso(r.texto);
    process.stdout.write(o.json ? `${JSON.stringify({ ok: r.codigo === 0, mensaje: r.texto, ...(r.datos ? { datos: r.datos } : {}) })}\n` : `${r.texto}\n`);
    return r.codigo;
  }
  if (o.hoja !== undefined || o.filas !== undefined || o.parrafos !== undefined || o.si) salirUso('--hoja, --filas, --parrafos y --si van con --archivo');
  const res = recorrer(raiz);
  const ficha = armarFicha(res);
  const problemas = res.fichas.filter((f) => f.problema);
  if (o.escribir) {
    const base = path.join(raiz, CARPETA);
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, 'documentos.md'), ficha);
    fs.writeFileSync(path.join(base, 'documentos.json'), `${JSON.stringify({ fecha: fechaLocal(), ...res }, null, 2)}\n`);
  }
  if (o.json) {
    process.stdout.write(`${JSON.stringify({ ok: problemas.length === 0, documentos: res.fichas.length, personales: res.fichas.filter((f) => f.personal).length, problemas: problemas.length, omitidos: res.omitidos, escrito: Boolean(o.escribir), fichas: res.fichas })}\n`);
  } else {
    process.stdout.write(`${ficha}\n${o.escribir ? `Escribí ${CARPETA}/documentos.md y documentos.json.` : 'Vista previa: con --escribir lo guardo en ' + CARPETA + '/documentos.md.'}\n`);
  }
  return problemas.length ? 1 : 0;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  try { process.exit(main()); } catch (e) {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  }
}
