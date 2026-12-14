// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// _lenguajes.mjs: qué lenguaje es cada archivo, cuál domina el proyecto y qué paquetes tiene un monorepo. Hay una
// copia idéntica en cada skill que lo usa (radiografia, mapa-del-proyecto, crear-buscadores, revisar-lsp) y
// tests/compartidos-copias.test.mjs revisa que sean iguales byte a byte. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';

// Extensión → lenguaje. Solo lenguajes de programación: markdown, JSON o YAML no deciden en qué se escriben los
// buscadores ni piden servidor de código.
export const LENGUAJE_POR_EXT = Object.freeze({
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', vue: 'javascript', svelte: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', pyi: 'python',
  go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'scala',
  rb: 'ruby', php: 'php', cs: 'csharp', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', cxx: 'cpp',
  m: 'objective-c', mm: 'objective-c', swift: 'swift', lua: 'lua', dart: 'dart', ex: 'elixir', exs: 'elixir',
  erl: 'erlang', hs: 'haskell', clj: 'clojure', zig: 'zig', liquid: 'liquid', r: 'r', jl: 'julia',
});

// Documentos de oficina y texto suelto: cuentan para decidir si la carpeta es «de documentos».
const DOCUMENTOS = new Set(['pdf', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'md', 'markdown', 'txt', 'rtf', 'csv', 'pages', 'numbers', 'key']);

export function lenguajeDe(ruta) {
  return LENGUAJE_POR_EXT[path.extname(String(ruta)).slice(1).toLowerCase()] ?? null;
}

/** { lenguaje: archivos } ordenado de mayor a menor. */
export function contarLenguajes(archivos) {
  const c = {};
  for (const a of archivos) {
    const l = lenguajeDe(a);
    if (l) c[l] = (c[l] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(c).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])));
}

/** El lenguaje con más archivos, o null. */
export function dominante(conteo) {
  const e = Object.entries(conteo ?? {});
  return e.length ? e[0][0] : null;
}

/**
 * 'codigo' | 'documentos' | 'mixto'. Cortes propios:
 *  - documentos: menos de 10 % de archivos de código y más de la mitad documentos; con tan poco código, un índice de
 *    símbolos no tiene dónde trabajar.
 *  - mixto: entre 10 % y 50 % de código y al menos 30 % de documentos; ahí conviene mapear las dos cosas.
 *  - codigo: todo lo demás.
 */
export function tipoDeProyecto(archivos) {
  if (!archivos.length) return 'codigo';
  let codigo = 0;
  let docs = 0;
  for (const a of archivos) {
    if (lenguajeDe(a)) codigo++;
    else if (DOCUMENTOS.has(path.extname(a).slice(1).toLowerCase())) docs++;
  }
  const pc = codigo / archivos.length;
  const pd = docs / archivos.length;
  if (pc < 0.1 && pd > 0.5) return 'documentos';
  if (pc < 0.5 && pd >= 0.3) return 'mixto';
  return 'codigo';
}

// Cortes de escala (criterio propio): con menos de 300 archivos el grep que Claude ya trae es barato y un índice de
// símbolos cuesta más de lo que ahorra; arriba de 3,000 (o con paquetes) conviene un submapa por paquete.
export const ESCALA_CHICO = 300;
export const ESCALA_GRANDE = 3000;
export function escalaDe(totalArchivos, tipo, paquetes = []) {
  if (tipo === 'documentos') return 'documentos';
  if (totalArchivos > ESCALA_GRANDE || paquetes.length > 1) return 'grande';
  if (totalArchivos >= ESCALA_CHICO) return 'mediano';
  return 'chico';
}

function leer(raiz, rel) {
  try { return fs.readFileSync(path.join(raiz, rel), 'utf8'); } catch { return null; }
}

// Convierte un patrón de workspace («packages/*», «apps/**», «libs/core») en prueba sobre una carpeta relativa.
function casaPatron(patron, carpeta) {
  const p = patron.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!p || p.startsWith('!')) return false;
  const re = new RegExp('^' + p.split('/').map((s) => (s === '**' ? '.+' : s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+'))).join('/') + '$');
  return re.test(carpeta);
}

const MANIFIESTOS = ['package.json', 'pyproject.toml', 'go.mod', 'Cargo.toml', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'composer.json', 'Gemfile', 'setup.py'];

/**
 * Paquetes de un monorepo: workspaces de package.json, pnpm-workspace.yaml, lerna.json, go.work y miembros de
 * Cargo.toml. Devuelve [{ nombre, ruta }] (solo carpetas que existen en la lista y traen manifiesto).
 */
export function detectarPaquetes(raiz, archivos) {
  const patrones = [];
  const pkg = leer(raiz, 'package.json');
  if (pkg) {
    try {
      const j = JSON.parse(pkg);
      const w = Array.isArray(j.workspaces) ? j.workspaces : j.workspaces?.packages;
      if (Array.isArray(w)) patrones.push(...w.filter((x) => typeof x === 'string'));
    } catch { /* package.json roto: no hay workspaces que leer */ }
  }
  const pnpm = leer(raiz, 'pnpm-workspace.yaml');
  if (pnpm) for (const m of pnpm.matchAll(/^\s*-\s*['"]?([^'"\n#]+?)['"]?\s*$/gm)) patrones.push(m[1]);
  const lerna = leer(raiz, 'lerna.json');
  if (lerna) {
    try { const j = JSON.parse(lerna); if (Array.isArray(j.packages)) patrones.push(...j.packages); } catch { /* roto */ }
  }
  const gowork = leer(raiz, 'go.work');
  if (gowork) for (const m of gowork.matchAll(/^\s*(?:use\s+)?(\.\/[^\s)]+)\s*$/gm)) patrones.push(m[1]);
  const cargo = leer(raiz, 'Cargo.toml');
  if (cargo && /^\[workspace\]/m.test(cargo)) {
    const m = /members\s*=\s*\[([^\]]*)\]/m.exec(cargo);
    if (m) for (const x of m[1].matchAll(/["']([^"']+)["']/g)) patrones.push(x[1]);
  }
  if (!patrones.length) return [];
  const carpetas = new Set();
  for (const a of archivos) {
    const base = a.split('/').pop();
    if (MANIFIESTOS.includes(base) && a.includes('/')) carpetas.add(a.slice(0, a.length - base.length - 1));
  }
  const fuera = patrones.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  const res = [];
  for (const c of [...carpetas].sort()) {
    if (patrones.some((p) => casaPatron(p, c)) && !fuera.some((p) => casaPatron(p, c))) {
      res.push({ nombre: c.split('/').pop(), ruta: c });
    }
  }
  return res;
}
