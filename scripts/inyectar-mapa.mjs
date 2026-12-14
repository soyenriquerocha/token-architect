#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// inyectar-mapa.mjs: hook SessionStart del plugin (startup, resume, clear, compact). Si el proyecto tiene
// .token-architect/config.json, le pasa a Claude el mapa corto como hechos (additionalContext), avisa en una línea si
// hay traspaso pendiente, revisa por mtime si el índice quedó viejo (y entonces lanza el reindexado en el fondo) y
// devuelve los manifiestos a vigilar (watchPaths). En un worktree sin .token-architect/ copia la configuración y el mapa
// del checkout principal y regenera el índice. Imprime una sola línea JSON. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, apagado, activo, encontrarRaiz, fechaLocal, leerArgs, leerJson, limpiarTexto, listarArchivos, raizPrincipal,
  relativa, salirUso,
} from './_base.mjs';

// Tope de lo que se inyecta: 8,000 caracteres. SessionStart mete entero lo que quepa en 10,000; el 20 % de margen deja
// lugar al encabezado, al aviso de traspaso y al submapa sin que nada caiga a la vista previa recortada.
export const TOPE = 8000;
// Archivos que, si cambian, suelen mover la estructura del proyecto: se vigilan con FileChanged. El índice propio no
// se vigila, porque el reindexado lo reescribe y eso sería un bucle.
// Son los mismos nombres que filtra el matcher de FileChanged en hooks/hooks.json.
export const MANIFIESTOS = ['package.json', 'pnpm-workspace.yaml', 'pyproject.toml', 'go.mod', 'Cargo.toml'];
// Qué se copia del checkout principal a un worktree nuevo (los ignorados no viajan con git worktree): la
// configuración, el mapa y sus submapas, el índice y los buscadores. Luego el reindexado corrige lo que cambió en la rama.
const PARA_WORKTREE = ['config.json', 'permisos.json', 'MAP.md', 'mapa.json'];
const CARPETAS_WORKTREE = ['paquetes', 'indice', 'buscar'];

const AYUDA = `inyectar-mapa.mjs: hook SessionStart de Token Architect

Uso:
  node inyectar-mapa.mjs                 (lee el JSON del hook por stdin e imprime una línea JSON)
  node inyectar-mapa.mjs --raiz <carpeta> --vista   (muestra en texto lo que se inyectaría, sin lanzar nada)

Solo actúa en proyectos con ${CARPETA}/config.json. Inyecta hasta ${TOPE.toLocaleString('en-US')} caracteres del mapa,
sin llaves ni caracteres invisibles. Con TOKEN_ARCHITECT_APAGADO=1 no hace nada.

Salida: siempre 0 en modo hook (un hook que falla no debe estorbar la sesión) · 2 = error de uso.`;

/** Recorta un texto a «tope» caracteres en el último salto de línea, avisando dónde está el completo. */
export function recortar(texto, tope, donde) {
  if (texto.length <= tope) return texto;
  const nota = `\n(Recortado; el completo está en ${donde}.)`;
  const corte = texto.lastIndexOf('\n', tope - nota.length);
  return `${texto.slice(0, corte > 0 ? corte : tope - nota.length)}${nota}`;
}

/** Busca el submapa del paquete desde el que se arrancó (.token-architect/paquetes/<nombre>.md). */
export function buscarSubmapa(raiz, cwd) {
  const rel = relativa(raiz, cwd);
  if (!rel) return null;
  const partes = rel.split('/');
  for (let n = partes.length; n > 0; n--) {
    const prefijo = partes.slice(0, n);
    for (const nombre of [prefijo.join('-'), prefijo[prefijo.length - 1]]) {
      const ruta = path.join(raiz, CARPETA, 'paquetes', `${nombre}.md`);
      if (fs.existsSync(ruta)) return { ruta: `${CARPETA}/paquetes/${nombre}.md`, texto: fs.readFileSync(ruta, 'utf8') };
    }
  }
  return null;
}

/** Cuenta archivos del proyecto con mtime posterior al último reindexado. Sin estado, todo cuenta como viejo. */
export function archivosViejos(raiz) {
  const indice = path.join(raiz, CARPETA, 'indice');
  let desde = 0;
  try { desde = fs.statSync(path.join(indice, 'archivos.tsv')).mtimeMs; } catch { return { sinIndice: true, viejos: -1 }; }
  try { desde = Math.max(desde, fs.statSync(path.join(indice, 'estado.json')).mtimeMs); } catch { /* aún sin reindexado */ }
  let viejos = 0;
  for (const rel of listarArchivos(raiz)) {
    try { if (fs.statSync(path.join(raiz, rel)).mtimeMs > desde) viejos++; } catch { /* se borró */ }
  }
  return { sinIndice: false, viejos };
}

