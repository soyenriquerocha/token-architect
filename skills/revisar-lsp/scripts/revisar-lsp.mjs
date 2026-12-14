#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// revisar-lsp.mjs: para cada lenguaje del proyecto revisa si hay plugin oficial de inteligencia de código (LSP) y si
// su binario está en el PATH. Devuelve por lenguaje «listo», «falta el binario: <comando>», «revisar» (hay plugin
// oficial pero no sabemos el nombre exacto del binario) o «sin plugin oficial: buscador propio». No instala nada y
// no toca ~/.claude.json. Solo librería estándar, sin red.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, listarArchivos, fechaLocal, leerArgs, salirUso } from './_base.mjs';
import { contarLenguajes } from './_lenguajes.mjs';

// Lenguajes con plugin oficial de inteligencia de código en el marketplace oficial de Claude Code, con el plugin y el
// binario que da la página oficial de plugins de inteligencia de código. Esa página solo publica el comando de
// instalación de TypeScript; para los demás, el comando exacto está en el README de cada plugin, así que «instalar»
// queda null y la skill manda a ese README (y a la pestaña Errors de /plugin) en vez de inventar un comando.
export const OFICIALES = Object.freeze({
  typescript: { nombre: 'TypeScript y JavaScript', plugin: 'typescript-lsp', binarios: ['typescript-language-server'], instalar: 'npm install -g typescript-language-server typescript' },
  python: { nombre: 'Python', plugin: 'pyright-lsp', binarios: ['pyright-langserver'], instalar: null },
  c: { nombre: 'C y C++', plugin: 'clangd-lsp', binarios: ['clangd'], instalar: null },
  go: { nombre: 'Go', plugin: 'gopls-lsp', binarios: ['gopls'], instalar: null },
  rust: { nombre: 'Rust', plugin: 'rust-analyzer-lsp', binarios: ['rust-analyzer'], instalar: null },
  swift: { nombre: 'Swift', plugin: 'swift-lsp', binarios: ['sourcekit-lsp'], instalar: null },
  lua: { nombre: 'Lua', plugin: 'lua-lsp', binarios: ['lua-language-server'], instalar: null },
  java: { nombre: 'Java', plugin: 'jdtls-lsp', binarios: ['jdtls'], instalar: null },
  kotlin: { nombre: 'Kotlin', plugin: 'kotlin-lsp', binarios: ['kotlin-lsp'], instalar: null },
  csharp: { nombre: 'C#', plugin: 'csharp-lsp', binarios: ['csharp-ls'], instalar: null },
  php: { nombre: 'PHP', plugin: 'php-lsp', binarios: ['intelephense'], instalar: null },
  ruby: { nombre: 'Ruby', plugin: 'ruby-lsp', binarios: ['ruby-lsp'], instalar: null },
  liquid: { nombre: 'Liquid', plugin: 'liquid-lsp', binarios: ['shopify'], instalar: null },
});
// Alias: JS usa el mismo plugin que TS; C++ el mismo que C.
const ALIAS = { javascript: 'typescript', cpp: 'c' };

// Ejemplos de .lsp.json para lenguajes sin plugin oficial. Solo traen el formato (command y extensionToLanguage); el
// comando va como marcador porque la investigación no respalda ninguno: la persona lo copia de la documentación
// oficial de su servidor. Se dejan como sugerencia en .token-architect/sugerencias/; no se instalan ni se registran.
const MARCADOR = '<comando-del-servidor: cópialo de su documentación oficial>';
export const EJEMPLOS = Object.freeze({
  dart: { command: MARCADOR, extensionToLanguage: { '.dart': 'dart' } },
  zig: { command: MARCADOR, extensionToLanguage: { '.zig': 'zig' } },
  haskell: { command: MARCADOR, extensionToLanguage: { '.hs': 'haskell' } },
});

const AYUDA = `revisar-lsp.mjs: qué lenguajes de tu proyecto pueden usar la herramienta LSP de Claude Code (ir a la definición)

Uso:
  node revisar-lsp.mjs [--raiz .] [--escribir] [--json]

Por lenguaje: «listo» (el binario está; Claude Code te recomienda el plugin la primera vez que edites ese tipo de
archivo), «falta el binario» (con el comando exacto, que solo se corre con tu «sí»), «revisar» (hay plugin oficial;
la pestaña Errors de /plugin te dice qué binario falta) o «sin plugin oficial» (ahí trabaja el buscador propio).

  --escribir   guarda .token-architect/lsp.json (lo leen el mapa y los buscadores) y, si aplica, un .lsp.json de
               ejemplo en .token-architect/sugerencias/
  --json       salida en JSON

Salida: 0 = nada pendiente · 1 = falta al menos un binario · 2 = error de uso.`;

