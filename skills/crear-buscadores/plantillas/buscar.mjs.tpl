#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// Buscador «__MODO__» de Token Architect (generado el __FECHA__, índice versión __VERSION__).
// Lo corre Claude en vez de abrir medio proyecto: devuelve hasta 8 resultados con archivo:línea y una pista corta.
// Solo librería estándar de Node: no abre red, no instala nada y funciona aunque quites el plugin.
// Nunca abre .env, llaves ni credenciales, y respeta la lista NO ABRIR del mapa.
// Cada consulta deja una línea en .token-architect/uso.jsonl con fecha, buscador y número de resultados (nunca lo
// que buscaste). Regenerar: skill crear-buscadores.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MODO = '__MODO__';
// 8 resultados de máximo 160 caracteres: unas 1,300 letras por consulta, muy debajo de un archivo abierto.
const TOPE = 8;
// Si la búsqueda sin rg se detiene antes de recorrer todo, el conteo de «y N más» es un mínimo, no el total.
let cortada = false;
const ANCHO = 160;
// Archivos de más de 2 MB no se recorren en la búsqueda de texto sin rg: casi siempre son generados.
const MAX_BYTES = 2 * 1024 * 1024;

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.dirname(AQUI);
const RAIZ = path.dirname(DATOS);
const INDICE = path.join(DATOS, 'indice');

const AYUDA = {
  donde: 'donde <tema>: de un tema a los archivos más probables (usa el mapa y el índice).',
  simbolo: 'simbolo <nombre>: dónde se define una función, clase o tipo.',
  texto: 'texto <frase>: líneas que mencionan una frase exacta (sin distinguir mayúsculas).',
}[MODO];

