// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// _estimar.mjs: el estimador local de tokens de Token Architect. Una sola escala para todo el plugin: hay una copia
// idéntica en cada skill que estima y tests/estimar-copias.test.mjs revisa que todas sean iguales byte a byte.
// No llama a ninguna API: el conteo exacto existe, pero manda el texto a Anthropic, y aquí nada sale de la máquina.
// Siempre se dice «estimado»; la cifra real está en /usage, /context y en la prueba antes/después.
import path from 'node:path';

// Caracteres por token del tokenizador vigente, por tipo de contenido. Dividir entre MENOS da MÁS tokens: cada valor
// se eligió del lado que no se queda corto.
//  - prosa 2.5: es el promedio oficial de la línea actual de modelos; las mediciones de español y de un CLAUDE.md real
//    caen alrededor de ese valor.
//  - codigo 2.6: debajo de lo más bajo medido en Python y TypeScript (TypeScript ≈2.69, Python ≈2.86), para que la
//    alerta no se quede corta.
//  - datos 1.7: debajo del CSV numérico (≈1.76) y del shell (≈1.83), lo más bajo que se midió.
// Nunca «caracteres entre 4»: eso subestima en todos los tipos medidos con el tokenizador vigente.
export const CARACTERES_POR_TOKEN = Object.freeze({ prosa: 2.5, codigo: 2.6, datos: 1.7 });

// Margen del rango: criterio propio, no un dato oficial. Lo medido va de ≈1.76 a ≈3.6 caracteres por token según el
// tipo de contenido, así que un divisor fijo puede pasarse; el mínimo del rango es el valor entre 1.35.
export const MARGEN = 1.35;

// Extensiones por tipo. Son listas propias, cortas a propósito: lo que no está aquí y no es binario se trata como
// prosa (el divisor más prudente después de datos).
const CODIGO = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'mts', 'cts', 'vue', 'svelte', 'astro', 'py', 'pyi', 'go', 'rs', 'java',
  'kt', 'kts', 'scala', 'rb', 'php', 'cs', 'fs', 'c', 'h', 'cc', 'cpp', 'hpp', 'm', 'mm', 'swift', 'lua', 'dart',
  'ex', 'exs', 'erl', 'hs', 'clj', 'zig', 'sql', 'graphql', 'gql', 'proto', 'css', 'scss', 'sass', 'less', 'html',
  'htm', 'xml', 'json', 'jsonc', 'json5', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'tf', 'gradle', 'liquid', 'r', 'jl',
]);
const DATOS = new Set(['csv', 'tsv', 'log', 'jsonl', 'ndjson', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'out', 'dat']);
const BINARIOS = new Set([
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'tif', 'tiff', 'ico', 'icns', 'heic', 'psd', 'ai',
  'sketch', 'fig', 'mp3', 'wav', 'flac', 'ogg', 'm4a', 'mp4', 'mov', 'avi', 'mkv', 'webm', 'zip', 'gz', 'tgz', 'bz2',
  'xz', '7z', 'rar', 'tar', 'jar', 'war', 'whl', 'exe', 'dll', 'so', 'dylib', 'bin', 'o', 'a', 'class', 'pyc', 'wasm',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'key',
  'numbers', 'pages', 'sqlite', 'sqlite3', 'db', 'parquet', 'feather', 'npy', 'npz', 'pkl', 'h5', 'onnx', 'pt',
]);

/** Extensión en minúsculas, sin punto («» si no tiene). */
export function extension(ruta) {
  return path.extname(String(ruta)).slice(1).toLowerCase();
}

/** 'prosa' | 'codigo' | 'datos' | 'binario' según la extensión (y el nombre, para logs rotados como app.log.1). */
export function tipoDeContenido(ruta) {
  const base = path.basename(String(ruta)).toLowerCase();
  const ext = extension(base);
  if (BINARIOS.has(ext)) return 'binario';
  if (DATOS.has(ext) || /\.log(\.\d+)?$/.test(base)) return 'datos';
  if (CODIGO.has(ext) || base === 'dockerfile' || base === 'makefile') return 'codigo';
  return 'prosa';
}

/**
 * Tokens estimados para «caracteres» de un tipo. Devuelve { tokens, minimo, tipo } donde «tokens» es el lado alto
 * del rango y «minimo» el bajo (tokens / MARGEN). Binarios: tokens null (Read no los abre o pesan por resolución o
 * por páginas, no por bytes).
 */
export function estimar(caracteres, tipo = 'prosa') {
  if (tipo === 'binario') return { tokens: null, minimo: null, tipo };
  const cpt = CARACTERES_POR_TOKEN[tipo] ?? CARACTERES_POR_TOKEN.prosa;
  const n = Math.max(0, Number(caracteres) || 0);
  const tokens = Math.ceil(n / cpt);
  return { tokens, minimo: Math.round(tokens / MARGEN), tipo: CARACTERES_POR_TOKEN[tipo] ? tipo : 'prosa' };
}

/** Caracteres Unicode de un Buffer UTF-8 sin decodificarlo: cuenta los bytes que no son de continuación. */
export function caracteresDeBuffer(buf) {
  let n = 0;
  for (let i = 0; i < buf.length; i++) if ((buf[i] & 0xc0) !== 0x80) n++;
  return n;
}

/** Líneas de un Buffer (saltos de línea; la última sin salto también cuenta). */
export function lineasDeBuffer(buf) {
  if (!buf.length) return 0;
  let n = 0;
  for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a) n++;
  return buf[buf.length - 1] === 0x0a ? n : n + 1;
}

/** Estimación de un texto ya leído, con el tipo que le toca a su ruta. */
export function estimarTexto(texto, ruta = 'x.md') {
  return estimar([...String(texto)].length, tipoDeContenido(ruta));
}

/** «12,400 a 16,700 tokens estimados» (o «no se convierte» para binarios). */
export function rangoEnTexto(e) {
  if (!e || e.tokens == null) return 'no se convierte a tokens';
  const f = (n) => n.toLocaleString('en-US');
  return `${f(e.minimo)} a ${f(e.tokens)} tokens estimados`;
}
