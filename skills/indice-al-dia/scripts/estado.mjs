#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// estado.mjs: dice si el motor de fondo de Token Architect está vivo y si el índice está al día: hooks del plugin
// registrados, último reindexado, archivos que cambiaron después, candado colgado, cola pendiente, tamaño del mapa,
// perfil y monitor. Solo lee; no escribe nada. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARPETA, activo, encontrarRaiz, leerArgs, leerJson, leerPerfil, listarArchivos, salirUso } from './_base.mjs';

// Mismo umbral que reindexar.mjs: un candado de más de 60 s es de un proceso que murió.
export const CANDADO_VIEJO_MS = 60000;
// El mapa se inyecta hasta 8,000 caracteres; SessionStart corta a la vista previa arriba de 10,000.
export const TOPE_MAPA = 8000;
export const TOPE_SESSIONSTART = 10000;
// Cuántas rutas viejas se muestran como ejemplo: las mismas 8 del resto de las respuestas cortas del plugin.
const MUESTRA = 8;

const AYUDA = `estado.mjs: ¿el índice de Token Architect está al día y el motor de fondo corre?

Uso:
  node estado.mjs [--raiz <carpeta>] [--plugin <carpeta del plugin>] [--json]

Revisa: ${CARPETA}/config.json, hooks del plugin (SessionStart, PostToolUse, FileChanged), último reindexado,
archivos con cambios posteriores al índice, candado colgado (más de ${CANDADO_VIEJO_MS / 1000} s), cola pendiente,
tamaño de ${CARPETA}/MAP.md (tope ${TOPE_MAPA.toLocaleString('en-US')}), traspaso, perfil y monitor. No escribe nada.

Salida: 0 = al día · 1 = índice viejo, incompleto, sin índice, candado colgado o Token Architect no activo ·
2 = error de uso.`;

/** Lee hooks.json del plugin y dice qué eventos del motor están registrados. */
export function revisarHooks(carpetaPlugin) {
  const datos = leerJson(path.join(carpetaPlugin, 'hooks', 'hooks.json'));
  if (!datos) return { plugin: false, eventos: {} };
  const hooks = datos.hooks && typeof datos.hooks === 'object' ? datos.hooks : {};
  const usa = (evento, script) => (Array.isArray(hooks[evento]) ? hooks[evento] : [])
    .some((g) => (Array.isArray(g?.hooks) ? g.hooks : []).some((h) => String(h?.command ?? '').includes(script)));
  return {
    plugin: true,
    eventos: {
      SessionStart: usa('SessionStart', 'inyectar-mapa.mjs'),
      PostToolUse: usa('PostToolUse', 'reindexar.mjs'),
      FileChanged: usa('FileChanged', 'reindexar.mjs'),
    },
  };
}

