#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// traspaso.mjs: arma, revisa y guarda .token-architect/traspaso.md, la nota con la que la sesión siguiente arranca
// sin releer el proyecto. Sin opciones imprime el esqueleto con la rama, los archivos tocados según git y el resumen
// del diff; con --revisar valida un borrador; con --guardar lo valida, lo escribe (un solo archivo que se reescribe)
// y deja una línea en la bitácora. Escribe solo en .token-architect/. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, encontrarRaiz, esSecreto, fechaLocal, leerArgs, salirUso, tieneInvisibles, tieneLlave,
} from './_base.mjs';

// Secciones fijas, en este orden. «Archivos clave» la llena git; las otras cinco, Claude con la persona.
export const SECCIONES = ['Objetivo', 'Hecho', 'Pendiente', 'Decisiones', 'Trampas', 'Archivos clave'];
// Tope de 3,000 caracteres: el traspaso se lee al arrancar junto con el mapa y no debe competir con él.
export const TOPE = 3000;
// Archivos clave que se sugieren desde git: 10. Más que eso ya es la lista completa del diff, no lo esencial.
export const TOPE_ARCHIVOS = 10;
// Una sección con menos de 3 caracteres está vacía de hecho. «Nada.» o «Ninguna.» sí cuentan como respuesta.
const MINIMO_SECCION = 3;

const git = (raiz, args) => {
  const r = spawnSync('git', args, { cwd: raiz, encoding: 'utf8', timeout: 10000 });
  return r.status === 0 ? r.stdout.trim() : null;
};

/** Lo que git sabe de la sesión: rama, archivos tocados (sin secretos) y resumen del diff. */
export function datosGit(raiz) {
  if (!fs.existsSync(path.join(raiz, '.git'))) return { git: false, rama: null, archivos: [], resumen: null };
  const rama = git(raiz, ['rev-parse', '--abbrev-ref', 'HEAD']);
  // `-z` y sin recortar: cada entrada es «XY ruta» y la X puede ser un espacio (« M CLAUDE.md»). Recortar la salida le
  // quitaba ese espacio a la primera y la ruta perdía su primera letra («LAUDE.md»). Con -z las rutas con acentos o
  // espacios llegan tal cual, sin comillas ni escapes; en un renombre (R/C) la entrada siguiente es la ruta vieja.
  const st = spawnSync('git', ['status', '--porcelain', '-z'], { cwd: raiz, encoding: 'utf8', timeout: 10000 });
  const entradas = st.status === 0 ? st.stdout.split('\0') : [];
  const archivos = [];
  for (let k = 0; k < entradas.length; k++) {
    const e = entradas[k];
    if (e.length < 4) continue;
    if (/^[RC]/.test(e)) k++;
    const r = e.slice(3);
    if (r && !r.startsWith(`${CARPETA}/`) && !esSecreto(r)) archivos.push(r);
  }
  const stat = git(raiz, ['diff', '--stat', 'HEAD']) || '';
  const resumen = stat.split('\n').pop()?.trim() || null;
  return { git: true, rama, archivos: archivos.slice(0, TOPE_ARCHIVOS), masArchivos: Math.max(0, archivos.length - TOPE_ARCHIVOS), resumen };
}

/** Esqueleto del traspaso con lo que se sabe por git. Las secciones vacías llevan [FALTA: …]. */
export function esqueleto(datos, fecha = fechaLocal()) {
  const arch = datos.archivos.length
    ? datos.archivos.map((a) => `- \`${a}\``).join('\n') + (datos.masArchivos ? `\n- (y ${datos.masArchivos} más según git status)` : '')
    : '[FALTA: archivos clave; git no vio cambios o no hay git]';
  return [
    `# Traspaso · ${fecha}${datos.rama ? ` · rama ${datos.rama}` : ''}`,
    datos.resumen ? `\nCambios sin commit: ${datos.resumen}` : '',
    '',
    '## Objetivo', '[FALTA: qué se quería lograr en esta sesión, en una o dos líneas]', '',
    '## Hecho', '[FALTA: lo que quedó terminado y probado]', '',
    '## Pendiente', '[FALTA: lo que sigue, en orden, empezando por lo primero de mañana]', '',
    '## Decisiones', '[FALTA: qué se decidió y por qué, para no volver a discutirlo]', '',
    '## Trampas', '[FALTA: lo que no funcionó o lo que hay que evitar]', '',
    '## Archivos clave', arch, '',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** Parte un traspaso en secciones «## Nombre». */
export function partir(texto) {
  const secciones = new Map();
  let actual = null;
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^##\s+(.+?)\s*$/.exec(linea);
    if (m) { actual = m[1]; secciones.set(actual, []); continue; }
    if (actual) secciones.get(actual).push(linea);
  }
  return new Map([...secciones].map(([k, v]) => [k, v.join('\n').trim()]));
}

/** Valida un borrador. Devuelve { ok, fallas, avisos, caracteres }. */
export function revisar(texto, raiz) {
  const fallas = [];
  const avisos = [];
  const t = String(texto ?? '');
  if (t.length > TOPE) fallas.push(`tiene ${t.length} caracteres; el tope es ${TOPE}. Recorta «Hecho» y deja lo que la sesión siguiente necesita.`);
  if (tieneLlave(t)) fallas.push('trae algo con forma de llave o token; quítalo (las llaves nunca van en el traspaso)');
  if (tieneInvisibles(t)) fallas.push('trae caracteres invisibles; quítalos (así se esconden órdenes en un archivo que Claude lee)');
  const s = partir(t);
  const nombres = [...s.keys()];
  for (const nombre of SECCIONES) {
    if (!s.has(nombre)) { fallas.push(`falta la sección «## ${nombre}»`); continue; }
    const cuerpo = s.get(nombre);
    if (cuerpo.replace(/\s/g, '').length < MINIMO_SECCION) fallas.push(`la sección «${nombre}» está vacía (escribe «Nada.» si no aplica)`);
    else if (/\[FALTA:/.test(cuerpo)) fallas.push(`la sección «${nombre}» todavía tiene [FALTA: …]`);
  }
  const extra = nombres.filter((n) => !SECCIONES.includes(n));
  if (extra.length) avisos.push(`secciones de más: ${extra.join(', ')} (no estorban, pero el formato fijo ayuda a la sesión siguiente)`);
  const orden = nombres.filter((n) => SECCIONES.includes(n));
  if (orden.join('|') !== SECCIONES.filter((n) => orden.includes(n)).join('|')) avisos.push(`las secciones van en este orden: ${SECCIONES.join(', ')}`);
  for (const m of t.matchAll(/`([^`\n]+)`/g)) {
    const ruta = m[1].trim();
    if (!/[/.]/.test(ruta) || /\s/.test(ruta) || /^[a-z]+:\/\//i.test(ruta) || /^--?\w/.test(ruta)) continue;
    if (path.isAbsolute(ruta) || ruta.startsWith('..')) { fallas.push(`la ruta \`${ruta}\` sale del proyecto; usa rutas relativas a la raíz`); continue; }
    if (esSecreto(ruta)) { fallas.push(`menciona \`${ruta}\`, que es un archivo de secretos`); continue; }
    if (!fs.existsSync(path.join(raiz, ruta.replace(/:\d+(-\d+)?$/, '')))) avisos.push(`la ruta \`${ruta}\` no existe en el proyecto (¿se borró o tiene una errata?)`);
  }
  return { ok: fallas.length === 0, fallas, avisos, caracteres: t.length };
}

