#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// plan-de-prueba.mjs: arma la prueba antes/después de Token Architect en el proyecto de la persona: la misma tarea de
// solo lectura, sin el sistema (en un worktree limpio, donde .token-architect/ y CLAUDE.local.md no existen, y con los
// hooks del plugin apagados) y con el sistema, 3 corridas por variante. No corre nada: imprime los comandos exactos
// para que la persona los corra o los apruebe uno por uno (cada «claude -p» gasta tokens). Solo librería estándar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARPETA, VAR_APAGADO, encontrarRaiz, fechaLocal, leerArgs, salirUso, tieneInvisibles, tieneLlave } from './_base.mjs';

// 3 corridas por variante: con menos, una corrida rara mueve la mediana. Tope de 5 (criterio propio): cada corrida de
// más gasta tokens y, con una tarea chica y fija, se espera que mueva poco la lectura.
export const CORRIDAS = 3;
export const CORRIDAS_MAX = 5;
// La tarea va en una línea de 10 a 240 caracteres (el mismo formato que pide «empezar» para TAREA_DE_PRUEBA).
export const TAREA_MIN = 10;
export const TAREA_MAX = 240;
// Ruta absoluta del comparador: el plan se guarda y se corre desde la terminal, donde ${CLAUDE_SKILL_DIR} no existe
// (es una sustitución del texto de la skill, no una variable del shell).
export const COMPARADOR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'comparar-corridas.mjs');

const AYUDA = `plan-de-prueba.mjs: arma los comandos de la prueba antes/después (no corre nada)

Uso:
  node plan-de-prueba.mjs [--raiz <carpeta>] [--tarea "<tarea de solo lectura>"] [--corridas ${CORRIDAS}] [--lsp]
                          [--escribir] [--json]

La tarea sale de --tarea o de ${CARPETA}/mediciones/tarea.md. Variantes: «sin» (worktree limpio + ${VAR_APAGADO}=1) y
«con» (tu proyecto normal); con --lsp suma «con-sin-lsp» (--disallowedTools LSP), para separar lo que aporta el LSP.
Cada corrida usa --permission-mode plan (arranca en modo plan) y --output-format json, y guarda su resultado en
${CARPETA}/mediciones/corridas/<fecha>/. Con --escribir deja el plan en ${CARPETA}/mediciones/plan-<fecha>.md.

Salida: 0 = plan listo · 1 = falta la tarea o no cumple el formato · 2 = error de uso.`;

/** Lee la tarea de tarea.md: la primera línea con texto que no sea título ni comentario. */
export function tareaDeArchivo(raiz) {
  let texto;
  try { texto = fs.readFileSync(path.join(raiz, CARPETA, 'mediciones', 'tarea.md'), 'utf8'); } catch { return null; }
  for (const l of texto.split(/\r?\n/)) {
    const t = l.replace(/^\s*(?:[-*>]\s*)?/, '').replace(/^«|»$/g, '').trim();
    if (t && !t.startsWith('#') && !t.startsWith('<!--')) return t;
  }
  return null;
}

/** Revisa el formato de la tarea. Devuelve la lista de fallas. */
export function revisarTarea(t) {
  const f = [];
  if (typeof t !== 'string' || !t.trim()) return ['falta la tarea de prueba'];
  if (/[\r\n]/.test(t)) f.push('la tarea va en una sola línea');
  if (t.includes('---')) f.push('la tarea no puede llevar «---»');
  const n = t.trim().length;
  if (n < TAREA_MIN || n > TAREA_MAX) f.push(`la tarea tiene ${n} caracteres; va de ${TAREA_MIN} a ${TAREA_MAX}`);
  if (tieneLlave(t)) f.push('la tarea trae algo con forma de llave');
  if (tieneInvisibles(t)) f.push('la tarea trae caracteres invisibles');
  return f;
}

/** Comillas simples de shell POSIX: todo literal, sin expansiones. */
export const comillas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/** Arma el plan completo. Puro: no toca el disco. */
export function armarPlan({ raiz, tarea, corridas = CORRIDAS, lsp = false, fecha = fechaLocal(), hayGit = true, avisos = [] }) {
  const nombre = path.basename(raiz);
  const worktree = path.join(path.dirname(raiz), `${nombre}-sin-mapa`);
  const salida = path.join(raiz, CARPETA, 'mediciones', 'corridas', fecha);
  const base = `claude -p ${comillas(tarea.trim())} --permission-mode plan --output-format json`;
  const variantes = [];
  const pasos = [];
  if (hayGit) {
    pasos.push({ id: 'preparar', efecto: true, explicacion: 'Crea una copia de trabajo limpia junto a tu proyecto (sin .token-architect/ ni CLAUDE.local.md, porque git no copia lo ignorado).', comando: `git -C ${comillas(raiz)} worktree add --detach ${comillas(worktree)} HEAD` });
  }
  const agregar = (id, carpeta, prefijo, extra) => {
    const archivos = [];
    for (let i = 1; i <= corridas; i++) {
      const archivo = path.join(salida, `${id}-${i}.json`);
      archivos.push(archivo);
      pasos.push({ id: `${id}-${i}`, efecto: true, gasta: true, comando: `cd ${comillas(carpeta)} && ${prefijo}${base}${extra} > ${comillas(archivo)}` });
    }
    variantes.push({ id, archivos });
  };
  if (hayGit) agregar('sin', worktree, `${VAR_APAGADO}=1 `, '');
  agregar('con', raiz, '', '');
  if (lsp) agregar('con-sin-lsp', raiz, '', ' --disallowedTools LSP');
  const sin = variantes.find((v) => v.id === 'sin');
  const con = variantes.find((v) => v.id === 'con');
  const comparar = sin
    ? `node ${comillas(COMPARADOR)} --raiz ${comillas(raiz)} --sin ${comillas(sin.archivos.join(','))} --con ${comillas(con.archivos.join(','))} --escribir`
    : null;
  if (hayGit) pasos.push({ id: 'limpiar', efecto: true, explicacion: 'Al terminar, quita la copia de trabajo (lo hace la persona).', comando: `git -C ${comillas(raiz)} worktree remove ${comillas(worktree)}` });
  const todosAvisos = [...avisos];
  if (!hayGit) todosAvisos.push('[FALTA: variante «sin»: el proyecto no usa git; haz una copia de la carpeta sin .token-architect/ ni CLAUDE.local.md y corre ahí la tarea con TOKEN_ARCHITECT_APAGADO=1]');
  return { tarea: tarea.trim(), fecha, corridas, worktree: hayGit ? worktree : null, carpetaCorridas: salida, variantes, pasos, comparar, avisos: todosAvisos };
}

