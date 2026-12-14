#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// radiografia.mjs: escanea el proyecto en local y encuentra lo que hace que Claude lea de más (textos gigantes,
// logs, generados, vendorizados, binarios pesados, SKILL.md repetidos, PDF largos, datos personales, invisibles en
// archivos de instrucciones, raíz que parece carpeta personal). Por cada fuga da tokens estimados (rango), motivo y
// arreglo; decide la escala y propone la lista NO ABRIR. Nunca copia texto del proyecto: solo rutas, conteos y tipos.
// Solo librería estándar, sin red.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, CARPETAS_SALTAR, encontrarRaiz, listarArchivos, esSecreto, limpiarTexto, tieneInvisibles, fechaLocal,
  leerArgs, salirUso, leerJson,
} from './_base.mjs';
import { tipoDeContenido, estimar, caracteresDeBuffer, lineasDeBuffer, rangoEnTexto, extension } from './_estimar.mjs';
import { contarLenguajes, dominante, tipoDeProyecto, escalaDe, detectarPaquetes } from './_lenguajes.mjs';

// Umbrales propios (cada uno con su porqué):
// - Texto gigante: más de 100 KB o 2,500 líneas. 100 KB de prosa son ≈40,000 tokens estimados, la quinta parte de
//   una ventana de 200K, por abrir un solo archivo; 2,500 líneas de ≈40 caracteres llegan a lo mismo.
export const GIGANTE_BYTES = 100 * 1024;
export const GIGANTE_LINEAS = 2500;
// - Log largo: más de 2,000 líneas. Un log así casi nunca se lee entero para encontrar un error; se filtra.
export const LOG_LINEAS = 2000;
// - Binario pesado: más de 1 MB. Abajo de eso suele ser un ícono o una captura chica; arriba, Claude no gana nada
//   abriéndolo y las imágenes grandes cuestan por resolución, no por bytes.
export const BINARIO_PESADO = 1024 * 1024;
// - PDF largo: más de 10 páginas. Arriba de eso Read ya lo pide por rangos de páginas.
export const PDF_PAGINAS = 10;
// - Una carpeta generada o vendorizada pasa de «baja» a «media» si suma más de 40,000 tokens estimados (lo mismo que
//   un texto gigante).
export const CARPETA_MEDIA_TOKENS = 40000;
// No se lee el contenido de archivos de más de 20 MB: se estiman por tamaño (bytes ≈ caracteres) para no tardar.
const LEER_MAX = 20 * 1024 * 1024;
// 5 o más archivos de NO ABRIR en la misma carpeta, con la misma extensión y motivo, se juntan en un patrón: más de 4
// líneas iguales en el mapa ya son ruido.
export const AGRUPAR = 5;

// Marcas propias de lo generado y lo vendorizado (por nombre de carpeta o de archivo).
const CARPETAS_GENERADAS = new Set(['dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.turbo', 'coverage', 'target', '__snapshots__', 'generated', 'storybook-static', '.output']);
const CARPETAS_VENDOR = new Set(['vendor', 'third_party', 'third-party', 'node_modules', 'bower_components', 'Pods', '.venv', 'venv', 'site-packages']);
const ARCHIVOS_GENERADOS = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum|bun\.lockb)$|\.min\.(js|css)$|\.(js|css)\.map$|\.bundle\.js$|_pb2\.py$|\.pb\.go$|\.generated\.\w+$/i;
// Nombres que sugieren datos de personas. Solo se mira el nombre y el tipo, nunca el contenido.
const NOMBRE_PERSONAL = /(client|customer|usuari|users?\b|contact|leads?\b|emplead|employee|nomina|payroll|pacient|patient|alumn|student|correos|emails?\b|telefon|phones?\b|socios|members|suscript|subscriber|padron|rfc|curp)/i;
const EXT_DATOS = new Set(['csv', 'tsv', 'xlsx', 'xls', 'ods', 'json', 'jsonl', 'ndjson', 'sql', 'db', 'sqlite', 'sqlite3', 'vcf', 'parquet']);
// Archivos que Claude lee como instrucciones: si traen invisibles, pueden esconder órdenes.
const RE_INSTRUCCIONES = /(^|\/)(CLAUDE(\.local)?\.md|AGENTS\.md|SKILL\.md|MAP\.md|\.cursorrules)$|(^|\/)\.claude\/(rules|agents|commands)\/[^/]+\.md$/;
// Nombres de carpeta personal (Escritorio, Descargas, Documentos en español e inglés).
const CARPETAS_PERSONALES = new Set(['desktop', 'escritorio', 'downloads', 'descargas', 'documents', 'documentos', 'mis documentos']);