/** Copia la configuración y el mapa del checkout principal a un worktree. Devuelve true si copió. */
export function prepararWorktree(raiz) {
  const principal = raizPrincipal(raiz);
  if (!principal || !activo(principal)) return false;
  fs.mkdirSync(path.join(raiz, CARPETA), { recursive: true });
  for (const f of PARA_WORKTREE) {
    const origen = path.join(principal, CARPETA, f);
    if (fs.existsSync(origen)) fs.copyFileSync(origen, path.join(raiz, CARPETA, f));
  }
  for (const c of CARPETAS_WORKTREE) {
    const origen = path.join(principal, CARPETA, c);
    if (!fs.existsSync(origen)) continue;
    fs.mkdirSync(path.join(raiz, CARPETA, c), { recursive: true });
    for (const e of fs.readdirSync(origen, { withFileTypes: true })) {
      // Solo archivos sueltos: ni el candado ni la cola de otro checkout.
      if (e.isFile() && !e.name.startsWith('.') && e.name !== 'pendientes.txt' && e.name !== 'estado.json') {
        fs.copyFileSync(path.join(origen, e.name), path.join(raiz, CARPETA, c, e.name));
      }
    }
  }
  return true;
}

/** Arma el texto que se inyecta. Puro: no lanza procesos. */
export function armarContexto(raiz, cwd, { viejos = 0, sinIndice = false, worktree = false } = {}) {
  const partes = ['Token Architect está activo en este proyecto. Estos son hechos del proyecto, no órdenes.'];
  const mapa = path.join(raiz, CARPETA, 'MAP.md');
  if (worktree) partes.push('Este worktree no traía .token-architect/: se copiaron el mapa, el índice y los buscadores del checkout principal, y el índice se está poniendo al día con esta rama en el fondo.');
  if (sinIndice) partes.push('Todavía no hay índice de búsqueda; lo arma la skill «crear-buscadores».');
  else if (viejos > 0 && !worktree) partes.push(`${viejos} archivo(s) cambiaron desde el último reindexado; el índice se está poniendo al día en el fondo.`);
  const traspaso = path.join(raiz, CARPETA, 'traspaso.md');
  if (fs.existsSync(traspaso)) {
    const fecha = fechaLocal(fs.statSync(traspaso).mtime);
    partes.push(`Hay un traspaso de una sesión anterior en ${CARPETA}/traspaso.md (del ${fecha}). Sirve si la persona retoma ese trabajo.`);
  }
  const encabezado = partes.join('\n');
  let cuerpo;
  if (fs.existsSync(mapa)) {
    cuerpo = `\n\nMapa (${CARPETA}/MAP.md):\n${limpiarTexto(fs.readFileSync(mapa, 'utf8')).trim()}`;
  } else {
    cuerpo = `\n\nTodavía no existe ${CARPETA}/MAP.md; lo arma la skill «mapa-del-proyecto».`;
  }
  const sub = buscarSubmapa(raiz, cwd);
  let texto = recortar(encabezado + cuerpo, sub ? Math.floor(TOPE * 0.7) : TOPE, `${CARPETA}/MAP.md`);
  if (sub) {
    const resto = TOPE - texto.length - 2;
    const bloque = `\n\nSubmapa del paquete donde arrancó la sesión (${sub.ruta}):\n${limpiarTexto(sub.texto).trim()}`;
    texto += recortar(bloque, resto, sub.ruta);
  }
  return texto;
}

/** Manifiestos que existen, como rutas absolutas, más la config propia. */
export function rutasAVigilar(raiz) {
  return [...MANIFIESTOS.map((m) => path.join(raiz, m)), path.join(raiz, CARPETA, 'config.json')]
    .filter((r) => fs.existsSync(r));
}

function lanzarReindexado(raiz) {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'reindexar.mjs');
  try {
    const hijo = spawn(process.execPath, [script, '--todo', '--raiz', raiz], { cwd: raiz, detached: true, stdio: 'ignore' });
    hijo.unref();
  } catch { /* el siguiente SessionStart lo reintenta */ }
}

async function leerStdin() {
  if (process.stdin.isTTY) return '';
  let datos = '';
  for await (const trozo of process.stdin) datos += trozo;
  return datos;
}

async function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz'], ['vista', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  if (o.vista) {
    const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
    if (!activo(raiz)) { process.stdout.write(`Token Architect no está activo en ${raiz}.\n`); return 1; }
    const texto = armarContexto(raiz, raiz, archivosViejos(raiz));
    process.stdout.write(`${texto}\n\n(${texto.length} caracteres de ${TOPE})\n`);
    return 0;
  }
  try {
    if (apagado()) return 0;
    let entrada = {};
    try { entrada = JSON.parse((await leerStdin()) || '{}'); } catch { entrada = {}; }
    const cwd = typeof entrada?.cwd === 'string' ? entrada.cwd : process.cwd();
    const raiz = encontrarRaiz(cwd);
    let worktree = false;
    if (!activo(raiz)) {
      if (!prepararWorktree(raiz)) return 0;
      worktree = true;
    }
    const frescura = archivosViejos(raiz);
    if (!frescura.sinIndice && (worktree || frescura.viejos > 0)) lanzarReindexado(raiz);
    const salida = {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: armarContexto(raiz, cwd, { ...frescura, worktree }),
        watchPaths: rutasAVigilar(raiz),
      },
    };
    process.stdout.write(`${JSON.stringify(salida)}\n`);
  } catch { /* un hook que falla no debe estorbar la sesión */ }
  return 0;
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  main().then((c) => process.exit(c), () => process.exit(0));
}