/** Avisos sobre cosas versionadas que hacen que la variante «sin» no quede limpia. */
export function avisosDeLimpieza(raiz) {
  const a = [];
  try {
    const claude = fs.readFileSync(path.join(raiz, 'CLAUDE.md'), 'utf8');
    if (claude.includes('token-architect:inicio')) a.push('Tu CLAUDE.md (versionado) trae la regla del mapa: en el worktree «sin» quítala a mano antes de correr, o la variante no queda limpia.');
  } catch { /* sin CLAUDE.md */ }
  if (fs.existsSync(path.join(raiz, '.claude', 'rules', 'token-architect.md'))) a.push('Hay .claude/rules/token-architect.md: si está versionado, también viaja al worktree «sin»; quítalo ahí antes de correr.');
  // Los subagentes y la regla de trabajo no están en el .gitignore: si se versionan, viajan al worktree «sin» y el
  // explorador lleva el bloque del mapa y el comando de donde. Se revisa con git ls-files (solo lee el índice de git).
  const versionados = archivosVersionados(raiz, VIAJAN_AL_WORKTREE);
  if (versionados.length) a.push(`Estos archivos están versionados y viajan al worktree «sin»: ${versionados.join(', ')}. Quítalos ahí (no en tu proyecto) antes de correr, o la variante «sin» queda sesgada.`);
  return a;
}

const VIAJAN_AL_WORKTREE = ['.claude/agents/explorador.md', '.claude/agents/podador.md', '.claude/rules/trabajo.md'];

/** Cuáles de esas rutas están en el índice de git. Sin git que responda, devuelve una lista vacía. */
export function archivosVersionados(raiz, rutas) {
  try {
    const salida = execFileSync('git', ['-C', raiz, 'ls-files', '--', ...rutas], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return salida.split('\n').map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function enTexto(p) {
  const l = [`# Prueba antes/después · ${p.fecha}`, '', `Tarea (solo lectura): «${p.tarea}»`, `Corridas por variante: ${p.corridas}. Cada una arranca en modo plan (--permission-mode plan) con una tarea de solo lectura.`, ''];
  l.push('Cada comando con «claude -p» gasta tokens de tu plan o de tu llave: córrelos tú o apruébalos uno por uno. Nunca en bucle ni en segundo plano.', '');
  for (const s of p.pasos) {
    l.push(`## ${s.id}${s.gasta ? ' (gasta tokens)' : ''}`);
    if (s.explicacion) l.push(s.explicacion);
    l.push('```bash', s.comando, '```', '');
  }
  if (p.comparar) l.push('## Comparar', '```bash', p.comparar, '```', '');
  if (p.avisos.length) l.push('## Avisos', ...p.avisos.map((a) => `- ${a}`), '');
  return l.join('\n');
}

function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'tarea', 'corridas'], ['lsp', 'escribir', 'json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  if (o.raiz && !fs.existsSync(path.resolve(o.raiz))) salirUso(`no existe la carpeta ${o.raiz}`);
  let corridas = CORRIDAS;
  if (o.corridas !== undefined) {
    corridas = Number(o.corridas);
    if (!Number.isInteger(corridas) || corridas < CORRIDAS || corridas > CORRIDAS_MAX) salirUso(`--corridas va de ${CORRIDAS} a ${CORRIDAS_MAX}`);
  }
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  const tarea = o.tarea ?? tareaDeArchivo(raiz);
  const fallas = revisarTarea(tarea);
  if (fallas.length) {
    const msg = `${fallas.join('; ')}. La tarea sale de --tarea o de ${CARPETA}/mediciones/tarea.md: una tarea real y chica, de solo lectura.`;
    process.stdout.write(o.json ? `${JSON.stringify({ ok: false, fallas })}\n` : `${msg}\n`);
    return 1;
  }
  const p = armarPlan({ raiz, tarea, corridas, lsp: Boolean(o.lsp), hayGit: fs.existsSync(path.join(raiz, '.git')), avisos: avisosDeLimpieza(raiz) });
  let escrito = null;
  if (o.escribir) {
    const carpeta = path.join(raiz, CARPETA, 'mediciones');
    fs.mkdirSync(p.carpetaCorridas, { recursive: true });
    escrito = path.join(carpeta, `plan-${p.fecha}.md`);
    fs.writeFileSync(escrito, `${enTexto(p)}\n`);
  }
  process.stdout.write(o.json ? `${JSON.stringify({ ok: true, ...p, escrito })}\n` : `${enTexto(p)}${escrito ? `\nGuardado en ${path.relative(raiz, escrito)}.\n` : ''}`);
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