const RE_SECRETO = /(^|\/)\.env(?!\.(example|sample|template)$)(\.[^/]*)?$|(^|\/)(id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|credentials\.json|\.npmrc|\.netrc|\.pypirc|\.git-credentials|[^/]*\.(pem|key|p12|pfx|keystore|jks))$|(^|\/)(\.ssh|\.aws|\.gnupg|secrets?)\//i;
const RE_LLAVE = /sk-ant-[\w-]{20,}|sk-(?:proj-)?[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abpr]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
const RE_INVISIBLE = /[​-‏‪-‮⁠-⁤﻿]/g;
const SALTAR = new Set(['.git', '.token-architect', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build', '.next', 'coverage', 'target', 'vendor']);
const BINARIOS = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|7z|rar|tar|jar|exe|dll|so|dylib|bin|class|pyc|wasm|woff2?|ttf|otf|mp[34]|mov|avi|mkv|webm|wav|flac|docx?|xlsx?|pptx?|sqlite3?|db|parquet)$/i;

const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const limpiar = (s) => String(s).replace(RE_INVISIBLE, '').replace(RE_LLAVE, '[llave oculta]');
const corto = (s) => (s.length > ANCHO ? s.slice(0, ANCHO - 1) + '…' : s);

function leerLineas(nombre) {
  try { return fs.readFileSync(path.join(INDICE, nombre), 'utf8').split('\n').filter(Boolean); } catch { return null; }
}

const noAbrir = (leerLineas('no-abrir.txt') ?? []).map((l) => l.trim()).filter(Boolean);
// Entradas de NO ABRIR: «carpeta/» por prefijo, «carpeta/*.ext» por comodín, el resto exacto.
const comoRegex = (n) => new RegExp('^' + n.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$');
const patrones = noAbrir.filter((n) => n.includes('*')).map(comoRegex);
const bloqueada = (rel) => RE_SECRETO.test(rel) || rel.startsWith('.token-architect/') || patrones.some((re) => re.test(rel)) || noAbrir.some((n) => (n.endsWith('/') ? rel.startsWith(n) : rel === n));

function archivos() {
  const filas = leerLineas('archivos.tsv');
  if (filas) return filas.map((f) => f.split('\t')[0]).filter((r) => r && !bloqueada(r));
  // Sin índice: recorrido propio (más lento, mismo resultado).
  const res = [];
  const pila = [''];
  while (pila.length && res.length < 50000) {
    const rel = pila.pop();
    let ents = [];
    try { ents = fs.readdirSync(path.join(RAIZ, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const hijo = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SALTAR.has(e.name)) pila.push(hijo); } else if (e.isFile() && !bloqueada(hijo)) res.push(hijo);
    }
  }
  return res;
}

const partes = (ruta) => sinAcentos(ruta.replace(/([a-z])([A-Z])/g, '$1 $2')).split(/[\/\-_. ]+/).filter(Boolean);

function donde(consulta) {
  const palabras = sinAcentos(consulta).split(/[^a-z0-9ñ]+/).filter((p) => p.length >= 2);
  if (!palabras.length) return [];
  const puntos = new Map();
  const sumar = (ruta, n, linea, pista) => {
    const a = puntos.get(ruta) ?? { ruta, puntos: 0, linea: 1, pista: '' };
    a.puntos += n;
    if (linea && a.linea === 1) a.linea = linea;
    if (pista && !a.pista) a.pista = pista;
    puntos.set(ruta, a);
  };
  const lista = archivos();
  for (const ruta of lista) {
    const ps = partes(ruta);
    for (const p of palabras) {
      if (ps.includes(p)) sumar(ruta, 3, 0, `carpeta o archivo «${p}»`);
      else if (ps.some((x) => x.includes(p))) sumar(ruta, 1, 0, '');
    }
  }
  for (const fila of leerLineas('temas.tsv') ?? []) {
    const [tema, carpeta] = fila.split('\t');
    if (!tema || !carpeta) continue;
    const t = sinAcentos(tema);
    if (palabras.some((p) => t.includes(p))) for (const ruta of lista) if (ruta.startsWith(carpeta)) sumar(ruta, 2, 0, `tema «${tema}»`);
  }
  for (const fila of leerLineas('simbolos.tsv') ?? []) {
    const [nombre, ruta, linea, clase] = fila.split('\t');
    if (!nombre || !ruta || bloqueada(ruta)) continue;
    const n = sinAcentos(nombre);
    if (palabras.some((p) => n.includes(p))) sumar(ruta, 2, Number(linea) || 1, `${clase || 'símbolo'} ${nombre}`);
  }
  return [...puntos.values()]
    .sort((a, b) => b.puntos - a.puntos || a.ruta.length - b.ruta.length || a.ruta.localeCompare(b.ruta))
    .map((a) => `${a.ruta}:${a.linea} — ${a.pista || 'coincide en la ruta'}`);
}

// Definiciones por lenguaje (respaldo cuando no hay índice de símbolos o no está el nombre).
const DEFINE = [
  [/\.(m?[jt]sx?|cjs|mts|cts|vue|svelte)$/, (n) => new RegExp(`^\\s*(export\\s+)?(default\\s+)?(async\\s+)?(function\\*?|class|interface|type|enum|const|let|var)\\s+${n}\\b`)],
  [/\.pyi?$/, (n) => new RegExp(`^\\s*(async\\s+)?(def|class)\\s+${n}\\b`)],
  [/\.go$/, (n) => new RegExp(`^(func(\\s*\\([^)]*\\))?|type)\\s+${n}\\b`)],
  [/\.rs$/, (n) => new RegExp(`^\\s*(pub(\\([^)]*\\))?\\s+)?(fn|struct|enum|trait|type|mod)\\s+${n}\\b`)],
  [/\.(rb|php|java|kt|cs|swift|scala|dart|lua)$/, (n) => new RegExp(`\\b(def|class|module|function|interface|enum|struct|fun|func|object)\\s+${n}\\b`)],
];

function simbolo(consulta) {
  const nombre = consulta.trim().split(/\s+/)[0];
  if (!/^[\w$.]+$/.test(nombre)) return [];
  const filas = (leerLineas('simbolos.tsv') ?? []).map((f) => f.split('\t')).filter((f) => f[0] && f[1] && !bloqueada(f[1]));
  const bajo = nombre.toLowerCase();
  const capas = [(n) => n === nombre, (n) => n.toLowerCase() === bajo, (n) => n.toLowerCase().startsWith(bajo), (n) => n.toLowerCase().includes(bajo)];
  for (const prueba of capas) {
    const hits = filas.filter((f) => prueba(f[0]));
    if (hits.length) return hits.map(([n, r, l, c]) => `${r}:${l || 1} — ${c || 'símbolo'} ${n}`);
  }
  const res = [];
  const esc = nombre.replace(/[.$]/g, '\\$&');
  for (const ruta of archivos()) {
    const regla = DEFINE.find(([ext]) => ext.test(ruta));
    if (!regla) continue;
    let t;
    try { if (fs.statSync(path.join(RAIZ, ruta)).size > MAX_BYTES) continue; t = fs.readFileSync(path.join(RAIZ, ruta), 'utf8'); } catch { continue; }
    const re = regla[1](esc);
    t.split('\n').forEach((l, i) => { if (re.test(l)) res.push(`${ruta}:${i + 1} — definición de ${nombre}`); });
    if (res.length > TOPE * 3) { cortada = true; break; }
  }
  return res;
}

function hayRg() {
  try { return spawnSync('rg', ['--version'], { encoding: 'utf8', timeout: 5000 }).status === 0; } catch { return false; }
}

function texto(consulta) {
  const frase = consulta.trim();
  if (!frase) return [];
  if (hayRg()) {
    const args = ['-n', '-F', '-i', '--no-heading', '--color', 'never', '--max-count', '3', '--max-columns', String(ANCHO), '-g', '!.env*', '-g', '!.token-architect/**'];
    for (const n of noAbrir) args.push('-g', n.endsWith('/') ? `!/${n}**` : `!/${n}`);
    args.push('--', frase, '.');
    const r = spawnSync('rg', args, { cwd: RAIZ, encoding: 'utf8', timeout: 20000, maxBuffer: 16 * 1024 * 1024 });
    if (r.status === 0 || r.status === 1) {
      return r.stdout.split('\n').filter(Boolean).map((l) => l.replace(/^\.\//, '')).filter((l) => !bloqueada(l.split(':')[0])).map((l) => {
        const [ruta, linea, ...resto] = l.split(':');
        return `${ruta}:${linea} — ${resto.join(':').trim()}`;
      });
    }
  }
  const res = [];
  const bajo = frase.toLowerCase();
  for (const ruta of archivos()) {
    if (BINARIOS.test(ruta)) continue;
    let t;
    try { if (fs.statSync(path.join(RAIZ, ruta)).size > MAX_BYTES) continue; t = fs.readFileSync(path.join(RAIZ, ruta), 'utf8'); } catch { continue; }
    let n = 0;
    const lineas = t.split('\n');
    for (let i = 0; i < lineas.length && n < 3; i++) {
      if (lineas[i].toLowerCase().includes(bajo)) { res.push(`${ruta}:${i + 1} — ${lineas[i].trim()}`); n++; }
    }
    if (res.length > TOPE * 3) { cortada = true; break; }
  }
  return res;
}

function anotar(resultados) {
  if (process.env.TOKEN_ARCHITECT_SIN_USO === '1') return;
  const d = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  const fecha = `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
  try { fs.appendFileSync(path.join(DATOS, 'uso.jsonl'), JSON.stringify({ fecha, buscador: MODO, resultados }) + '\n'); } catch { /* sin permiso de escritura: se busca igual */ }
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(`${AYUDA}\nDevuelve hasta ${TOPE} resultados (archivo:línea — pista). Salida: 0 = hay resultados · 1 = nada · 2 = error de uso.\n`);
  process.exit(0);
}
const consulta = args.filter((a) => !a.startsWith('--')).join(' ').trim();
if (!consulta) {
  process.stderr.write(`Falta qué buscar. ${AYUDA}\n`);
  process.exit(2);
}
const todos = { donde, simbolo, texto }[MODO](consulta);
const vistos = new Set();
const unicos = todos.filter((l) => !vistos.has(l) && vistos.add(l));
const salida = unicos.slice(0, TOPE).map((l) => corto(limpiar(l)));
anotar(unicos.length);
if (!salida.length) {
  process.stdout.write(`Sin resultados para «${corto(limpiar(consulta))}». Prueba con otra palabra o revisa «Tema → dónde» en .token-architect/MAP.md.\n`);
  process.exit(1);
}
process.stdout.write(salida.join('\n') + '\n');
if (unicos.length > TOPE) process.stdout.write(`… y ${cortada ? 'al menos ' : ''}${unicos.length - TOPE} más; afina la búsqueda.\n`);
process.exit(0);
