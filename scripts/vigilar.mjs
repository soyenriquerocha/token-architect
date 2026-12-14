#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// vigilar.mjs: monitor opcional de Token Architect para lo que cambia fuera de Claude (otro editor, un pull, un cambio
// de rama). Solo corre si la persona lo encendió en «empezar» (monitor = «sí» en .token-architect/permisos.json) y
// nunca en el perfil «estricto»; si no, sale en silencio. Calla por defecto: lo que imprime un monitor le llega a
// Claude y cuesta tokens, así que solo avisa en una línea cuando cambió mucho de golpe. Usa git para saber qué cambió;
// sin git, o sin el índice que arma «crear-buscadores», no hace nada. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, apagado, activo, encontrarRaiz, esSecreto, leerArgs, leerPerfil, salirUso } from './_base.mjs';
import { hayIndice, indexable, leerIndice, reindexar } from './reindexar.mjs';

// Cada 60 s: lo que cambia fuera de Claude rara vez necesita estar en el índice antes de un minuto, y revisar más
// seguido solo gasta CPU.
export const INTERVALO_S = 60;
// Desde 50 archivos cambiados de golpe (cambio de rama, pull grande) se avisa una vez: el mapa puede haber quedado
// viejo y conviene regenerarlo. Debajo de eso basta con el índice.
export const AVISO_DESDE = 50;

const AYUDA = `vigilar.mjs: monitor opcional de Token Architect (lo que cambia fuera de Claude)

Uso:
  node vigilar.mjs [--raiz <carpeta>] [--intervalo <segundos>] [--una-vez] [--json]

Sale en silencio (0) si TOKEN_ARCHITECT_APAGADO=1, si el proyecto no tiene ${CARPETA}/config.json, si el perfil es
«estricto» o si el monitor no está encendido en ${CARPETA}/permisos.json. Intervalo por defecto: ${INTERVALO_S} s
(mínimo 10). Avisa en una línea solo cuando cambian ${AVISO_DESDE} archivos o más de golpe.

Salida: 0 = listo o apagado · 2 = error de uso.`;

/** Archivos que git ve modificados o nuevos (sin ignorados), filtrados. null si no hay git. */
export function cambiadosSegunGit(raiz) {
  if (!fs.existsSync(path.join(raiz, '.git'))) return null;
  const r = spawnSync('git', ['ls-files', '-z', '-m', '-o', '--exclude-standard'], { cwd: raiz, encoding: 'utf8', timeout: 15000 });
  if (r.status !== 0) return null;
  return [...new Set(r.stdout.split('\0').filter(Boolean))].filter((rel) => indexable(rel) && !esSecreto(rel));
}

/** Una vuelta: reindexa lo que git ve cambiado y cuyo mtime no coincide con el índice. Devuelve el resumen. */
export function unaVuelta(raiz) {
  const candidatos = cambiadosSegunGit(raiz);
  if (!candidatos) return { revisados: 0, reindexados: 0, aviso: null };
  if (!hayIndice(raiz)) return { revisados: 0, reindexados: 0, aviso: null };
  const indice = leerIndice(raiz);
  const cambiados = candidatos.filter((rel) => {
    const previo = indice.archivos.get(rel);
    try { return !previo || Math.round(fs.statSync(path.join(raiz, rel)).mtimeMs) !== previo[2]; } catch { return Boolean(previo); }
  });
  if (!cambiados.length) return { revisados: candidatos.length, reindexados: 0, aviso: null };
  reindexar({ raiz, archivos: cambiados });
  const aviso = cambiados.length >= AVISO_DESDE
    ? `Token Architect: ${cambiados.length} archivos cambiaron fuera de Claude; el índice ya está al día, y el mapa puede necesitar la skill «mapa-del-proyecto».`
    : null;
  return { revisados: candidatos.length, reindexados: cambiados.length, aviso };
}

/** ¿Debe correr el monitor en esta raíz? */
export function debeCorrer(raiz, env = process.env) {
  if (apagado(env) || !activo(raiz)) return false;
  const { perfil, monitor } = leerPerfil(raiz);
  return perfil !== 'estricto' && monitor;
}

async function main() {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'intervalo'], ['una-vez', 'json', 'help']);
  if (o.help) { process.stdout.write(`${AYUDA}\n`); return 0; }
  if (o._.length) salirUso(`argumento de más: ${o._[0]}`);
  let intervalo = INTERVALO_S;
  if (o.intervalo !== undefined) {
    intervalo = Number(o.intervalo);
    if (!Number.isInteger(intervalo) || intervalo < 10) salirUso('--intervalo va en segundos, entero, de 10 en adelante');
  }
  const raiz = encontrarRaiz(o.raiz ? path.resolve(o.raiz) : process.cwd());
  if (!debeCorrer(raiz)) {
    if (o.json) process.stdout.write('{"corre":false}\n');
    return 0;
  }
  if (o['una-vez']) {
    const r = unaVuelta(raiz);
    if (o.json) process.stdout.write(`${JSON.stringify({ corre: true, ...r })}\n`);
    else if (r.aviso) process.stdout.write(`${r.aviso}\n`);
    return 0;
  }
  for (;;) {
    try {
      if (!debeCorrer(raiz)) return 0;
      const r = unaVuelta(raiz);
      if (r.aviso) process.stdout.write(`${r.aviso}\n`);
    } catch { /* calla y reintenta en la siguiente vuelta */ }
    await new Promise((ok) => setTimeout(ok, intervalo * 1000));
  }
}

// Ruta real en los dos lados: si el plugin vive detrás de un enlace simbólico, el script no correría nunca, en silencio.
const esPrincipal = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (esPrincipal) {
  main().then((c) => process.exit(c), (e) => {
    process.stderr.write(`Error inesperado: ${e.message}\n`);
    process.exit(2);
  });
}
