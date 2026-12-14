// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// salida-corta/filtrar.mjs: corre sin shell, guarda la salida completa en .token-architect/salidas/, muestra errores
// con su stack trace completo y la cola bajo el tope, dice siempre si recortó, sale con el código del comando, tapa
// llaves y responde 127 a un comando que no existe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { elegirLineas, resumir, nombreSeguro, esError, TOPE } from '../skills/salida-corta/scripts/filtrar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'salida-corta', 'scripts', 'filtrar.mjs');
function proyecto() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'filt-'));
  fs.mkdirSync(path.join(t, '.token-architect'));
  return t;
}
const correr = (cwd, args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
const nodo = (codigo) => ['--', process.execPath, '-e', codigo];

test('--help sale 0; sin «--», sin comando, --tope fuera de rango u opción rara salen 2', () => {
  const t = proyecto();
  assert.equal(correr(t, ['--help']).status, 0);
  assert.equal(correr(t, ['npm']).status, 2);
  assert.equal(correr(t, ['--']).status, 2);
  assert.equal(correr(t, ['--tope', '10', '--', 'ls']).status, 2);
  assert.equal(correr(t, ['--rara', '--', 'ls']).status, 2);
});

test('una salida chica pasa completa, guarda el archivo y sale con el código del comando', () => {
  const t = proyecto();
  const r = correr(t, nodo('console.log("todo bien"); process.exit(0)'));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /\[Salida completa\.\]/);
  const archivos = fs.readdirSync(path.join(t, '.token-architect', 'salidas'));
  assert.equal(archivos.length, 1);
  assert.match(archivos[0], /^\d{4}-\d{2}-\d{2}-\d{6}-.+\.txt$/);
  const r3 = correr(t, nodo('process.exit(3)'));
  assert.equal(r3.status, 3);
});

test('una salida ruidosa se recorta bajo el tope, guarda todo y muestra el stack trace completo', () => {
  const t = proyecto();
  const codigo = `for (let i = 0; i < 3000; i++) console.log("ok " + i + " pasó la prueba");
console.log("Error: no se pudo cobrar");
console.log("    at cobrar (src/pagos.js:10:5)");
console.log("    at main (src/index.js:3:1)");
for (let i = 0; i < 50; i++) console.log("ok final " + i);
console.log("# fail 1"); process.exit(1)`;
  const r = correr(t, ['--json', ...nodo(codigo)]);
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.recortada, true);
  assert.ok(j.resumen.length <= TOPE, String(j.resumen.length));
  assert.match(j.resumen, /Error: no se pudo cobrar\n {4}at cobrar \(src\/pagos\.js:10:5\)\n {4}at main/);
  assert.match(j.resumen, /# fail 1/);
  assert.match(j.resumen, /Salida recortada/);
  const guardado = fs.readFileSync(path.join(t, j.archivo), 'utf8');
  assert.match(guardado, /ok 2999 pasó la prueba/);
});

test('stderr también se guarda y se revisa', () => {
  const t = proyecto();
  const r = correr(t, nodo('console.error("FAIL src/a.test.js"); process.exit(1)'));
  assert.match(r.stdout, /FAIL src\/a\.test\.js/);
});

test('las llaves se tapan en lo que se muestra y en lo que se guarda', () => {
  const t = proyecto();
  const llave = `sk-ant-${'x'.repeat(30)}`;
  const r = correr(t, ['--json', ...nodo(`console.log("Error: token ${llave}")`)]);
  const j = JSON.parse(r.stdout);
  assert.doesNotMatch(j.resumen, /sk-ant-/);
  assert.doesNotMatch(fs.readFileSync(path.join(t, j.archivo), 'utf8'), /sk-ant-/);
});

test('un comando que no existe responde 127 con un mensaje claro', () => {
  const t = proyecto();
  const r = correr(t, ['--', 'comando-que-no-existe-de-verdad-xyz']);
  assert.equal(r.status, 127);
  assert.match(r.stderr, /No encontré el comando/);
  // Con --json, el error también llega como JSON en stdout.
  const j = correr(t, ['--json', '--', 'comando-que-no-existe-de-verdad-xyz']);
  assert.equal(j.status, 127);
  const o = JSON.parse(j.stdout);
  assert.equal(o.ok, false);
  assert.equal(o.error, 'comando no encontrado');
  assert.equal(o.codigo, 127);
});

test('corre sin shell: los metacaracteres llegan como texto', () => {
  const t = proyecto();
  const r = correr(t, ['--', process.execPath, '-e', 'console.log(process.argv[1])', '$(echo hola); rm -rf x']);
  assert.match(r.stdout, /\$\(echo hola\); rm -rf x/);
});

test('dos corridas en el mismo segundo no se pisan', () => {
  const t = proyecto();
  correr(t, nodo('console.log(1)'));
  correr(t, nodo('console.log(2)'));
  assert.equal(fs.readdirSync(path.join(t, '.token-architect', 'salidas')).length, 2);
});

test('funciones: patrones de error, bloques, nombre seguro y resumen', () => {
  assert.equal(esError('not ok 3 - cobra'), true);
  assert.equal(esError('--- FAIL: TestCobro'), true);
  assert.equal(esError('src/a.ts(3,1): error TS2304: x'), true);
  assert.equal(esError('ok 3 - cobra'), false);
  const b = elegirLineas('a\nTraceback (most recent call last)\n  File "x.py", line 1\nValueError: x\nb\nc');
  assert.ok(b.lineas.some((l) => l.texto.startsWith('  File')));
  assert.equal(nombreSeguro(['/usr/bin/npm', 'run', 'test:unit']), 'npm-run-test-unit');
  assert.equal(nombreSeguro(['$$$']), 'comando');
  const res = resumir('uno\ndos', { ruta: 'r.txt', codigo: 0, comando: ['x'] });
  assert.equal(res.recortada, false);
});

test('revisión final: no pasa por el filtro comandos que abren llaves o vuelcan el entorno (y no guarda nada)', () => {
  const t = proyecto();
  fs.writeFileSync(path.join(t, '.env'), 'API_KEY=valor-de-prueba\n');
  for (const args of [['--', 'cat', '.env'], ['--', 'env'], ['--', 'printenv'], ['--', 'head', '-1', 'llaves/id_rsa']]) {
    const r = correr(t, args);
    assert.equal(r.status, 2, args.join(' '));
    assert.doesNotMatch(r.stdout + r.stderr, /valor-de-prueba/);
  }
  assert.ok(!fs.existsSync(path.join(t, '.token-architect', 'salidas')));
  // Un comando normal sigue pasando.
  assert.equal(correr(t, ['--', process.execPath, '-e', 'console.log(1)']).status, 0);
});
