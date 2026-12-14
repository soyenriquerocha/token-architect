// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// indice-al-dia/estado.mjs: sale 0 con todo al día y 1 con índice viejo, incompleto, sin índice, candado colgado o
// sin Token Architect; lee los hooks del plugin; avisa de un mapa que no cabe; no escribe nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { revisarEstado, revisarHooks, CANDADO_VIEJO_MS } from '../skills/indice-al-dia/scripts/estado.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'indice-al-dia', 'scripts', 'estado.mjs');
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
const enElFuturo = (abs) => { const f = Date.now() / 1000 + 120; fs.utimesSync(abs, f, f); };
function plugin(eventos = ['SessionStart', 'PostToolUse', 'FileChanged']) {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'plug-'));
  const hooks = {};
  if (eventos.includes('SessionStart')) hooks.SessionStart = [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/inyectar-mapa.mjs"' }] }];
  if (eventos.includes('PostToolUse')) hooks.PostToolUse = [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs" --hook', async: true }] }];
  if (eventos.includes('FileChanged')) hooks.FileChanged = [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs" --hook' }] }];
  escribir(p, 'hooks/hooks.json', JSON.stringify({ hooks }));
  return p;
}
function proyecto() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'est-'));
  escribir(t, 'src/a.js', 'function a() {}');
  escribir(t, '.token-architect/config.json', '{}');
  escribir(t, '.token-architect/MAP.md', '# Mapa');
  escribir(t, '.token-architect/indice/archivos.tsv', 'src/a.js\tjavascript\t15\t1\n');
  escribir(t, '.token-architect/indice/estado.json', JSON.stringify({ ultimo: '2026-12-14T10:00:00.000Z', total: 1, incompleto: false }));
  enElFuturo(path.join(t, '.token-architect/indice/archivos.tsv'));
  enElFuturo(path.join(t, '.token-architect/indice/estado.json'));
  return t;
}
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('--help sale 0; opción rara o carpeta que no existe salen 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--raiz', '/no/existe/de/verdad']).status, 2);
});

test('todo al día: sale 0 y reporta los tres hooks', () => {
  const t = proyecto();
  const r = correr(['--raiz', t, '--plugin', plugin(), '--json']);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.hooks.eventos, { SessionStart: true, PostToolUse: true, FileChanged: true });
  assert.equal(j.perfil, 'estricto');
  assert.equal(j.avisoPlugin, undefined);
});

test('un archivo más nuevo que el índice deja el estado en 1 y lo nombra', () => {
  const t = proyecto();
  escribir(t, 'src/nuevo.js', 'x');
  enElFuturo(path.join(t, 'src/nuevo.js'));
  const f = Date.now() / 1000 + 300;
  fs.utimesSync(path.join(t, 'src/nuevo.js'), f, f);
  const r = revisarEstado(t, plugin());
  assert.equal(r.ok, false);
  assert.equal(r.viejos, 1);
  assert.deepEqual(r.muestraViejos, ['src/nuevo.js']);
});

test('sin índice, incompleto, candado colgado o sin config: no está al día', () => {
  const sinIndice = proyecto();
  fs.unlinkSync(path.join(sinIndice, '.token-architect/indice/archivos.tsv'));
  assert.match(revisarEstado(sinIndice, plugin()).problemas.join(' '), /no hay índice.*crear-buscadores/);
  const sinReindexado = proyecto();
  fs.unlinkSync(path.join(sinReindexado, '.token-architect/indice/estado.json'));
  assert.equal(revisarEstado(sinReindexado, plugin()).ok, true, 'recién generado por crear-buscadores también está al día');
  const incompleto = proyecto();
  escribir(incompleto, '.token-architect/indice/estado.json', JSON.stringify({ incompleto: true, faltan: 4 }));
  enElFuturo(path.join(incompleto, '.token-architect/indice/estado.json'));
  assert.match(revisarEstado(incompleto, plugin()).problemas.join(' '), /quedan 4/);
  const candado = proyecto();
  escribir(candado, '.token-architect/.candado', '{}');
  const viejo = (Date.now() - CANDADO_VIEJO_MS - 10000) / 1000;
  fs.utimesSync(path.join(candado, '.token-architect/.candado'), viejo, viejo);
  assert.equal(revisarEstado(candado, plugin()).candadoColgado, true);
  const nada = fs.mkdtempSync(path.join(os.tmpdir(), 'est-'));
  const r = correr(['--raiz', nada, '--plugin', plugin()]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /no está activo/);
});

test('un mapa de más de 8,000 caracteres se marca; sin MAP.md se pide', () => {
  const t = proyecto();
  escribir(t, '.token-architect/MAP.md', 'x'.repeat(9000));
  enElFuturo(path.join(t, '.token-architect/indice/estado.json'));
  const r = revisarEstado(t, plugin());
  assert.equal(r.mapa.cabe, false);
  fs.unlinkSync(path.join(t, '.token-architect/MAP.md'));
  assert.match(revisarEstado(t, plugin()).problemas.join(' '), /mapa-del-proyecto/);
});

test('hooks: sin hooks.json avisa que el motor no corre; con uno incompleto nombra lo que falta', () => {
  const vacio = fs.mkdtempSync(path.join(os.tmpdir(), 'plug-'));
  assert.deepEqual(revisarHooks(vacio), { plugin: false, eventos: {} });
  assert.match(revisarEstado(proyecto(), vacio).avisoPlugin, /el motor de fondo no corre/);
  assert.match(revisarEstado(proyecto(), plugin(['SessionStart'])).avisoPlugin, /PostToolUse, FileChanged/);
  const roto = fs.mkdtempSync(path.join(os.tmpdir(), 'plug-'));
  escribir(roto, 'hooks/hooks.json', '{"hooks": {"SessionStart": "no es lista"}}');
  assert.equal(revisarHooks(roto).eventos.SessionStart, false);
});

test('no escribe nada en el proyecto', () => {
  const t = proyecto();
  const antes = fs.readdirSync(path.join(t, '.token-architect'), { recursive: true }).sort();
  correr(['--raiz', t, '--plugin', plugin()]);
  assert.deepEqual(fs.readdirSync(path.join(t, '.token-architect'), { recursive: true }).sort(), antes);
});