/** ¿Está el binario en el PATH? (which en macOS y Linux, where en Windows). */
export function enPath(bin, { ejecutar = null, plataforma = process.platform } = {}) {
  const correr = ejecutar ?? ((c, a) => {
    try { return spawnSync(c, a, { encoding: 'utf8', timeout: 5000, windowsHide: true }); } catch { return { status: null }; }
  });
  const r = correr(plataforma === 'win32' ? 'where' : 'which', [bin]);
  return r.status === 0;
}

/** El reporte por lenguaje. No escribe. */
export function revisar(raiz, opciones = {}) {
  const lenguajes = contarLenguajes(listarArchivos(raiz));
  const filas = [];
  const vistos = new Set();
  for (const [lang, archivos] of Object.entries(lenguajes)) {
    const clave = ALIAS[lang] ?? lang;
    const of = OFICIALES[clave];
    if (!of) {
      const ejemplo = EJEMPLOS[lang] ?? null;
      filas.push({ lenguaje: lang, archivos, estado: 'sin-plugin', plugin: null, binario: null, comando: null, nota: `sin plugin oficial: el buscador propio cubre ${lang}${ejemplo ? '; hay un .lsp.json de ejemplo si quieres probar un servidor' : ''}`, ejemplo });
      continue;
    }
    if (vistos.has(clave)) {
      // JS y TS (o C y C++) comparten plugin: se suman a la fila que ya existe.
      const f = filas.find((x) => x.clave === clave);
      f.archivos += archivos;
      f.lenguaje = `${f.lenguaje}+${lang}`;
      continue;
    }
    vistos.add(clave);
    const plugin = of.plugin ?? `plugin oficial de ${of.nombre}`;
    if (!of.binarios) {
      filas.push({ clave, lenguaje: lang, archivos, estado: 'revisar', plugin, binario: null, comando: null, nota: `instala el ${plugin} desde /plugin (marketplace oficial) y mira su pestaña Errors: ahí dice qué binario falta` });
      continue;
    }
    const encontrado = of.binarios.find((b) => enPath(b, opciones));
    if (encontrado) {
      filas.push({ clave, lenguaje: lang, archivos, estado: 'listo', plugin, binario: encontrado, comando: null, nota: `el binario está; Claude Code te recomienda el ${plugin} la primera vez que edites un archivo de ${of.nombre}` });
    } else {
      filas.push({ clave, lenguaje: lang, archivos, estado: 'falta-binario', plugin, binario: of.binarios[0], comando: of.instalar, nota: `falta ${of.binarios[0]}: sin él Claude Code nunca te ofrece el plugin.${of.instalar ? '' : ` El comando exacto está en el README del ${plugin} (marketplace oficial).`} Instalar algo global espera tu «sí».` });
    }
  }
  const lsp = filas.map(({ clave, ejemplo, ...f }) => f);
  const ejemplo = Object.fromEntries(filas.filter((f) => f.ejemplo).map((f) => [`${f.lenguaje}-ejemplo`, f.ejemplo]));
  return {
    ok: !lsp.some((f) => f.estado === 'falta-binario'),
    fecha: fechaLocal(),
    lenguajes: lsp,
    sin_indice_de_simbolos: lsp.filter((f) => f.estado === 'listo').flatMap((f) => f.lenguaje.split('+')),
    ejemplo_lsp_json: Object.keys(ejemplo).length ? ejemplo : null,
    aviso: 'La herramienta LSP no arranca en sesiones en la nube; ahí el buscador propio sigue sirviendo.',
  };
}

const ETIQUETA = { listo: 'listo', 'falta-binario': 'falta el binario', revisar: 'revisar en /plugin', 'sin-plugin': 'sin plugin oficial: buscador propio' };

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz'], ['json', 'escribir', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  const r = revisar(raiz);
  if (o.escribir) {
    const dir = path.join(raiz, CARPETA);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'lsp.json'), JSON.stringify({ fecha: r.fecha, lenguajes: r.lenguajes.flatMap((f) => f.lenguaje.split('+').map((l) => ({ lenguaje: l, estado: f.estado }))) }, null, 2) + '\n');
    if (r.ejemplo_lsp_json) {
      fs.mkdirSync(path.join(dir, 'sugerencias'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'sugerencias', 'lsp.json.ejemplo'), JSON.stringify(r.ejemplo_lsp_json, null, 2) + '\n');
    }
  }
  if (o.json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else {
    const l = r.lenguajes.length ? r.lenguajes.map((f) => `- ${f.lenguaje} (${f.archivos} archivos): ${ETIQUETA[f.estado]}${f.comando ? ` → ${f.comando}` : ''}. ${f.nota.replace(/\.$/, '')}.`) : ['Sin código de un lenguaje conocido: no hace falta LSP.'];
    l.push('', r.aviso);
    process.stdout.write(l.join('\n') + '\n');
  }
  process.exit(r.ok ? 0 : 1);
}