const SEVERIDAD = { alta: 3, media: 2, baja: 1 };

const AYUDA = `radiografia.mjs: encuentra en qué se le van los tokens a Claude en este proyecto (todo local)

Uso:
  node radiografia.mjs [--raiz .] [--anterior radiografia.json] [--rapido] [--escribir] [--json]

Qué busca: textos de más de ${GIGANTE_BYTES / 1024} KB o ${GIGANTE_LINEAS.toLocaleString('en-US')} líneas, logs de más de ${LOG_LINEAS.toLocaleString('en-US')} líneas, carpetas generadas o
vendorizadas, binarios de más de 1 MB, SKILL.md repetidos, PDF de más de ${PDF_PAGINAS} páginas, archivos de datos con
nombre de personas (solo por ruta), caracteres invisibles en archivos de instrucciones y una raíz que parece tu
carpeta personal. Los .env, llaves y credenciales se saltan por código y solo se cuentan.

  --raiz       carpeta del proyecto (por defecto sube desde aquí hasta .git o .token-architect/)
  --anterior   radiografía previa: reporta solo lo nuevo y cuántas fugas se resolvieron
  --rapido     solo tamaños, sin leer contenido (para el diagnóstico de «empezar»)
  --escribir   guarda .token-architect/radiografia.json y radiografia.md
  --json       salida en JSON

Los tokens son estimados (rango); la cifra real está en /usage y /context.
Salida: 0 = sin fugas altas · 1 = hay fugas altas · 2 = error de uso.`;

