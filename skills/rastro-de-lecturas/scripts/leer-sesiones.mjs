#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// leer-sesiones.mjs: lee los transcripts locales de las últimas sesiones de Claude Code en este proyecto y dice qué
// abrió Claude: archivos leídos y releídos, búsquedas amplias antes de usar el mapa o los buscadores, lecturas de
// archivos en NO ABRIR, salidas de herramienta más pesadas y si lo que editó había salido en un buscador. Solo cuenta
// herramientas, rutas y tamaños: nunca imprime ni guarda el contenido de la conversación. Nada sale de la máquina.
// Solo librería estándar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, esSecreto, fechaLocal, leerArgs, leerJson, relativa, salirUso } from './_base.mjs';

// Últimas 10 sesiones por defecto: dos semanas de trabajo normal, suficiente para ver un patrón sin leer meses.
export const ULTIMAS = 10;
// Relectura = el mismo archivo 3 o más veces en una sesión. Dos pueden ser antes y después de editar.
export const RELECTURA = 3;
// Una lectura cuyo resultado pasa de 20,000 caracteres (unos 8,000 tokens a 2.5 caracteres por token) pide leer por
// rango o pasar a NO ABRIR.
export const LECTURA_PESADA = 20000;
// Un comando cuya salida pasa de 2,000 caracteres (el tope de salida-corta) dos veces o más conviene filtrarlo.
export const SALIDA_RUIDOSA = 2000;
export const VECES_RUIDOSA = 2;
// Una carpeta con 5 lecturas o más que el mapa no menciona es candidata a zona nueva.
export const LECTURAS_ZONA = 5;
// Un buscador con 3 consultas o más sin resultado señala un tema que le falta al mapa.
export const VACIAS_TEMA = 3;
// Cuántos elementos se muestran en cada lista del reporte: los mismos 8 de las respuestas cortas del plugin.
const TOP = 8;

const BUSQUEDA_AMPLIA_BASH = /(^|[;&|]\s*)(grep\s+[^|;&]*-\w*[rR]|rg\b|find\s|fd\s|ag\s|ack\s|tree\b|git\s+grep\b)/;
const USO_SISTEMA_BASH = /\.token-architect\/buscar\//;
const EDICION = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

const AYUDA = `leer-sesiones.mjs: qué está leyendo Claude en las sesiones de este proyecto (sin mostrar contenido)

Uso:
  node leer-sesiones.mjs [--proyecto <carpeta>] [--ultimas ${ULTIMAS}] [--transcripts <carpeta>] [--escribir] [--json]

Busca los transcripts en --transcripts (por defecto ~/.claude/projects) por la ruta del proyecto. Cruza con
${CARPETA}/uso.jsonl, ${CARPETA}/radiografia.json y ${CARPETA}/MAP.md si existen. Relectura = ${RELECTURA}+ veces el mismo
archivo en una sesión. Con --escribir guarda el reporte en ${CARPETA}/reportes/rastro-<fecha>.md y .json.

Salida: 0 = reporte listo (aunque traiga propuestas) · 1 = no encontré sesiones de este proyecto · 2 = error de uso.`;

/** Nombre de carpeta que usa Claude Code para un proyecto: la ruta con todo lo que no es letra o número como «-». */
export const carpetaDeProyecto = (abs) => abs.replace(/[^A-Za-z0-9]/g, '-');

/** Encuentra los transcripts de este proyecto, más recientes primero. */
export function encontrarSesiones(base, raiz, ultimas) {
  const directa = path.join(base, carpetaDeProyecto(raiz));
  let carpetas = [];
  if (fs.existsSync(directa)) carpetas = [directa];
  else {
    // Respaldo: abre la primera línea con «cwd» de cada carpeta y se queda con las de este proyecto.
    let todas = [];
    try { todas = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(base, d.name)); } catch { return []; }
    for (const c of todas) {
      const una = fs.readdirSync(c).find((n) => n.endsWith('.jsonl'));
      if (!una) continue;
      const cabeza = fs.readFileSync(path.join(c, una), 'utf8').slice(0, 20000);
      const m = /"cwd"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(cabeza);
      if (m) {
        let cwd;
        try { cwd = JSON.parse(`"${m[1]}"`); } catch { continue; }
        if (relativa(raiz, cwd) !== null || path.resolve(cwd) === raiz) carpetas.push(c);
      }
    }
  }
  const archivos = [];
  for (const c of carpetas) {
    for (const n of fs.readdirSync(c).filter((x) => x.endsWith('.jsonl'))) {
      const r = path.join(c, n);
      archivos.push({ ruta: r, mtime: fs.statSync(r).mtimeMs });
    }
  }
  return archivos.sort((a, b) => b.mtime - a.mtime).slice(0, ultimas).map((a) => a.ruta);
}

