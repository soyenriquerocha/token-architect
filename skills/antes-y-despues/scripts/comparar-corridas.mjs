#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// comparar-corridas.mjs: compara las corridas «sin» y «con» de la prueba antes/después. Lee el resultado de cada
// «claude -p --output-format json» y, si lo encuentra, el transcript JSONL local de esa sesión; de ahí toma solo
// campos de uso (tokens de entrada, de caché y de salida), el costo que reporta Claude Code y los nombres de
// herramienta. Nunca imprime ni guarda el contenido de la conversación. Reporta mediana y peor caso, y dice cuándo
// la diferencia no es clara. Solo librería estándar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, fechaLocal, leerArgs, salirUso } from './_base.mjs';

// Mínimo 3 corridas por variante: con menos, una corrida rara mueve la mediana y la conclusión no se sostiene.
export const MINIMO_CORRIDAS = 3;
export const CAMPOS = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];
const EDICION = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const BUSQUEDA_HERRAMIENTA = new Set(['Grep', 'Glob', 'LSP']);
// Comandos de Bash que son búsquedas: los que Claude usa para explorar en macOS y Linux, más los buscadores propios.
const RE_BUSQUEDA_BASH = /(^|[;&|]\s*)(grep|rg|egrep|find|fd|ag|ack|ls|tree|git\s+(grep|ls-files))\b|\.token-architect\/buscar\//;

const AYUDA = `comparar-corridas.mjs: compara las corridas «sin» y «con» de la prueba antes/después

Uso:
  node comparar-corridas.mjs --sin a,b,c --con d,e,f [--raiz <carpeta>] [--transcripts <carpeta>] [--escribir] [--json]

Cada archivo puede ser el resultado de «claude -p --output-format json» (.json) o un transcript (.jsonl). Con un
.json, busca el transcript de su session_id en --transcripts (por defecto ~/.claude/projects). Suma el uso por
respuesta (sin contar dos veces una misma respuesta), cuenta herramientas y búsquedas antes de la primera edición,
y reporta mediana y peor caso por variante. Con --escribir guarda el reporte en ${CARPETA}/mediciones/<fecha>.md.

Salida: 0 = comparación válida · 1 = alguna variante tiene menos de ${MINIMO_CORRIDAS} corridas, las tareas no coinciden o
un archivo no se pudo leer como corrida · 2 = error de uso.`;

/** Mediana (promedio de las dos del centro si son pares), redondeada a 4 decimales. */
export function mediana(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  const r = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  return Math.round(r * 10000) / 10000;
}
const peor = (xs) => { const v = xs.filter(Number.isFinite); return v.length ? Math.max(...v) : null; };
const mejor = (xs) => { const v = xs.filter(Number.isFinite); return v.length ? Math.min(...v) : null; };

/** Texto del primer mensaje de la persona (no los resultados de herramientas). */
function textoUsuario(msg) {
  const c = msg?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c) && !c.some((x) => x?.type === 'tool_result')) {
    return c.filter((x) => x?.type === 'text').map((x) => x.text).join('\n');
  }
  return null;
}

