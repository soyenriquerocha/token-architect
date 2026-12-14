#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// filtrar.mjs: corre un comando ruidoso (pruebas, build, git log, un log largo) sin shell, guarda la salida completa
// en .token-architect/salidas/ y le devuelve a Claude solo lo que importa: líneas de error, cada stack trace completo,
// la cola y la ruta del archivo completo. Nunca recorta en silencio y sale con el mismo código que el comando.
// Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, esSecreto, fechaHoraLocal, leerArgs, limpiarTexto, salirUso } from './_base.mjs';

// Tope de lo que se muestra: 2,000 caracteres, unas 25 líneas. Alcanza para un stack trace corto y el resumen; lo demás
// queda en disco.
export const TOPE = 2000;
// Líneas finales que siempre se muestran: casi todas las herramientas ponen ahí el resumen (pasaron, fallaron, tiempo).
export const COLA = 6;
// Un bloque de stack trace se corta a 30 líneas: más que eso es ruido de frameworks y la causa ya salió arriba.
export const TOPE_BLOQUE = 30;
// Tope de memoria por salida: 64 MB. Un comando que imprime más que eso se guarda hasta ahí y se avisa.
const TOPE_BUFFER = 64 * 1024 * 1024;

// Patrones propios de línea de error, por herramienta y genéricos. Se prueban en orden; basta uno.
export const PATRONES_ERROR = [
  /^not ok \d+/,                                  // TAP (node --test, tap)
  /^\s*✖|^\s*✗|^\s*×/,                            // marcas de falla de varios corredores
  /^\s*●\s/,                                      // jest
  /^(FAILED|ERROR)\s|^E\s{2,}|^_{3,} .* _{3,}$/,  // pytest
  /^--- FAIL:|^FAIL\s/,                           // go test y otros
  /^error(\[E\d+\])?:/,                           // rustc / cargo
  /\berror TS\d+:/,                               // tsc
  /^\s*\S+:\d+:\d+:\s+(error|fatal)\b/i,          // compiladores con archivo:línea:columna
  /\b(Error|Exception|Traceback|panic|FATAL|Fatal|Segmentation fault|AssertionError)\b/,
  /\b(failed|failing|failure)\b/i,
];
// Cómo empieza un stack trace y cómo siguen sus líneas.
const INICIO_BLOQUE = /^(Traceback \(most recent call last\)|\S*(Error|Exception)\b.*|panic:|thread '.*' panicked)/;
const SIGUE_BLOQUE = /^(\s+at\s|\s+File "|\s{2,}\S|\t|goroutine \d+|\s*\^+\s*$)/;

export const esError = (linea) => PATRONES_ERROR.some((re) => re.test(linea));

/** Nombre de archivo seguro para el comando: solo letras, números y guiones, hasta 40 caracteres. */
export function nombreSeguro(comando) {
  // Solo las primeras 3 palabras con forma de nombre (sin comillas ni espacios): nunca datos ni llaves en el nombre.
  const palabras = [];
  for (const p of comando.slice(0, 3)) {
    const w = limpiarTexto(path.basename(p));
    if (!/^[\w.:@+-]+$/.test(w) || w.includes('[llave')) break;
    palabras.push(w);
  }
  const base = palabras.join('-');
  return base.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'comando';
}

/**
 * Elige qué líneas mostrar: cada línea de error con su bloque de stack trace completo (hasta TOPE_BLOQUE) y la cola.
 * Devuelve { lineas, errores } con las líneas en orden y sin repetir.
 */
export function elegirLineas(texto) {
  const lineas = texto.split(/\r?\n/);
  while (lineas.length && lineas[lineas.length - 1] === '') lineas.pop();
  const elegidas = new Set();
  let errores = 0;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (INICIO_BLOQUE.test(l) || esError(l)) {
      errores++;
      elegidas.add(i);
      let j = i + 1;
      while (j < lineas.length && j - i <= TOPE_BLOQUE && SIGUE_BLOQUE.test(lineas[j])) { elegidas.add(j); j++; }
      i = j - 1;
    }
  }
  for (let k = Math.max(0, lineas.length - COLA); k < lineas.length; k++) elegidas.add(k);
  return { lineas: [...elegidas].sort((a, b) => a - b).map((k) => ({ n: k + 1, texto: lineas[k] })), errores, total: lineas.length };
}