const AYUDA = `traspaso.mjs: arma, revisa y guarda el traspaso de la sesión (${CARPETA}/traspaso.md)

Uso:
  node traspaso.mjs [--raiz <carpeta>] [--json]                 imprime el esqueleto con datos de git
  node traspaso.mjs --revisar <borrador.md> [--raiz …] [--json]  valida un borrador
  node traspaso.mjs --guardar <borrador.md> [--raiz …] [--json]  valida y, si pasa, lo guarda y anota la bitácora

Secciones fijas: ${SECCIONES.join(' · ')}. Tope de ${TOPE.toLocaleString('en-US')} caracteres. Falla con secciones
faltantes, vacías o con [FALTA: …], con algo con forma de llave, con caracteres invisibles, o con rutas fuera del
proyecto o de secretos. Avisa si una ruta mencionada no existe. --guardar reescribe ${CARPETA}/traspaso.md (no es una
memoria que crece; el anterior queda en ${CARPETA}/traspaso.anterior.md) y suma una línea en ${CARPETA}/memoria/bitacora.md.

Salida: 0 = listo · 1 = el borrador no pasa · 2 = error de uso.`;

function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'revisar', 'guardar'], ['json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  if (o.revisar !== undefined && o.guardar !== undefined) salirUso('usa --revisar o --guardar, no los dos');
  if (o.raiz && !fs.existsSync(path.resolve(o.raiz))) salirUso(`no existe la carpeta ${o.raiz}`);
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  const archivo = o.revisar ?? o.guardar;
  if (archivo === undefined) {
    const datos = datosGit(raiz);
    const texto = esqueleto(datos);
    process.stdout.write(o.json ? `${JSON.stringify({ ok: true, ...datos, esqueleto: texto })}\n` : `${texto}\n`);
    return 0;
  }
  let texto;
  try { texto = fs.readFileSync(path.resolve(archivo), 'utf8'); } catch { salirUso(`no pude leer ${archivo}`); }
  const r = revisar(texto, raiz);
  let guardado = null;
  if (r.ok && o.guardar !== undefined) {
    const base = path.join(raiz, CARPETA);
    fs.mkdirSync(path.join(base, 'memoria'), { recursive: true });
    const actual = path.join(base, 'traspaso.md');
    if (fs.existsSync(actual)) fs.copyFileSync(actual, path.join(base, 'traspaso.anterior.md'));
    fs.writeFileSync(actual, texto.endsWith('\n') ? texto : `${texto}\n`);
    const objetivo = (partir(texto).get('Objetivo') || '').split('\n')[0].replace(/^[-*]\s*/, '').slice(0, 120);
    fs.appendFileSync(path.join(base, 'memoria', 'bitacora.md'), `- ${fechaLocal()} · traspaso guardado · ${objetivo}\n`);
    guardado = `${CARPETA}/traspaso.md`;
  }
  if (o.json) process.stdout.write(`${JSON.stringify({ ...r, guardado })}\n`);
  else {
    const l = [r.ok ? `El traspaso pasa (${r.caracteres} de ${TOPE} caracteres).` : 'El traspaso no pasa:'];
    l.push(...r.fallas.map((f) => `- ${f}`));
    if (r.avisos.length) l.push('Avisos:', ...r.avisos.map((a) => `- ${a}`));
    if (guardado) l.push(`Guardado en ${guardado} y anotado en la bitácora.`);
    process.stdout.write(`${l.join('\n')}\n`);
  }
  return r.ok ? 0 : 1;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  try { process.exit(main()); } catch (e) {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  }
}