/** Lee NO ABRIR de radiografia.json (varios nombres de campo) y de la sección «NO ABRIR» de MAP.md. */
export function leerNoAbrir(raiz) {
  const patrones = new Set();
  const rad = leerJson(path.join(raiz, CARPETA, 'radiografia.json'));
  for (const k of ['noAbrir', 'no_abrir', 'NO_ABRIR']) {
    for (const x of Array.isArray(rad?.[k]) ? rad[k] : []) {
      const p = typeof x === 'string' ? x : x?.ruta || x?.patron;
      if (p) patrones.add(String(p));
    }
  }
  try {
    const mapa = fs.readFileSync(path.join(raiz, CARPETA, 'MAP.md'), 'utf8');
    const i = mapa.search(/^#+\s*.*NO ABRIR/m);
    if (i >= 0) {
      const resto = mapa.slice(i).split('\n').slice(1);
      for (const l of resto) {
        if (/^#+\s/.test(l)) break;
        for (const m of l.matchAll(/`([^`\s]+)`/g)) patrones.add(m[1]);
      }
    }
  } catch { /* sin mapa */ }
  return [...patrones];
}

/** ¿La ruta relativa cae en algún patrón NO ABRIR? Acepta ruta exacta, carpeta («x/») y comodines * y **. */
export function enNoAbrir(rel, patrones) {
  return patrones.some((p) => {
    const q = p.replace(/^\.\//, '').replace(/\/\*\*\/\*$|\/\*\*$/, '/');
    if (q.endsWith('/')) return rel.startsWith(q) || rel.includes(`/${q}`);
    if (!/[*?]/.test(q)) return rel === q;
    // Marcas temporales para que «**» no se confunda con «*» al traducir el comodín a expresión regular.
    const cuerpo = q.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0002')
      .replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0001/g, '(?:.*/)?').replace(/\u0002/g, '.*');
    const re = new RegExp(`^${cuerpo}$`);
    return re.test(rel) || re.test(path.posix.basename(rel));
  });
}

/** Las dos primeras palabras de un comando, solo si son nombres simples (nunca argumentos con datos). */
export function nombreComando(cmd) {
  const palabras = String(cmd).trim().split(/\s+/).slice(0, 2);
  const limpias = [];
  for (const w of palabras) {
    if (!/^[\w.:/@-]+$/.test(w) || w.includes('=') || w.length > 40) break;
    limpias.push(w.startsWith('/') ? path.basename(w) : w);
  }
  return limpias.join(' ') || '(comando)';
}

const largoResultado = (c) => {
  if (typeof c === 'string') return c.length;
  if (Array.isArray(c)) return c.reduce((n, x) => n + (typeof x?.text === 'string' ? x.text.length : 0), 0);
  return 0;
};
const textoResultado = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof x?.text === 'string' ? x.text : '')).join('\n') : '');

/** Analiza una sesión. Devuelve conteos; nunca guarda contenido. */
export function analizarSesion(texto, raiz, noAbrir) {
  const usos = new Map(); // id de tool_use → { nombre, rel, comando, sistema }
  const lecturas = {};
  const pesadas = [];
  const ruidosas = {};
  const enBuscador = new Set();
  const editados = new Set();
  let fuera = 0;
  let amplias = 0;
  let usoSistema = false;
  let noAbrirLeidos = new Set();
  for (const linea of texto.split('\n')) {
    if (!linea.trim()) continue;
    let e;
    try { e = JSON.parse(linea); } catch { continue; }
    const contenido = Array.isArray(e?.message?.content) ? e.message.content : [];
    if (e?.type === 'assistant') {
      for (const b of contenido) {
        if (b?.type !== 'tool_use') continue;
        const i = b.input || {};
        const u = { nombre: b.name, rel: null, comando: null, sistema: false };
        if (b.name === 'Read' || EDICION.has(b.name)) {
          const abs = i.file_path || i.notebook_path;
          const rel = typeof abs === 'string' ? relativa(raiz, abs) : null;
          if (!rel) { if (abs) fuera++; } else u.rel = rel;
          if (b.name === 'Read' && rel) {
            lecturas[rel] = (lecturas[rel] || 0) + 1;
            if (rel === `${CARPETA}/MAP.md` || rel.startsWith(`${CARPETA}/paquetes/`)) { u.sistema = true; usoSistema = true; }
            if (enNoAbrir(rel, noAbrir)) noAbrirLeidos.add(rel);
          }
          if (EDICION.has(b.name) && rel && !rel.startsWith(`${CARPETA}/`)) editados.add(rel);
        } else if (b.name === 'Bash') {
          const cmd = String(i.command ?? '');
          u.comando = nombreComando(cmd);
          if (USO_SISTEMA_BASH.test(cmd)) { u.sistema = true; usoSistema = true; }
          else if (!usoSistema && BUSQUEDA_AMPLIA_BASH.test(cmd)) amplias++;
        } else if (b.name === 'Grep' || b.name === 'Glob') {
          if (!usoSistema) amplias++;
        } else if ((b.name === 'Task' || b.name === 'Agent') && /explorador/.test(String(i.subagent_type ?? ''))) {
          u.sistema = true; usoSistema = true;
        }
        if (b.id) usos.set(b.id, u);
      }
    } else if (e?.type === 'user') {
      for (const b of contenido) {
        if (b?.type !== 'tool_result' || !usos.has(b.tool_use_id)) continue;
        const u = usos.get(b.tool_use_id);
        const largo = largoResultado(b.content);
        if (u.nombre === 'Read' && u.rel && largo > LECTURA_PESADA) pesadas.push({ ruta: u.rel, caracteres: largo });
        if (u.nombre === 'Bash' && !u.sistema && largo > SALIDA_RUIDOSA) ruidosas[u.comando] = (ruidosas[u.comando] || 0) + 1;
        if (u.nombre === 'Bash' && u.sistema) {
          const t = textoResultado(b.content);
          for (const m of t.matchAll(/([\w.@/-]+\.[\w]+)(?::\d+)?/g)) enBuscador.add(m[1].replace(/^\.\//, ''));
        }
      }
    }
  }
  const relecturas = Object.entries(lecturas).filter(([, n]) => n >= RELECTURA).map(([ruta, veces]) => ({ ruta, veces }));
  const acertados = [...editados].filter((r) => enBuscador.has(r));
  return {
    lecturas, relecturas, fuera, amplias, usoSistema, noAbrir: [...noAbrirLeidos].filter((r) => !esSecreto(r)),
    secretosLeidos: [...noAbrirLeidos].filter(esSecreto).length, pesadas, ruidosas, editados: [...editados], acertados,
  };
}

/** Cuenta consultas a buscadores y las que no trajeron nada, desde uso.jsonl. */
export function leerUso(raiz) {
  const r = { consultas: 0, vacias: {}, porBuscador: {} };
  let texto = '';
  try { texto = fs.readFileSync(path.join(raiz, CARPETA, 'uso.jsonl'), 'utf8'); } catch { return r; }
  for (const l of texto.split('\n')) {
    let e;
    try { e = JSON.parse(l); } catch { continue; }
    const b = String(e?.buscador ?? 'desconocido');
    r.consultas++;
    r.porBuscador[b] = (r.porBuscador[b] || 0) + 1;
    if (Number(e?.resultados) === 0) r.vacias[b] = (r.vacias[b] || 0) + 1;
  }
  return r;
}

/** Junta las sesiones y arma las propuestas. Cada propuesta dice qué skill la aplica. */
export function resumir(sesiones, uso, mapaTexto) {
  const lecturas = {};
  const ruidosas = {};
  const pesadas = new Map();
  const noAbrir = new Set();
  let amplias = 0;
  let conAmpliasAntes = 0;
  let sinSistema = 0;
  let editados = 0;
  let acertados = 0;
  let fuera = 0;
  let secretos = 0;
  for (const s of sesiones) {
    for (const [r, n] of Object.entries(s.lecturas)) lecturas[r] = (lecturas[r] || 0) + n;
    for (const [c, n] of Object.entries(s.ruidosas)) ruidosas[c] = (ruidosas[c] || 0) + n;
    for (const p of s.pesadas) pesadas.set(p.ruta, Math.max(pesadas.get(p.ruta) || 0, p.caracteres));
    for (const r of s.noAbrir) noAbrir.add(r);
    amplias += s.amplias;
    if (s.amplias > 0) conAmpliasAntes++;
    if (!s.usoSistema) sinSistema++;
    editados += s.editados.length;
    acertados += s.acertados.length;
    fuera += s.fuera;
    secretos += s.secretosLeidos;
  }
  const relecturas = sesiones.flatMap((s) => s.relecturas);
  const porCarpeta = {};
  for (const [r, n] of Object.entries(lecturas)) {
    if (r.startsWith(`${CARPETA}/`)) continue;
    const c = r.split('/').slice(0, -1).slice(0, 2).join('/');
    if (c) porCarpeta[c] = (porCarpeta[c] || 0) + n;
  }
  const propuestas = [];
  for (const [c, n] of Object.entries(porCarpeta).sort((a, b) => b[1] - a[1])) {
    if (n >= LECTURAS_ZONA && !mapaTexto.includes(c)) propuestas.push({ tipo: 'zona-nueva', skill: 'mapa-del-proyecto', detalle: `${c}/ (${n} lecturas y el mapa no la menciona)` });
  }
  for (const [r, n] of [...pesadas.entries()].sort((a, b) => b[1] - a[1])) {
    if (!noAbrir.has(r)) propuestas.push({ tipo: 'no-abrir', skill: 'radiografia', detalle: `${r} (una lectura de ${n.toLocaleString('en-US')} caracteres: leer por rango o a NO ABRIR)` });
  }
  for (const [c, n] of Object.entries(ruidosas).sort((a, b) => b[1] - a[1])) {
    if (n >= VECES_RUIDOSA) propuestas.push({ tipo: 'filtrar-comando', skill: 'salida-corta', detalle: `«${c}» (${n} salidas de más de ${SALIDA_RUIDOSA.toLocaleString('en-US')} caracteres)` });
  }
  if (sesiones.length && conAmpliasAntes * 2 >= sesiones.length) {
    propuestas.push({ tipo: 'regla-mas-clara', skill: 'regla-del-mapa', detalle: `en ${conAmpliasAntes} de ${sesiones.length} sesiones Claude buscó a mano antes de usar el mapa o los buscadores` });
  }
  for (const [b, n] of Object.entries(uso.vacias)) {
    if (n >= VACIAS_TEMA) propuestas.push({ tipo: 'tema-faltante', skill: 'evolucionar', detalle: `el buscador «${b}» tuvo ${n} consultas sin resultado: hay un tema que el mapa no cubre` });
  }
  return {
    sesiones: sesiones.length,
    masLeidos: Object.entries(lecturas).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([ruta, veces]) => ({ ruta, veces })),
    relecturas: relecturas.sort((a, b) => b.veces - a.veces).slice(0, TOP),
    busquedasAmplias: amplias, sesionesConAmpliasAntes: conAmpliasAntes, sesionesSinSistema: sinSistema,
    noAbrirLeidos: [...noAbrir].slice(0, TOP), secretosLeidos: secretos,
    pesadas: [...pesadas.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([ruta, caracteres]) => ({ ruta, caracteres })),
    ruidosas: Object.entries(ruidosas).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([comando, veces]) => ({ comando, veces })),
    ediciones: { total: editados, enBuscador: acertados }, lecturasFuera: fuera, uso,
    propuestas: propuestas.slice(0, TOP * 2),
  };
}

export function reporteMd(r, fecha = fechaLocal()) {
  const l = [`# Rastro de lecturas · ${fecha}`, '', `Sesiones revisadas: ${r.sesiones}. Solo herramientas, rutas y tamaños; nada del contenido.`, ''];
  const lista = (titulo, xs, f) => { l.push(`## ${titulo}`); l.push(...(xs.length ? xs.map(f) : ['- Nada.'])); l.push(''); };
  lista('Lo más leído', r.masLeidos, (x) => `- \`${x.ruta}\` · ${x.veces} veces`);
  lista(`Relecturas (${RELECTURA}+ veces en una sesión)`, r.relecturas, (x) => `- \`${x.ruta}\` · ${x.veces} veces`);
  l.push('## Búsquedas', `- Búsquedas amplias antes de usar el mapa o los buscadores: ${r.busquedasAmplias} (en ${r.sesionesConAmpliasAntes} sesiones).`, `- Sesiones que nunca usaron el mapa, los buscadores ni el explorador: ${r.sesionesSinSistema}.`, `- Consultas registradas en uso.jsonl: ${r.uso.consultas}.`, `- Archivos editados: ${r.ediciones.total}; de ellos, ${r.ediciones.enBuscador} habían salido en un buscador.`, '');
  lista('Lecturas de archivos en NO ABRIR', r.noAbrirLeidos, (x) => `- \`${x}\``);
  if (r.secretosLeidos) l.push(`Aviso: hubo ${r.secretosLeidos} intento(s) de leer archivos de secretos.`, '');
  lista('Lecturas más pesadas', r.pesadas, (x) => `- \`${x.ruta}\` · ${x.caracteres.toLocaleString('en-US')} caracteres`);
  lista('Comandos con salida ruidosa', r.ruidosas, (x) => `- «${x.comando}» · ${x.veces} veces`);
  lista('Propuestas (las aplica la skill dueña, con tu «sí»)', r.propuestas, (x) => `- ${x.tipo} → ${x.skill}: ${x.detalle}`);
  return `${l.join('\n')}\n`;
}

function main() {
  const o = leerArgs(process.argv.slice(2), ['proyecto', 'ultimas', 'transcripts'], ['escribir', 'json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  let ultimas = ULTIMAS;
  if (o.ultimas !== undefined) {
    ultimas = Number(o.ultimas);
    if (!Number.isInteger(ultimas) || ultimas < 1 || ultimas > 100) salirUso('--ultimas va de 1 a 100');
  }
  if (o.proyecto && !fs.existsSync(path.resolve(o.proyecto))) salirUso(`no existe la carpeta ${o.proyecto}`);
  const raiz = encontrarRaiz(o.proyecto ? path.resolve(o.proyecto) : process.cwd());
  const base = o.transcripts ? path.resolve(o.transcripts) : path.join(os.homedir(), '.claude', 'projects');
  const rutas = encontrarSesiones(base, raiz, ultimas);
  if (!rutas.length) {
    const msg = `No encontré sesiones de ${raiz} en ${base}. Trabaja una sesión en este proyecto y vuelve a correrlo.`;
    process.stdout.write(o.json ? `${JSON.stringify({ ok: false, error: msg })}\n` : `${msg}\n`);
    return 1;
  }
  const noAbrir = leerNoAbrir(raiz);
  const sesiones = rutas.map((r) => analizarSesion(fs.readFileSync(r, 'utf8'), raiz, noAbrir));
  let mapaTexto = '';
  try { mapaTexto = fs.readFileSync(path.join(raiz, CARPETA, 'MAP.md'), 'utf8'); } catch { /* sin mapa */ }
  const r = resumir(sesiones, leerUso(raiz), mapaTexto);
  const fecha = fechaLocal();
  let escrito = null;
  if (o.escribir) {
    const carpeta = path.join(raiz, CARPETA, 'reportes');
    fs.mkdirSync(carpeta, { recursive: true });
    fs.writeFileSync(path.join(carpeta, `rastro-${fecha}.json`), `${JSON.stringify({ fecha, ...r }, null, 2)}\n`);
    fs.writeFileSync(path.join(carpeta, `rastro-${fecha}.md`), reporteMd(r, fecha));
    escrito = `${CARPETA}/reportes/rastro-${fecha}.md`;
  }
  process.stdout.write(o.json ? `${JSON.stringify({ ok: true, ...r, escrito })}\n` : `${reporteMd(r, fecha)}${escrito ? `\nGuardado en ${escrito}.\n` : ''}`);
  return 0;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  try { process.exit(main()); } catch (e) {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  }
}
