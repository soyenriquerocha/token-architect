#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// reindexar.mjs: pone al día el índice que arma «crear-buscadores» (.token-architect/indice/archivos.tsv y
// simbolos.tsv) solo para lo que cambió, sin llamar a ningún modelo. Lo corre el hook PostToolUse (Edit|Write, async)
// del plugin con el archivo que Claude tocó, el hook FileChanged con un manifiesto que cambió, el SessionStart cuando el
// índice quedó viejo (--todo) y el monitor opcional. Respeta no-abrir.txt, nunca indexa secretos ni su propia carpeta,
// y escribe solo dentro de .token-architect/. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, apagado, activo, encontrarRaiz, esSecreto, leerArgs, leerJson, limpiarTexto, listarArchivos, relativa, salirUso,
} from './_base.mjs';
// El idioma de extensiones y el extractor de símbolos son los mismos que usa «crear-buscadores» al armar el índice:
// así una fila reindexada es igual a una fila recién generada.
import { lenguajeDe } from '../skills/crear-buscadores/scripts/_lenguajes.mjs';
import { simbolosPropios } from '../skills/crear-buscadores/scripts/generar-buscadores.mjs';

// Tope de tiempo propio: un hook async no tiene timeout, así que el script se corta solo. 20 s alcanza para miles de
// archivos chicos; lo que falte queda en la cola y el siguiente SessionStart lo retoma.
export const TOPE_MS = 20000;
// Un candado con más de 60 s es de un proceso que murió (el trabajo normal termina en menos de 20 s).
export const CANDADO_VIEJO_MS = 60000;

const dirIndice = (raiz) => path.join(raiz, CARPETA, 'indice');
const rutaEstado = (raiz) => path.join(dirIndice(raiz), 'estado.json');
const rutaCola = (raiz) => path.join(dirIndice(raiz), 'pendientes.txt');
const rutaCandado = (raiz) => path.join(raiz, CARPETA, '.candado');

const leerLineas = (ruta) => {
  try { return fs.readFileSync(ruta, 'utf8').split('\n').filter((l) => l.trim()); } catch { return null; }
};

/** ¿Hay índice que mantener? Lo crea «crear-buscadores»; este script no lo arma desde cero. */
export const hayIndice = (raiz) => fs.existsSync(path.join(dirIndice(raiz), 'archivos.tsv'));

/** Lee no-abrir.txt y devuelve la prueba «¿esta ruta está bloqueada?» (carpeta «x/», comodín «*» o ruta exacta). */
export function leerNoAbrir(raiz) {
  const lista = (leerLineas(path.join(dirIndice(raiz), 'no-abrir.txt')) ?? []).map((l) => l.trim());
  const reglas = lista.map((r) => {
    if (r.endsWith('/')) return (rel) => rel.startsWith(r);
    if (r.includes('*')) {
      const re = new RegExp(`^${r.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`);
      return (rel) => re.test(rel);
    }
    return (rel) => rel === r;
  });
  return (rel) => reglas.some((f) => f(rel));
}

/** Lee el índice: archivos (Map ruta → [lenguaje, bytes, mtime]) y símbolos (filas [nombre, ruta, línea, clase]). */
export function leerIndice(raiz) {
  const archivos = new Map();
  for (const l of leerLineas(path.join(dirIndice(raiz), 'archivos.tsv')) ?? []) {
    const [ruta, lenguaje, bytes, mtime] = l.split('\t');
    if (ruta) archivos.set(ruta, [lenguaje || '-', Number(bytes) || 0, Number(mtime) || 0]);
  }
  const lineasSimbolos = leerLineas(path.join(dirIndice(raiz), 'simbolos.tsv'));
  const simbolos = lineasSimbolos ? lineasSimbolos.map((l) => l.split('\t')) : null;
  const meta = leerJson(path.join(dirIndice(raiz), 'meta.json')) ?? {};
  // Lenguajes con símbolos: los que diga meta.json o, si no lo dice, los que ya tienen filas en simbolos.tsv.
  const conSimbolos = new Set(Array.isArray(meta.simbolos_para) ? meta.simbolos_para
    : (simbolos ?? []).map((f) => lenguajeDe(f[1])).filter(Boolean));
  return { archivos, simbolos, meta, conSimbolos };
}

function escribirAtomico(ruta, texto) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const tmp = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, texto);
  fs.renameSync(tmp, ruta);
}

/** Toma el candado. Devuelve true si lo tomó; uno de más de CANDADO_VIEJO_MS se considera colgado y se reemplaza. */
export function tomarCandado(raiz, ahora = Date.now()) {
  const ruta = rutaCandado(raiz);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  try {
    fs.writeFileSync(ruta, JSON.stringify({ pid: process.pid, desde: ahora }), { flag: 'wx' });
    return true;
  } catch {
    let viejo = true;
    try { viejo = ahora - fs.statSync(ruta).mtimeMs > CANDADO_VIEJO_MS; } catch { /* desapareció */ }
    if (!viejo) return false;
    fs.writeFileSync(ruta, JSON.stringify({ pid: process.pid, desde: ahora }));
    return true;
  }
}
export function soltarCandado(raiz) {
  try { fs.unlinkSync(rutaCandado(raiz)); } catch { /* ya no estaba */ }
}