/** Arma el resumen visible bajo «tope» caracteres. Siempre dice si recortó y dónde está todo. */
export function resumir(texto, { tope = TOPE, ruta, codigo, comando }) {
  const { lineas, errores, total } = elegirLineas(limpiarTexto(texto));
  const encabezado = `$ ${limpiarTexto(comando.join(' '))}\nSalió con ${codigo}. ${total} líneas en total, ${errores} con forma de error. Completa en: ${ruta}`;
  const cuerpo = [];
  let usado = encabezado.length;
  let anterior = 0;
  let omitidas = 0;
  for (const { n, texto: t } of lineas) {
    const salto = n > anterior + 1 ? `  … (${n - anterior - 1} líneas)` : null;
    const linea = t.length > 300 ? `${t.slice(0, 300)} …` : t;
    const costo = linea.length + 1 + (salto ? salto.length + 1 : 0);
    if (usado + costo > tope - 60) { omitidas++; continue; }
    if (salto) cuerpo.push(salto);
    cuerpo.push(linea);
    usado += costo;
    anterior = n;
  }
  const recortada = lineas.length < total || omitidas > 0;
  const pie = recortada
    ? `[Salida recortada: se muestran ${lineas.length - omitidas} de ${total} líneas. Lee el resto por rango en ${ruta}.]`
    : '[Salida completa.]';
  return { texto: [encabezado, ...cuerpo, pie].join('\n'), recortada, errores, total };
}

const AYUDA = `filtrar.mjs: corre un comando ruidoso y devuelve solo errores, stack traces y la cola

Uso:
  node filtrar.mjs [--tope ${TOPE}] [--raiz <carpeta>] [--json] -- <comando> [argumentos…]

Corre el comando sin shell (los argumentos van separados; nada de tuberías ni comodines). Guarda stdout y stderr
completos en ${CARPETA}/salidas/<AAAA-MM-DD-HHMMSS>-<comando>.txt y muestra hasta --tope caracteres (mínimo 500): las
líneas con forma de error, cada stack trace completo (hasta ${TOPE_BLOQUE} líneas) y las últimas ${COLA}. Tapa lo que
tenga forma de llave en lo que muestra.

Salida: la misma del comando · 127 si el comando no existe (con --json imprime {"ok":false,"error":"comando no
encontrado","codigo":127}) · 2 = error de uso de este script.`;

function main() {
  const o = leerArgs(process.argv.slice(2), ['tope', 'raiz'], ['json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`pon «--» antes del comando: ${o._[0]}`);
  const comando = o['--'] || [];
  if (!comando.length) salirUso('falta el comando después de «--»');
  let tope = TOPE;
  if (o.tope !== undefined) {
    tope = Number(o.tope);
    if (!Number.isInteger(tope) || tope < 500 || tope > 20000) salirUso('--tope va de 500 a 20000 caracteres');
  }
  // El filtro guarda la salida completa en disco: nunca corre algo que imprime llaves (el .env, una llave SSH o el
  // entorno entero), aunque la guardia no esté puesta.
  const vuelcaEntorno = /^(env|printenv|set|export|declare|compgen)$/.test(path.basename(comando[0]).replace(/\.exe$/i, '')) && comando.length <= 2;
  if (vuelcaEntorno || comando.some((a) => esSecreto(a))) {
    const aviso = 'No paso por el filtro un comando que abre llaves o vuelca el entorno: guardaría los secretos en disco.';
    if (o.json) process.stdout.write(`${JSON.stringify({ ok: false, error: aviso, codigo: 2 })}\n`);
    else process.stderr.write(`${aviso}\n`);
    return 2;
  }
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  const r = spawnSync(comando[0], comando.slice(1), { cwd: process.cwd(), encoding: 'utf8', maxBuffer: TOPE_BUFFER, shell: false });
  if (r.error && r.error.code === 'ENOENT') {
    const aviso = `No encontré el comando «${comando[0]}». Revisa que esté instalado y en el PATH.`;
    if (o.json) process.stdout.write(`${JSON.stringify({ ok: false, error: 'comando no encontrado', codigo: 127, comando: comando[0], resumen: aviso })}\n`);
    else process.stderr.write(`${aviso}\n`);
    return 127;
  }
  const codigo = r.status ?? (r.signal ? 128 : 1);
  const completo = `${r.stdout ?? ''}${r.stderr ? `\n--- stderr ---\n${r.stderr}` : ''}${r.error && r.error.code === 'ENOBUFS' ? '\n[La salida pasó de 64 MB y se cortó ahí.]\n' : ''}`;
  const carpeta = path.join(raiz, CARPETA, 'salidas');
  fs.mkdirSync(carpeta, { recursive: true });
  let nombre = `${fechaHoraLocal()}-${nombreSeguro(comando)}.txt`;
  for (let n = 2; fs.existsSync(path.join(carpeta, nombre)); n++) nombre = nombre.replace(/(-\d+)?\.txt$/, `-${n}.txt`);
  const archivo = path.join(carpeta, nombre);
  // Lo guardado también va sin llaves ni invisibles: Claude lo lee después por rango.
  fs.writeFileSync(archivo, limpiarTexto(completo));
  const ruta = path.relative(process.cwd(), archivo) || archivo;
  const res = resumir(completo, { tope, ruta, codigo, comando });
  if (o.json) {
    process.stdout.write(`${JSON.stringify({ codigo, archivo: ruta, recortada: res.recortada, errores: res.errores, lineas: res.total, resumen: res.texto })}\n`);
  } else {
    process.stdout.write(`${res.texto}\n`);
  }
  return codigo;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  try { process.exit(main()); } catch (e) {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  }
}