/** Arma el reporte de estado. «ahora» se puede fijar en pruebas. */
export function revisarEstado(raiz, carpetaPlugin, ahora = Date.now()) {
  const r = {
    raiz, activo: activo(raiz), ...leerPerfil(raiz), hooks: revisarHooks(carpetaPlugin),
    indice: null, viejos: 0, muestraViejos: [], candadoColgado: false, cola: 0, mapa: null, traspaso: false,
    problemas: [], ok: false,
  };
  if (!r.activo) {
    r.problemas.push(`Token Architect no está activo aquí (falta ${CARPETA}/config.json): corre la skill «empezar».`);
    return r;
  }
  const base = path.join(raiz, CARPETA);
  const estado = leerJson(path.join(base, 'indice', 'estado.json')) ?? {};
  const meta = leerJson(path.join(base, 'indice', 'meta.json')) ?? {};
  let desde = null;
  try { desde = fs.statSync(path.join(base, 'indice', 'archivos.tsv')).mtimeMs; } catch { /* sin índice */ }
  if (desde !== null) {
    try { desde = Math.max(desde, fs.statSync(path.join(base, 'indice', 'estado.json')).mtimeMs); } catch { /* sin reindexado todavía */ }
  }
  if (desde === null) {
    r.problemas.push('Todavía no hay índice (falta .token-architect/indice/archivos.tsv): lo arma la skill «crear-buscadores».');
  } else {
    r.indice = { ultimo: estado.ultimo ?? meta.fecha ?? null, total: estado.total ?? meta.archivos ?? null, incompleto: Boolean(estado.incompleto), faltan: estado.faltan ?? 0 };
    if (r.indice.incompleto) r.problemas.push(`El último reindexado se cortó por tiempo; quedan ${r.indice.faltan} en la cola.`);
    for (const rel of listarArchivos(raiz)) {
      try {
        if (fs.statSync(path.join(raiz, rel)).mtimeMs > desde) {
          r.viejos++;
          if (r.muestraViejos.length < MUESTRA) r.muestraViejos.push(rel);
        }
      } catch { /* se borró */ }
    }
    if (r.viejos) r.problemas.push(`${r.viejos} archivo(s) cambiaron después del último reindexado.`);
  }
  try {
    const st = fs.statSync(path.join(base, '.candado'));
    r.candadoColgado = ahora - st.mtimeMs > CANDADO_VIEJO_MS;
    if (r.candadoColgado) r.problemas.push(`Hay un candado colgado en ${CARPETA}/.candado (un reindexado que murió).`);
  } catch { /* sin candado */ }
  try {
    r.cola = new Set(fs.readFileSync(path.join(base, 'indice', 'pendientes.txt'), 'utf8').split('\n').filter(Boolean)).size;
  } catch { /* sin cola */ }
  try {
    const caracteres = fs.readFileSync(path.join(base, 'MAP.md'), 'utf8').length;
    r.mapa = { caracteres, cabe: caracteres <= TOPE_MAPA, recortado: caracteres > TOPE_SESSIONSTART };
    if (!r.mapa.cabe) r.problemas.push(`MAP.md tiene ${caracteres} caracteres; se inyectan ${TOPE_MAPA} y el resto queda fuera.`);
  } catch {
    r.problemas.push(`Falta ${CARPETA}/MAP.md: lo arma la skill «mapa-del-proyecto».`);
  }
  r.traspaso = fs.existsSync(path.join(base, 'traspaso.md'));
  if (!r.hooks.plugin) {
    r.avisoPlugin = 'No encontré hooks.json del plugin: si usas las skills exportadas sin el plugin, el motor de fondo no corre.';
  } else {
    const faltan = Object.entries(r.hooks.eventos).filter(([, v]) => !v).map(([k]) => k);
    if (faltan.length) r.avisoPlugin = `El hooks.json del plugin no registra: ${faltan.join(', ')}.`;
  }
  r.ok = r.problemas.length === 0;
  return r;
}

function texto(r) {
  const l = [`Estado de Token Architect en ${r.raiz}`];
  l.push(`Activo: ${r.activo ? 'sí' : 'no'} · perfil «${r.perfil}» · monitor ${r.monitor ? 'encendido' : 'apagado'}`);
  if (r.indice) l.push(`Último reindexado: ${r.indice.ultimo ?? 'sin fecha'} · ${r.indice.total ?? '?'} archivos en el índice`);
  if (r.viejos) l.push(`Archivos más nuevos que el índice: ${r.viejos} (por ejemplo: ${r.muestraViejos.join(', ')})`);
  if (r.cola) l.push(`En la cola: ${r.cola}`);
  if (r.mapa) l.push(`MAP.md: ${r.mapa.caracteres} caracteres (tope ${TOPE_MAPA})`);
  if (r.traspaso) l.push(`Hay traspaso en ${CARPETA}/traspaso.md`);
  if (r.hooks.plugin) l.push(`Hooks del plugin: ${Object.entries(r.hooks.eventos).map(([k, v]) => `${k} ${v ? 'sí' : 'no'}`).join(' · ')}`);
  if (r.avisoPlugin) l.push(`Aviso: ${r.avisoPlugin}`);
  l.push(r.ok ? 'Todo al día.' : `Por revisar:\n${r.problemas.map((p) => `- ${p}`).join('\n')}`);
  return l.join('\n');
}

function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'plugin'], ['json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  if (o.raiz && !fs.existsSync(path.resolve(o.raiz))) salirUso(`no existe la carpeta ${o.raiz}`);
  // La skill vive en <plugin>/skills/indice-al-dia/scripts/: el plugin está tres carpetas arriba.
  const plugin = o.plugin ? path.resolve(o.plugin) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const r = revisarEstado(raiz, plugin);
  process.stdout.write(o.json ? `${JSON.stringify(r)}\n` : `${texto(r)}\n`);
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
