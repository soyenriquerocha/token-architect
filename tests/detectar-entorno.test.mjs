// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// crear-buscadores/detectar-entorno.mjs: con un «ejecutar» de mentira se prueba que en macOS sin herramientas de
// Apple no se toca /usr/bin/python3, que en Windows se usa «py -3» y nunca «python3», que un stub que no imprime la
// suma no cuenta como Python, que Python viejo no sirve, y la recomendación de lenguaje (Python, Node, mixto, ninguno).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buscarPython, detectar } from '../skills/crear-buscadores/scripts/detectar-entorno.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'crear-buscadores', 'scripts', 'detectar-entorno.mjs');

// Simula una máquina: «respuestas» manda «comando args» → { status, stdout }. Anota todo lo que se intentó correr.
function maquina(respuestas) {
  const llamadas = [];
  const ejecutar = (cmd, args) => {
    const clave = [cmd, ...args].join(' ');
    llamadas.push(clave);
    for (const [patron, r] of Object.entries(respuestas)) if (clave.startsWith(patron)) return { stderr: '', ...r };
    return { status: null, stdout: '', stderr: '' };
  };
  return { ejecutar, llamadas };
}
const PY_OK = { status: 0, stdout: '42 3 12\n' };

function proyecto(archivos) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entorno-'));
  for (const [rel, c] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), c);
  }
  return dir;
}

test('--help sale 0; opción rara sale 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--rara'], { encoding: 'utf8' }).status, 2);
});

test('macOS sin herramientas de Apple: no prueba /usr/bin/python3 y, si es el primero del PATH, no cuenta Python', () => {
  // «python3» suelto (como lo escriben el mapa y la regla) correría /usr/bin/python3, aunque haya otro detrás.
  const m = maquina({
    'which -a python3': { status: 0, stdout: '/usr/bin/python3\n/opt/homebrew/bin/python3\n' },
    'xcode-select -p': { status: 2, stdout: '' },
    '/opt/homebrew/bin/python3 -I -c': PY_OK,
  });
  const p = buscarPython(m.ejecutar, 'darwin');
  assert.equal(p.ok, false);
  assert.ok(!m.llamadas.some((l) => l.startsWith('/usr/bin/python3')));
  assert.ok(!m.llamadas.some((l) => l.startsWith('/opt/homebrew/bin/python3')));
  assert.match(p.nota, /instalador/);
});

test('macOS: el Python de Homebrew primero en el PATH sí se usa; sin python3 en el PATH, no hay Python', () => {
  const m = maquina({ 'which -a python3': { status: 0, stdout: '/opt/homebrew/bin/python3\n/usr/bin/python3\n' }, '/opt/homebrew/bin/python3 -I -c': PY_OK });
  const p = buscarPython(m.ejecutar, 'darwin');
  assert.equal(p.ok, true);
  assert.equal(p.comando, '/opt/homebrew/bin/python3');
  const sin = buscarPython(maquina({ 'which -a python3': { status: 1, stdout: '' }, '/opt/homebrew/bin/python3 -I -c': PY_OK }).ejecutar, 'darwin');
  assert.equal(sin.ok, false);
  assert.match(sin.nota, /PATH/);
});

test('macOS con herramientas de Apple: /usr/bin/python3 sí se prueba', () => {
  const m = maquina({ 'which -a python3': { status: 0, stdout: '/usr/bin/python3\n' }, 'xcode-select -p': { status: 0, stdout: '/Library/Developer/CommandLineTools\n' }, '/usr/bin/python3 -I -c': PY_OK });
  assert.equal(buscarPython(m.ejecutar, 'darwin').comando, '/usr/bin/python3');
});

test('Windows: py -3 y luego python, nunca python3', () => {
  const m = maquina({ 'python -I -c': PY_OK });
  const p = buscarPython(m.ejecutar, 'win32');
  assert.equal(p.comando, 'python');
  assert.ok(m.llamadas.some((l) => l.startsWith('py -3 -I')));
  assert.ok(!m.llamadas.some((l) => l.startsWith('python3')));
});

test('un stub que responde 0 sin imprimir la suma no cuenta; Python 3.6 no sirve', () => {
  assert.equal(buscarPython(maquina({ 'python3 -I': { status: 0, stdout: '' } }).ejecutar, 'linux').ok, false);
  const viejo = buscarPython(maquina({ 'python3 -I': { status: 0, stdout: '42 3 6\n' } }).ejecutar, 'linux');
  assert.equal(viejo.ok, false);
  assert.match(viejo.nota, /3\.8/);
});

test('recomendación: Python, Node, mixto por peso y ninguno', () => {
  const todo = { 'node -e': { status: 0, stdout: '42 v22.0.0' }, 'python3 -I': PY_OK, 'git --version': { status: 0, stdout: 'git' } };
  const py = detectar(proyecto({ 'a.py': '', 'b.py': '' }), { ejecutar: maquina(todo).ejecutar, plataforma: 'linux' });
  assert.equal(py.recomendacion.lenguaje, 'python');
  const js = detectar(proyecto({ 'a.ts': '' }), { ejecutar: maquina(todo).ejecutar, plataforma: 'linux' });
  assert.equal(js.recomendacion.lenguaje, 'node');
  const mixto = detectar(proyecto({ 'a.py': '', 'b.py': '', 'c.js': '' }), { ejecutar: maquina(todo).ejecutar, plataforma: 'linux' });
  assert.equal(mixto.recomendacion.lenguaje, 'python');
  assert.match(mixto.recomendacion.motivo, /mixto/);
  // Proyecto Python sin Python que corra: cae a Node y lo dice.
  const sinPy = detectar(proyecto({ 'a.py': '' }), { ejecutar: maquina({ 'node -e': todo['node -e'] }).ejecutar, plataforma: 'linux' });
  assert.equal(sinPy.recomendacion.lenguaje, 'node');
  assert.match(sinPy.recomendacion.motivo, /no corre/);
  // Sin ningún intérprete: ok false y lenguaje null.
  const nada = detectar(proyecto({ 'a.py': '' }), { ejecutar: maquina({}).ejecutar, plataforma: 'linux' });
  assert.equal(nada.ok, false);
  assert.equal(nada.recomendacion.lenguaje, null);
  // rg del sistema y ctags que no es Universal.
  assert.equal(py.rg.ok, false);
  const bsd = detectar(proyecto({ 'a.py': '' }), { ejecutar: maquina({ ...todo, 'ctags --version': { status: 0, stdout: 'ctags BSD' } }).ejecutar, plataforma: 'linux' });
  assert.equal(bsd.ctags.ok, false);
});

test('en esta máquina corre al menos Node y sale 0', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--raiz', proyecto({ 'a.js': '' }), '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.equal(JSON.parse(r.stdout).node.ok, true);
});
