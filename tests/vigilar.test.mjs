// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// scripts/vigilar.mjs: el monitor solo corre con monitor encendido y perfil distinto de «estricto»; sin git no hace
// nada; reindexa lo que git ve cambiado; calla salvo cuando cambian muchos archivos de golpe; opciones raras salen 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { debeCorrer, unaVuelta, cambiadosSegunGit, AVISO_DESDE } from '../scripts/vigilar.mjs';
import { leerIndice } from '../scripts/reindexar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'scripts', 'vigilar.mjs');
const hayGit = spawnSync('git', ['--version']).status === 0;
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
function proyecto(permisos, git = true) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'vig-'));
  if (git) spawnSync('git', ['init', '-q'], { cwd: t });
  escribir(t, '.gitignore', '.token-architect/\n');
  escribir(t, '.token-architect/config.json', '{}');
  if (permisos) escribir(t, '.token-architect/permisos.json', JSON.stringify(permisos));
  escribir(t, '.token-architect/indice/archivos.tsv', '\n');
  return t;
}

test('--help sale 0; --intervalo inválido u opción rara salen 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help']).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--intervalo', '3']).status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--intervalo', 'x']).status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--rara']).status, 2);
});

test('debeCorrer: nunca en estricto, ni sin monitor, ni sin config, ni apagado', () => {
  assert.equal(debeCorrer(proyecto(null)), false);
  assert.equal(debeCorrer(proyecto({ perfil: 'estricto', monitor: 'sí' })), false);
  assert.equal(debeCorrer(proyecto({ perfil: 'normal', monitor: 'no' })), false);
  const t = proyecto({ perfil: 'suelto', monitor: 'sí' });
  assert.equal(debeCorrer(t), true);
  assert.equal(debeCorrer(t, { TOKEN_ARCHITECT_APAGADO: '1' }), false);
  fs.unlinkSync(path.join(t, '.token-architect/config.json'));
  assert.equal(debeCorrer(t), false);
});

test('apagado por perfil: sale 0 sin imprimir nada', () => {
  const t = proyecto({ perfil: 'estricto' });
  const r = spawnSync(process.execPath, [SCRIPT, '--raiz', t, '--una-vez'], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('sin índice de crear-buscadores no reindexa nada', { skip: !hayGit }, () => {
  const t = proyecto({ perfil: 'normal', monitor: 'sí' });
  fs.unlinkSync(path.join(t, '.token-architect/indice/archivos.tsv'));
  escribir(t, 'src/a.js', 'x');
  assert.equal(unaVuelta(t).reindexados, 0);
});

test('sin git no revisa nada', () => {
  const t = proyecto({ perfil: 'normal', monitor: 'sí' }, false);
  assert.equal(cambiadosSegunGit(t), null);
  assert.deepEqual(unaVuelta(t), { revisados: 0, reindexados: 0, aviso: null });
});

test('reindexa lo que git ve cambiado, sin secretos ni su carpeta, y calla con pocos cambios', { skip: !hayGit }, () => {
  const t = proyecto({ perfil: 'normal', monitor: 'sí' });
  escribir(t, 'src/a.js', 'function a() {}');
  escribir(t, '.env', 'X=1');
  const r = unaVuelta(t);
  assert.equal(r.reindexados, 2, JSON.stringify(r)); // .gitignore y src/a.js
  assert.equal(r.aviso, null);
  assert.ok(leerIndice(t).archivos.has('src/a.js'));
  assert.equal(leerIndice(t).archivos.has('.env'), false);
  assert.equal(unaVuelta(t).reindexados, 0, 'la segunda vuelta no repite');
  const salida = spawnSync(process.execPath, [SCRIPT, '--raiz', t, '--una-vez', '--json'], { encoding: 'utf8' });
  assert.equal(JSON.parse(salida.stdout).corre, true);
});

test(`avisa en una línea cuando cambian ${AVISO_DESDE} archivos o más de golpe`, { skip: !hayGit }, () => {
  const t = proyecto({ perfil: 'suelto', monitor: 'sí' });
  for (let i = 0; i < AVISO_DESDE; i++) escribir(t, `src/f${i}.js`, `function f${i}() {}`);
  const r = unaVuelta(t);
  assert.match(r.aviso, /cambiaron fuera de Claude/);
});

test('el manifiesto declara el monitor en experimental.monitors, sin campos de más y apuntando a vigilar.mjs', () => {
  const manifiesto = JSON.parse(fs.readFileSync(path.join(RAIZ, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(manifiesto.monitors, undefined, 'monitors va dentro de experimental, no arriba');
  const monitores = manifiesto.experimental?.monitors;
  assert.ok(Array.isArray(monitores) && monitores.length === 1, 'falta el monitor en experimental.monitors');
  const [m] = monitores;
  // Una llave de más dentro de la entrada impide que el plugin cargue: solo name, command, description y when.
  for (const k of Object.keys(m)) assert.ok(['name', 'command', 'description', 'when'].includes(k), `campo de más: ${k}`);
  for (const k of ['name', 'command', 'description']) assert.ok(typeof m[k] === 'string' && m[k].trim(), `falta ${k}`);
  assert.match(m.command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/vigilar\.mjs"$/);
  assert.ok(fs.existsSync(SCRIPT));
  // Sin proyecto de Token Architect (ni config ni monitor encendido) sale en silencio y rápido.
  const vacia = fs.mkdtempSync(path.join(os.tmpdir(), 'vig-vacia-'));
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: vacia, encoding: 'utf8', timeout: 10000 });
  fs.rmSync(vacia, { recursive: true, force: true });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});