function encolar(raiz, rels) {
  if (!rels.length) return;
  fs.mkdirSync(dirIndice(raiz), { recursive: true });
  fs.appendFileSync(rutaCola(raiz), `${rels.join('\n')}\n`);
}
function sacarCola(raiz) {
  let texto = '';
  try { texto = fs.readFileSync(rutaCola(raiz), 'utf8'); fs.unlinkSync(rutaCola(raiz)); } catch { return []; }
  return [...new Set(texto.split('\n').map((s) => s.trim()).filter(Boolean))];
}

/** ¿Se indexa esta ruta relativa? Nunca .token-architect/ (evita el bucle) ni secretos. */
export function indexable(rel) {
  return Boolean(rel) && !rel.startsWith(`${CARPETA}/`) && rel !== CARPETA && !esSecreto(rel);
}

/**
 * Reindexa. Con «archivos»: solo esas rutas (más la cola). Con «todo»: compara todo el proyecto por mtime y quita lo
 * que ya no existe. Devuelve un resumen. Sin índice previo no hace nada (sinIndice: true).
 */
export function reindexar({ raiz, archivos = [], todo = false, tope = TOPE_MS, ahora = Date.now }) {
  if (!hayIndice(raiz)) return { ok: false, sinIndice: true, procesados: 0, quitados: 0 };
  const inicio = ahora();
  if (!tomarCandado(raiz, inicio)) {
    encolar(raiz, archivos.filter(indexable));
    return { ok: true, ocupado: true, procesados: 0, quitados: 0, incompleto: true, encolados: archivos.length };
  }
  try {
    const idx = leerIndice(raiz);
    const bloqueada = leerNoAbrir(raiz);
    let lista = [...new Set([...sacarCola(raiz), ...archivos])].filter(indexable);
    let quitados = 0;
    const quitar = (rel) => {
      if (idx.archivos.delete(rel)) quitados++;
      if (idx.simbolos) idx.simbolos = idx.simbolos.filter((f) => f[1] !== rel);
    };
    if (todo) {
      const actuales = listarArchivos(raiz).filter((r) => !bloqueada(r));
      const presentes = new Set(actuales);
      for (const rel of [...idx.archivos.keys()]) if (!presentes.has(rel)) quitar(rel);
      const cambiados = actuales.filter((rel) => {
        const previo = idx.archivos.get(rel);
        if (!previo) return true;
        try { return Math.round(fs.statSync(path.join(raiz, rel)).mtimeMs) !== previo[2]; } catch { return true; }
      });
      lista = [...new Set([...lista, ...cambiados])];
    }
    let procesados = 0;
    const faltan = [];
    for (const rel of lista) {
      if (ahora() - inicio > tope) { faltan.push(rel); continue; }
      procesados++;
      let st;
      try { st = fs.statSync(path.join(raiz, rel)); } catch { st = null; }
      if (!st || !st.isFile() || bloqueada(rel)) { quitar(rel); continue; }
      const lenguaje = lenguajeDe(rel);
      idx.archivos.set(rel, [lenguaje ?? '-', st.size, Math.round(st.mtimeMs)]);
      if (idx.simbolos) {
        idx.simbolos = idx.simbolos.filter((f) => f[1] !== rel);
        if (lenguaje && idx.conSimbolos.has(lenguaje)) idx.simbolos.push(...simbolosPropios(raiz, [rel]).map((f) => f.map(String)));
      }
    }
    const filas = [...idx.archivos.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([r, v]) => [r, ...v].join('\t'));
    escribirAtomico(path.join(dirIndice(raiz), 'archivos.tsv'), `${limpiarTexto(filas.join('\n'))}\n`);
    if (idx.simbolos) {
      escribirAtomico(path.join(dirIndice(raiz), 'simbolos.tsv'), idx.simbolos.length ? `${limpiarTexto(idx.simbolos.map((f) => f.join('\t')).join('\n'))}\n` : '');
    }
    const meta = { ...idx.meta, archivos: idx.archivos.size, ...(idx.simbolos ? { simbolos: idx.simbolos.length } : {}) };
    escribirAtomico(path.join(dirIndice(raiz), 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
    encolar(raiz, faltan);
    const estado = {
      ultimo: new Date(ahora()).toISOString(), modo: todo ? 'todo' : 'archivos', procesados, quitados,
      total: idx.archivos.size, incompleto: faltan.length > 0, faltan: faltan.length, ms: ahora() - inicio,
    };
    escribirAtomico(rutaEstado(raiz), `${JSON.stringify(estado, null, 2)}\n`);
    return { ok: true, ocupado: false, ...estado };
  } finally {
    soltarCandado(raiz);
  }
}

/** Del JSON que manda un hook (PostToolUse o FileChanged) saca la ruta tocada y la carpeta de trabajo. */
export function rutaDelHook(entrada) {
  if (!entrada || typeof entrada !== 'object') return { cwd: null, ruta: null };
  const ti = entrada.tool_input && typeof entrada.tool_input === 'object' ? entrada.tool_input : {};
  const ruta = ti.file_path || ti.notebook_path || entrada.file_path || null;
  return { cwd: typeof entrada.cwd === 'string' ? entrada.cwd : null, ruta: typeof ruta === 'string' ? ruta : null };
}

const AYUDA = `reindexar.mjs: pone al día el índice de Token Architect, sin modelo y solo dentro de .token-architect/

Uso:
  node reindexar.mjs --hook                 (lee el JSON del hook por stdin; no imprime nada y siempre sale 0)
  node reindexar.mjs --archivo <ruta> [--raiz <carpeta>] [--json]
  node reindexar.mjs --todo [--raiz <carpeta>] [--json]

Mantiene ${CARPETA}/indice/archivos.tsv y simbolos.tsv (los arma la skill «crear-buscadores»; sin ellos no hace
nada) y deja ${CARPETA}/indice/estado.json. Solo actúa si existe ${CARPETA}/config.json y si TOKEN_ARCHITECT_APAGADO
no vale 1. Respeta no-abrir.txt; nunca indexa ${CARPETA}/ ni secretos (.env, llaves, credenciales). Tope propio de
${TOPE_MS / 1000} s: lo que falte queda en la cola (${CARPETA}/indice/pendientes.txt) y lo retoma la siguiente corrida.

Salida: 0 = listo · 1 = Token Architect no está activo o todavía no hay índice · 2 = error de uso.`;

async function leerStdin() {
  if (process.stdin.isTTY) return '';
  let datos = '';
  for await (const trozo of process.stdin) datos += trozo;
  return datos;
}

async function main() {
  const o = leerArgs(process.argv.slice(2), ['archivo', 'raiz'], ['hook', 'todo', 'json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  const modos = [o.hook, o.todo, o.archivo !== undefined].filter(Boolean).length;
  if (modos !== 1) salirUso('elige uno: --hook, --archivo <ruta> o --todo');

  if (o.hook) {
    // En modo hook nada debe estorbar a la sesión: cualquier problema se calla y se sale con 0.
    try {
      if (apagado()) return 0;
      let entrada = null;
      try { entrada = JSON.parse(await leerStdin()); } catch { return 0; }
      const { cwd, ruta } = rutaDelHook(entrada);
      if (!cwd || !ruta) return 0;
      const raiz = encontrarRaiz(cwd);
      if (!activo(raiz)) return 0;
      const rel = relativa(raiz, path.resolve(cwd, ruta));
      if (!rel || !indexable(rel)) return 0;
      reindexar({ raiz, archivos: [rel] });
    } catch { /* silencio a propósito */ }
    return 0;
  }

  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  const decir = (obj, texto) => process.stdout.write(o.json ? `${JSON.stringify(obj)}\n` : `${texto}\n`);
  if (apagado()) { decir({ ok: true, apagado: true }, 'Token Architect está apagado en esta corrida (TOKEN_ARCHITECT_APAGADO=1).'); return 0; }
  if (!activo(raiz)) {
    const msg = `Token Architect no está activo en ${raiz} (falta ${CARPETA}/config.json). Corre la skill «empezar».`;
    decir({ ok: false, error: msg }, msg);
    return 1;
  }
  let archivos = [];
  if (o.archivo !== undefined) {
    const rel = relativa(raiz, path.resolve(process.cwd(), o.archivo));
    if (!rel) salirUso(`la ruta queda fuera del proyecto: ${o.archivo}`);
    if (!indexable(rel)) {
      const msg = `No se indexa ${rel}: es parte de ${CARPETA}/ o es un archivo de secretos.`;
      decir({ ok: true, procesados: 0, aviso: msg }, msg);
      return 0;
    }
    archivos = [rel];
  }
  const r = reindexar({ raiz, archivos, todo: Boolean(o.todo) });
  if (r.sinIndice) {
    decir(r, `Todavía no hay índice en ${CARPETA}/indice/: lo arma la skill «crear-buscadores».`);
    return 1;
  }
  if (r.ocupado) decir(r, 'Otro reindexado está en curso; dejé tus archivos en la cola.');
  else {
    decir(r, `Índice al día: ${r.procesados} archivo(s) revisado(s), ${r.quitados} quitado(s), ${r.total} en total.${r.incompleto ? ` Se acabó el tiempo; quedan ${r.faltan} en la cola.` : ''}`);
  }
  return 0;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  main().then((c) => process.exit(c), (e) => {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  });
}