/** Lee lo justo de un archivo: tamaño, caracteres, líneas, páginas (PDF) e invisibles (instrucciones). */
function medirArchivo(raiz, rel, rapido) {
  const abs = path.join(raiz, rel);
  let st;
  try { st = fs.statSync(abs); } catch { return null; }
  if (!st.isFile()) return null;
  const tipo = tipoDeContenido(rel);
  const m = { ruta: rel, bytes: st.size, tipo, caracteres: st.size, lineas: null, paginas: null, invisibles: false };
  const esPdf = extension(rel) === 'pdf';
  if (rapido || st.size > LEER_MAX || (tipo === 'binario' && !esPdf)) return m;
  let buf;
  try { buf = fs.readFileSync(abs); } catch { return m; }
  if (esPdf) {
    // Páginas por estructura (objetos /Type /Page), sin extraer texto. PDF cifrados o comprimidos pueden dar 0.
    m.paginas = (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length || null;
    return m;
  }
  m.caracteres = caracteresDeBuffer(buf);
  m.lineas = lineasDeBuffer(buf);
  if (RE_INSTRUCCIONES.test(rel)) m.invisibles = tieneInvisibles(buf.toString('utf8'));
  return m;
}

// Carpeta marcada: el prefijo de la ruta hasta la primera carpeta generada o vendorizada (p. ej. «apps/web/dist»).
function carpetaMarcada(rel) {
  const partes = rel.split('/');
  for (let i = 0; i < partes.length - 1; i++) {
    if (CARPETAS_VENDOR.has(partes[i])) return { carpeta: partes.slice(0, i + 1).join('/'), tipo: 'vendorizado' };
    if (CARPETAS_GENERADAS.has(partes[i])) return { carpeta: partes.slice(0, i + 1).join('/'), tipo: 'generado' };
  }
  return null;
}

function nombreDeSkill(raiz, rel) {
  try {
    const t = fs.readFileSync(path.join(raiz, rel), 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t);
    const n = fm && /^name:\s*["']?([\w.-]+)/m.exec(fm[1]);
    return { nombre: n ? n[1] : null, huella: crypto.createHash('sha1').update(t).digest('hex') };
  } catch { return null; }
}

/** Extra: archivos de instrucciones que git ignora (CLAUDE.local.md casi siempre) y que también se cargan. */
function instruccionesIgnoradas(raiz, archivos) {
  const ya = new Set(archivos);
  const extra = [];
  for (const rel of ['CLAUDE.local.md', 'CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md']) {
    if (!ya.has(rel) && fs.existsSync(path.join(raiz, rel))) extra.push(rel);
  }
  for (const sub of ['.claude/rules', '.claude/agents', '.claude/commands']) {
    try {
      for (const n of fs.readdirSync(path.join(raiz, sub))) {
        const rel = `${sub}/${n}`;
        if (n.endsWith('.md') && !ya.has(rel)) extra.push(rel);
      }
    } catch { /* no existe */ }
  }
  return extra;
}

function fuga(f) {
  return { ...f, estimado: f.estimado ?? null };
}

/** El diagnóstico completo. No escribe nada; devuelve el objeto que va a JSON y a markdown. */
export function radiografiar(raiz, { rapido = false, anterior = null } = {}) {
  const avisos = [];
  const lista = listarArchivos(raiz);
  const conGit = fs.existsSync(path.join(raiz, '.git'));
  // Secretos: listarArchivos ya los quita; aquí solo se cuentan para proponer reglas deny (sin abrirlos).
  let secretos = 0;
  if (conGit) {
    // git ls-files sin filtrar, solo para contar los que existen y nunca abrirlos.
    const r = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: raiz, encoding: 'utf8', timeout: 15000, maxBuffer: 256 * 1024 * 1024 });
    if (r.status === 0) secretos = r.stdout.split('\0').filter((x) => x && esSecreto(x)).length;
  }
  const enLista = new Set(lista);
  const archivos = [...lista];
  for (const extra of instruccionesIgnoradas(raiz, lista)) archivos.push(extra);

  const fugas = [];
  const medidas = [];
  const porCarpeta = new Map();
  const skills = [];
  let pesoTexto = 0;
  let pesoMinimo = 0;

  for (const rel of archivos) {
    const m = medirArchivo(raiz, rel, rapido);
    if (!m) continue;
    medidas.push(m);
    const est = estimar(m.caracteres, m.tipo);
    if (m.tipo !== 'binario' && enLista.has(rel)) { pesoTexto += est.tokens; pesoMinimo += est.minimo; }
    const marca = carpetaMarcada(rel);
    if (marca) {
      const c = porCarpeta.get(marca.carpeta) ?? { tipo: marca.tipo, archivos: 0, bytes: 0, tokens: 0, minimo: 0 };
      c.archivos++;
      c.bytes += m.bytes;
      if (m.tipo !== 'binario') { c.tokens += est.tokens; c.minimo += est.minimo; }
      porCarpeta.set(marca.carpeta, c);
      continue;
    }
    const base = rel.split('/').pop();
    if (base === 'SKILL.md') skills.push(rel);
    if (m.invisibles) {
      fugas.push(fuga({ tipo: 'invisibles', severidad: 'alta', ruta: rel, bytes: m.bytes, motivo: 'archivo de instrucciones con caracteres invisibles: pueden esconder órdenes que no ves en el editor', arreglo: 'revísalo a mano y límpialo (con tu «sí»); el mapa nunca copia su texto' }));
    }
    const ext = extension(rel);
    if ((NOMBRE_PERSONAL.test(base) && EXT_DATOS.has(ext)) || ext === 'vcf') {
      fugas.push(fuga({ tipo: 'datos-personales', severidad: 'alta', ruta: rel, bytes: m.bytes, motivo: 'por el nombre y el tipo parece tener datos de personas; lo que Claude lee viaja a la API', arreglo: 'NO ABRIR (solo ruta, tamaño y tipo en el mapa)', noAbrir: 'nunca' }));
      continue;
    }
    if (ARCHIVOS_GENERADOS.test(rel)) {
      if (est.tokens && est.tokens >= 2000) {
        fugas.push(fuga({ tipo: 'generado', severidad: 'baja', ruta: rel, bytes: m.bytes, lineas: m.lineas, estimado: est, motivo: 'archivo generado (lock, minificado o mapa de fuentes): no se edita a mano', arreglo: 'NO ABRIR y regla deny de Read', noAbrir: 'nunca' }));
      }
      continue;
    }
    if (ext === 'pdf') {
      if (m.paginas && m.paginas > PDF_PAGINAS) {
        fugas.push(fuga({ tipo: 'pdf-largo', severidad: 'media', ruta: rel, bytes: m.bytes, paginas: m.paginas, motivo: `PDF de ${m.paginas} páginas: Read lo abre por rangos`, arreglo: 'leer por rango de páginas; anotado en el mapa', noAbrir: 'por-rango' }));
      } else if (m.bytes > BINARIO_PESADO) {
        fugas.push(fuga({ tipo: 'binario-pesado', severidad: 'baja', ruta: rel, bytes: m.bytes, motivo: 'PDF pesado (no pude contar sus páginas)', arreglo: 'leer por rango de páginas', noAbrir: 'por-rango' }));
      }
      continue;
    }
    if (ext === 'svg' && m.bytes > GIGANTE_BYTES) {
      fugas.push(fuga({ tipo: 'binario-pesado', severidad: 'baja', ruta: rel, bytes: m.bytes, estimado: est, motivo: 'imagen vectorial grande: es texto, pero nadie la lee como texto', arreglo: 'NO ABRIR', noAbrir: 'nunca' }));
      continue;
    }
    if (m.tipo === 'binario') {
      if (m.bytes > BINARIO_PESADO) {
        fugas.push(fuga({ tipo: 'binario-pesado', severidad: 'baja', ruta: rel, bytes: m.bytes, motivo: 'binario de más de 1 MB: Read no lo abre o lo cobra por resolución', arreglo: 'NO ABRIR', noAbrir: 'nunca' }));
      }
      continue;
    }
    const esLog = m.tipo === 'datos' && (/\.log(\.\d+)?$/i.test(base) || /(^|\/)logs?\//i.test(rel));
    if (esLog) {
      if ((m.lineas ?? 0) > LOG_LINEAS || m.bytes > GIGANTE_BYTES) {
        fugas.push(fuga({ tipo: 'log', severidad: 'alta', ruta: rel, bytes: m.bytes, lineas: m.lineas, estimado: est, motivo: 'log largo dentro del proyecto', arreglo: 'NO ABRIR; para ver un error, filtra con salida-corta o lee por rango; si sobra, cuarentena con tu «sí»', noAbrir: 'nunca' }));
      } else if (m.bytes > 0) {
        fugas.push(fuga({ tipo: 'log', severidad: 'media', ruta: rel, bytes: m.bytes, lineas: m.lineas, estimado: est, motivo: 'log dentro del proyecto: crece solo', arreglo: 'NO ABRIR y agregarlo a .gitignore', noAbrir: 'nunca' }));
      }
      continue;
    }
    if (m.bytes > GIGANTE_BYTES || (m.lineas ?? 0) > GIGANTE_LINEAS) {
      fugas.push(fuga({ tipo: 'texto-gigante', severidad: 'alta', ruta: rel, bytes: m.bytes, lineas: m.lineas, estimado: est, motivo: 'texto gigante: abrirlo entero cuesta como media conversación', arreglo: 'leer por rango (offset y limit) o buscar dentro con el buscador', noAbrir: 'por-rango' }));
    }
  }

  // Carpetas generadas o vendorizadas (una entrada por carpeta).
  for (const [carpeta, c] of [...porCarpeta].sort()) {
    const sev = c.tokens > CARPETA_MEDIA_TOKENS ? 'media' : 'baja';
    fugas.push(fuga({ tipo: c.tipo, severidad: sev, ruta: `${carpeta}/`, carpeta: true, archivos: c.archivos, bytes: c.bytes, estimado: { tokens: c.tokens, minimo: c.minimo, tipo: 'mixto' }, motivo: c.tipo === 'generado' ? 'carpeta generada por una herramienta: se regenera, no se lee' : 'código de terceros copiado al proyecto', arreglo: `NO ABRIR y regla deny Read(./${carpeta}/**/*) para que se pueda listar pero no abrir`, noAbrir: 'nunca' }));
  }
  // Sin git, el recorrido propio salta dependencias y compilados: se avisan como carpetas a no abrir.
  if (!conGit) {
    avisos.push('Sin git: no hay .gitignore que respetar; se saltaron carpetas típicas de dependencias y compilados.');
    for (const n of CARPETAS_SALTAR) {
      if (n === '.git' || n === CARPETA) continue;
      try {
        if (fs.statSync(path.join(raiz, n)).isDirectory()) {
          fugas.push(fuga({ tipo: CARPETAS_VENDOR.has(n) ? 'vendorizado' : 'generado', severidad: 'baja', ruta: `${n}/`, carpeta: true, motivo: 'carpeta de dependencias, compilados o caché (no se midió)', arreglo: `NO ABRIR y regla deny Read(./${n}/**/*)`, noAbrir: 'nunca' }));
        }
      } catch { /* no existe */ }
    }
  }

  // SKILL.md repetidos: mismo name o mismo contenido en dos lugares se cobran dos veces en cada sesión.
  const grupos = new Map();
  for (const rel of skills) {
    const s = nombreDeSkill(raiz, rel);
    if (!s) continue;
    for (const llave of [s.nombre && `nombre:${s.nombre}`, `huella:${s.huella}`].filter(Boolean)) {
      grupos.set(llave, [...(grupos.get(llave) ?? []), rel]);
    }
  }
  const vistos = new Set();
  for (const [llave, rutas] of grupos) {
    const unicas = [...new Set(rutas)];
    const clave = unicas.join('|');
    if (unicas.length < 2 || vistos.has(clave)) continue;
    vistos.add(clave);
    fugas.push(fuga({ tipo: 'skill-duplicado', severidad: 'media', ruta: unicas[0], repetidos: unicas, motivo: `${unicas.length} SKILL.md con ${llave.startsWith('nombre') ? 'el mismo nombre' : 'el mismo contenido'}: su descripción se paga dos veces en cada sesión`, arreglo: 'quedarte con uno y borrar o mover los demás (lo haces tú)' }));
  }

  // Raíz que parece carpeta personal.
  const nombreRaiz = path.basename(raiz).trim().toLowerCase();
  if (path.resolve(raiz) === path.resolve(os.homedir()) || CARPETAS_PERSONALES.has(nombreRaiz)) {
    fugas.push(fuga({ tipo: 'carpeta-personal', severidad: 'alta', ruta: './', carpeta: true, motivo: 'la raíz parece tu carpeta personal (Escritorio, Descargas o tu usuario): todo lo que hay ahí es candidato a leerse', arreglo: 'abre Claude Code en la carpeta del proyecto, no en la personal' }));
  }

  if (secretos) {
    avisos.push(`${secretos} archivo(s) tipo .env, llave o credencial: los scripts los saltan por código y nunca se abren. regla-del-mapa propone reglas deny para Read.`);
  }

  const total = lista.length;
  const lenguajes = contarLenguajes(lista);
  const tipoProyecto = tipoDeProyecto(lista);
  const paquetes = detectarPaquetes(raiz, lista);
  const escala = escalaDe(total, tipoProyecto, paquetes);

  // Lista NO ABRIR: una entrada por fuga que la pide (carpetas primero). Si una carpeta tiene AGRUPAR o más archivos
  // de la misma extensión y el mismo motivo, van juntos como patrón (carpeta/*.ext) para que la lista siga corta.
  let noAbrir = fugas
    .filter((f) => f.noAbrir)
    .map((f) => ({ ruta: f.ruta, carpeta: Boolean(f.carpeta), modo: f.noAbrir, motivo: f.tipo }));
  const grupos2 = new Map();
  for (const n of noAbrir) {
    if (n.carpeta || !n.ruta.includes('.')) continue;
    const k = `${path.posix.dirname(n.ruta)}|${extension(n.ruta)}|${n.modo}|${n.motivo}`;
    grupos2.set(k, [...(grupos2.get(k) ?? []), n]);
  }
  for (const [k, ns] of grupos2) {
    if (ns.length < AGRUPAR) continue;
    const [dir, ext] = k.split('|');
    noAbrir = noAbrir.filter((n) => !ns.includes(n));
    noAbrir.push({ ruta: `${dir === '.' ? '' : `${dir}/`}*.${ext}`, carpeta: false, patron: true, archivos: ns.length, modo: ns[0].modo, motivo: ns[0].motivo });
  }
  noAbrir.sort((a, b) => Number(b.carpeta) - Number(a.carpeta) || a.ruta.localeCompare(b.ruta));
  for (const f of fugas) delete f.noAbrir;
  fugas.sort((a, b) => SEVERIDAD[b.severidad] - SEVERIDAD[a.severidad] || (b.estimado?.tokens ?? 0) - (a.estimado?.tokens ?? 0) || a.ruta.localeCompare(b.ruta));

  const masPesados = medidas
    .filter((m) => m.tipo !== 'binario' && enLista.has(m.ruta))
    .map((m) => ({ ruta: m.ruta, estimado: estimar(m.caracteres, m.tipo) }))
    .sort((a, b) => b.estimado.tokens - a.estimado.tokens)
    .slice(0, 5);

  const resultado = {
    ok: true,
    version: 1,
    fecha: fechaLocal(),
    proyecto: path.basename(raiz),
    fuente: conGit ? 'git' : 'recorrido',
    rapido,
    archivos: total,
    escala,
    tipo_proyecto: tipoProyecto,
    lenguajes,
    lenguaje_dominante: dominante(lenguajes),
    paquetes,
    peso_texto: { tokens: pesoTexto, minimo: pesoMinimo },
    mas_pesados: masPesados,
    secretos_saltados: secretos,
    fugas,
    no_abrir: noAbrir,
    resumen: {
      alta: fugas.filter((f) => f.severidad === 'alta').length,
      media: fugas.filter((f) => f.severidad === 'media').length,
      baja: fugas.filter((f) => f.severidad === 'baja').length,
    },
    avisos,
  };

  if (anterior) {
    const llave = (f) => `${f.tipo}|${f.ruta}`;
    const antes = new Set((anterior.fugas ?? []).map(llave));
    const ahora = new Set(fugas.map(llave));
    resultado.comparado_con = anterior.fecha ?? null;
    resultado.nuevas = fugas.filter((f) => !antes.has(llave(f)));
    resultado.resueltas = [...antes].filter((k) => !ahora.has(k)).length;
  }
  // Nada con forma de llave ni invisibles sale de aquí, ni en rutas.
  return JSON.parse(limpiarTexto(JSON.stringify(resultado)));
}

const kb = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** El reporte en markdown (el mismo contenido del JSON, para leer). */
export function enMarkdown(r) {
  const l = [`# Radiografía de ${r.proyecto}`, '', `Fecha: ${r.fecha} · ${r.archivos.toLocaleString('en-US')} archivos (${r.fuente}) · escala: ${r.escala} · tipo: ${r.tipo_proyecto}${r.lenguaje_dominante ? ` · lenguaje: ${r.lenguaje_dominante}` : ''}`];
  if (r.paquetes.length) l.push(`Paquetes: ${r.paquetes.map((p) => `\`${p.ruta}\``).join(', ')}`);
  l.push(`Todo el texto del proyecto pesaría ${rangoEnTexto(r.peso_texto)} si Claude lo leyera entero.`);
  if (r.rapido) l.push('Modo rápido: solo tamaños; las líneas, páginas e invisibles no se revisaron.');
  l.push('', `## Fugas (${r.resumen.alta} altas · ${r.resumen.media} medias · ${r.resumen.baja} bajas)`, '');
  const lista = r.nuevas ?? r.fugas;
  if (r.nuevas) l.push(`Comparado con la radiografía del ${r.comparado_con ?? '[FALTA: fecha]'}: ${r.nuevas.length} nuevas · ${r.resueltas} resueltas.`, '');
  if (!lista.length) l.push('Sin fugas que reportar.');
  else {
    l.push('| Severidad | Tipo | Ruta | Peso | Motivo | Arreglo |', '|---|---|---|---|---|---|');
    for (const f of lista) {
      const peso = f.estimado?.tokens != null ? rangoEnTexto(f.estimado) : f.paginas ? `${f.paginas} páginas` : f.bytes != null ? kb(f.bytes) : '-';
      l.push(`| ${f.severidad} | ${f.tipo} | \`${f.ruta}\` | ${peso} | ${f.motivo} | ${f.arreglo} |`);
    }
  }
  l.push('', '## Lista NO ABRIR propuesta', '');
  if (!r.no_abrir.length) l.push('Vacía.');
  for (const n of r.no_abrir) l.push(`- \`${n.ruta}\` · ${n.modo === 'por-rango' ? 'leer por rango' : 'no abrir'} (${n.motivo})`);
  if (r.mas_pesados.length) {
    l.push('', '## Los 5 textos más pesados', '');
    for (const m of r.mas_pesados) l.push(`- \`${m.ruta}\`: ${rangoEnTexto(m.estimado)}`);
  }
  if (r.avisos.length) l.push('', '## Avisos', '', ...r.avisos.map((a) => `- ${a}`));
  l.push('', 'Cifras estimadas en local. Lo que de verdad gastas lo ves en /usage y /context.');
  return l.join('\n') + '\n';
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'anterior'], ['json', 'escribir', 'rapido', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  let anterior = null;
  if (o.anterior) {
    if (!fs.existsSync(o.anterior)) salirUso(`no existe ${o.anterior}`);
    anterior = leerJson(o.anterior);
    if (!anterior) {
      process.stdout.write(o.json ? JSON.stringify({ ok: false, motivo: 'la radiografía anterior no es un objeto JSON' }) + '\n' : 'No pasa: la radiografía anterior no es un objeto JSON.\n');
      process.exit(1);
    }
  }
  const r = radiografiar(raiz, { rapido: Boolean(o.rapido), anterior });
  if (o.escribir) {
    const dir = path.join(raiz, CARPETA);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'radiografia.json'), JSON.stringify(r, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'radiografia.md'), enMarkdown(r));
  }
  process.stdout.write(o.json ? JSON.stringify(r, null, 2) + '\n' : enMarkdown(r));
  process.exit(r.resumen.alta > 0 ? 1 : 0);
}