/** Analiza un transcript JSONL. Devuelve uso sumado, herramientas, búsquedas y la huella de la tarea. */
export function analizarTranscript(texto) {
  const usoPorRespuesta = new Map();
  const herramientas = {};
  const vistas = new Set();
  let busquedasAntes = 0;
  let editado = false;
  let tarea = null;
  let lineas = 0;
  for (const linea of texto.split('\n')) {
    if (!linea.trim()) continue;
    let e;
    try { e = JSON.parse(linea); } catch { continue; }
    lineas++;
    if (e?.type === 'user' && tarea === null && !e.isSidechain) {
      const t = textoUsuario(e.message);
      if (t && t.trim()) tarea = crypto.createHash('sha256').update(t.trim()).digest('hex').slice(0, 12);
    }
    if (e?.type !== 'assistant' || !e.message) continue;
    const id = e.message.id || `sin-id-${lineas}`;
    if (e.message.usage) usoPorRespuesta.set(id, e.message.usage);
    for (const b of Array.isArray(e.message.content) ? e.message.content : []) {
      if (b?.type !== 'tool_use') continue;
      const clave = b.id || `${id}-${b.name}-${vistas.size}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      herramientas[b.name] = (herramientas[b.name] || 0) + 1;
      if (EDICION.has(b.name)) editado = true;
      const esBusqueda = BUSQUEDA_HERRAMIENTA.has(b.name) || (b.name === 'Bash' && RE_BUSQUEDA_BASH.test(String(b.input?.command ?? '')));
      if (esBusqueda && !editado) busquedasAntes++;
    }
  }
  const uso = Object.fromEntries(CAMPOS.map((c) => [c, 0]));
  for (const u of usoPorRespuesta.values()) for (const c of CAMPOS) uso[c] += Number(u?.[c]) || 0;
  return { lineas, respuestas: usoPorRespuesta.size, uso, herramientas, busquedasAntes, editado, tarea };
}

/** Busca <session_id>.jsonl dentro de las subcarpetas de «base». */
export function buscarTranscript(base, sesion) {
  if (!/^[\w-]+$/.test(String(sesion))) return null;
  let carpetas = [];
  try { carpetas = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return null; }
  for (const d of carpetas) {
    const r = path.join(base, d.name, `${sesion}.jsonl`);
    if (fs.existsSync(r)) return r;
  }
  return null;
}

/** Lee una corrida (.json de claude -p o .jsonl). Devuelve la ficha o { error }. */
export function leerCorrida(ruta, base) {
  let texto;
  try { texto = fs.readFileSync(ruta, 'utf8'); } catch { return { ruta, error: 'no se pudo leer' }; }
  let resultado = null;
  try {
    const v = JSON.parse(texto);
    if (v && typeof v === 'object' && !Array.isArray(v)) resultado = v;
  } catch { /* no es un solo JSON: puede ser JSONL */ }
  if (resultado && (resultado.type === 'result' || (!resultado.message && (resultado.usage || resultado.session_id)))) {
    const transcript = resultado.session_id ? buscarTranscript(base, resultado.session_id) : null;
    const a = transcript ? analizarTranscript(fs.readFileSync(transcript, 'utf8')) : null;
    const usoRes = resultado.usage && typeof resultado.usage === 'object' ? resultado.usage : null;
    if (!a && !usoRes) return { ruta, error: 'no trae «usage» ni encontré su transcript' };
    const uso = a && a.respuestas ? a.uso : Object.fromEntries(CAMPOS.map((c) => [c, Number(usoRes?.[c]) || 0]));
    return {
      ruta, transcript: Boolean(transcript), uso, costo: Number.isFinite(resultado.total_cost_usd) ? resultado.total_cost_usd : null,
      herramientas: a?.herramientas ?? null, busquedasAntes: a ? a.busquedasAntes : null, tarea: a?.tarea ?? null,
      error: resultado.is_error ? 'la corrida terminó con error' : null,
    };
  }
  const a = analizarTranscript(texto);
  if (!a.respuestas) return { ruta, error: 'no parece un transcript de Claude Code (sin respuestas con uso)' };
  return { ruta, transcript: true, uso: a.uso, costo: null, herramientas: a.herramientas, busquedasAntes: a.busquedasAntes, tarea: a.tarea, error: null };
}

const entrada = (u) => u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;

/** Resume una variante: mediana y peor caso de cada medida. */
export function resumirVariante(corridas) {
  const ok = corridas.filter((c) => !c.error);
  const medir = (f) => { const xs = ok.map(f).filter((x) => x !== null && x !== undefined); return { mediana: mediana(xs), peor: peor(xs), mejor: mejor(xs), n: xs.length }; };
  const llamadas = (c) => (c.herramientas ? Object.values(c.herramientas).reduce((a, b) => a + b, 0) : null);
  const porHerramienta = {};
  for (const c of ok) for (const [k, v] of Object.entries(c.herramientas || {})) (porHerramienta[k] ||= []).push(v);
  return {
    corridas: ok.length,
    entrada: medir((c) => entrada(c.uso)),
    entradaNueva: medir((c) => c.uso.input_tokens),
    cacheEscrita: medir((c) => c.uso.cache_creation_input_tokens),
    cacheLeida: medir((c) => c.uso.cache_read_input_tokens),
    salida: medir((c) => c.uso.output_tokens),
    costo: medir((c) => c.costo),
    llamadas: medir(llamadas),
    busquedasAntes: medir((c) => c.busquedasAntes),
    herramientas: Object.fromEntries(Object.entries(porHerramienta).map(([k, v]) => [k, mediana(v)])),
  };
}

/** Compara dos variantes resumidas. La diferencia es «clara» solo si los rangos no se enciman. */
export function veredicto(sin, con) {
  const a = sin.entrada;
  const b = con.entrada;
  if (a.mediana === null || b.mediana === null) return { clara: false, texto: 'No hay datos de entrada para comparar.' };
  const cambio = a.mediana ? Math.round(((b.mediana - a.mediana) / a.mediana) * 1000) / 10 : null;
  let texto;
  let clara = false;
  if (b.peor < a.mejor) { clara = true; texto = `Con el sistema, hasta la peor corrida leyó menos que la mejor sin él: ${cambio} % en tokens de entrada (mediana).`; }
  else if (a.peor < b.mejor) { clara = true; texto = `Con el sistema se leyó más, incluso en su mejor corrida: ${cambio > 0 ? '+' : ''}${cambio} % en tokens de entrada (mediana). Revisa qué devuelven los buscadores y el mapa.`; }
  else texto = `La diferencia no es clara: los rangos de las dos variantes se enciman (mediana ${cambio > 0 ? '+' : ''}${cambio} %). Con estas corridas no se puede afirmar un ahorro.`;
  const notas = [];
  if (sin.llamadas.mediana !== null && con.llamadas.mediana !== null && con.llamadas.mediana < sin.llamadas.mediana && (con.costo.mediana ?? 0) > (sin.costo.mediana ?? Infinity)) {
    notas.push('Hubo menos llamadas pero más costo: menos llamadas no es menos gasto.');
  }
  return { clara, cambioEntrada: cambio, texto, notas };
}

const fmt = (x) => (x === null || x === undefined ? '[FALTA]' : Number.isInteger(x) ? x.toLocaleString('en-US') : String(x));

export function reporteMd({ fecha, variantes, veredicto: v, avisos, tarea }) {
  const filas = [
    ['Tokens de entrada (nuevos + caché)', 'entrada'], ['  de ellos, nuevos', 'entradaNueva'], ['  escritos en caché', 'cacheEscrita'],
    ['  leídos de caché', 'cacheLeida'], ['Tokens de salida', 'salida'], ['Costo que reporta Claude Code (USD)', 'costo'],
    ['Llamadas a herramientas', 'llamadas'], ['Búsquedas antes de la primera edición', 'busquedasAntes'],
  ];
  const ids = Object.keys(variantes);
  const l = [`# Medición antes/después · ${fecha}`, '', `Tarea: huella ${tarea ?? '[FALTA: sin transcript no se puede comprobar que fue la misma]'} (la de ${CARPETA}/mediciones/tarea.md).`, `Corridas: ${ids.map((id) => `${id} ${variantes[id].corridas}`).join(' · ')}. Cifras: mediana / peor caso.`, ''];
  l.push(`| Medida | ${ids.join(' | ')} |`, `|---|${ids.map(() => '---').join('|')}|`);
  for (const [nombre, k] of filas) l.push(`| ${nombre} | ${ids.map((id) => `${fmt(variantes[id][k].mediana)} / ${fmt(variantes[id][k].peor)}`).join(' | ')} |`);
  l.push('', `**Lectura:** ${v.texto}`, ...v.notas.map((n) => `- ${n}`));
  if (avisos.length) l.push('', 'Avisos:', ...avisos.map((a) => `- ${a}`));
  l.push('', 'Es una medición en este proyecto, con esta tarea y estas corridas. No es una promesa para otros proyectos.');
  return `${l.join('\n')}\n`;
}

function main() {
  const o = leerArgs(process.argv.slice(2), ['sin', 'con', 'raiz', 'transcripts'], ['escribir', 'json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  if (!o.sin || !o.con) salirUso('faltan --sin y --con (listas de archivos separadas por coma)');
  const lista = (s) => s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => path.resolve(x));
  const grupos = { sin: lista(o.sin), con: lista(o.con) };
  for (const r of [...grupos.sin, ...grupos.con]) if (!fs.existsSync(r)) salirUso(`no existe ${r}`);
  const base = o.transcripts ? path.resolve(o.transcripts) : path.join(os.homedir(), '.claude', 'projects');
  const fallas = [];
  const avisos = [];
  const leidas = {};
  for (const [id, archivos] of Object.entries(grupos)) {
    leidas[id] = archivos.map((r) => leerCorrida(r, base));
    for (const c of leidas[id]) {
      if (c.error) fallas.push(`${path.basename(c.ruta)}: ${c.error}`);
      else if (!c.transcript) avisos.push(`${path.basename(c.ruta)}: sin transcript; no cuento herramientas ni compruebo la tarea`);
    }
    const buenas = leidas[id].filter((c) => !c.error).length;
    if (buenas < MINIMO_CORRIDAS) fallas.push(`la variante «${id}» tiene ${buenas} corrida(s) válida(s); hacen falta al menos ${MINIMO_CORRIDAS}`);
  }
  const huellas = new Set([...leidas.sin, ...leidas.con].map((c) => c.tarea).filter(Boolean));
  if (huellas.size > 1) fallas.push('las corridas no son de la misma tarea (la huella del primer mensaje no coincide)');
  const variantes = { sin: resumirVariante(leidas.sin), con: resumirVariante(leidas.con) };
  // Si la comparación no es válida (pocas corridas, otra tarea, un archivo roto), no hay lectura: un porcentaje con una
  // sola corrida por lado se leería como un ahorro medido y no lo es.
  const v = fallas.length
    ? { clara: false, cambioEntrada: null, texto: 'Sin lectura: la comparación no es válida (mira por qué arriba). Con estas corridas no se puede afirmar ningún ahorro.', notas: [] }
    : veredicto(variantes.sin, variantes.con);
  const fecha = fechaLocal();
  const reporte = reporteMd({ fecha, variantes, veredicto: v, avisos, tarea: huellas.size === 1 ? [...huellas][0] : null });
  let escrito = null;
  if (o.escribir && !fallas.length) {
    const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
    const carpeta = path.join(raiz, CARPETA, 'mediciones');
    fs.mkdirSync(carpeta, { recursive: true });
    let nombre = `${fecha}.md`;
    for (let n = 2; fs.existsSync(path.join(carpeta, nombre)); n++) nombre = `${fecha}-${n}.md`;
    escrito = path.join(carpeta, nombre);
    fs.writeFileSync(escrito, reporte);
  }
  if (o.json) process.stdout.write(`${JSON.stringify({ ok: !fallas.length, fallas, avisos, variantes, veredicto: v, escrito })}\n`);
  else {
    if (fallas.length) process.stdout.write(`La comparación no es válida:\n${fallas.map((f) => `- ${f}`).join('\n')}\n\n`);
    process.stdout.write(reporte);
    if (escrito) process.stdout.write(`\nGuardado en ${escrito}.\n`);
    else if (o.escribir) process.stdout.write('\nNo guardé el reporte porque la comparación no es válida.\n');
  }
  return fallas.length ? 1 : 0;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  try { process.exit(main()); } catch (e) {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  }
}
