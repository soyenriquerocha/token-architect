// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// revisar-lsp/revisar-lsp.mjs: con un «which» de mentira se prueba «listo», «falta el binario» con su comando,
// «revisar» donde no se conoce el binario y «sin plugin oficial» con .lsp.json de ejemplo; JS y TS van en una fila;
// --escribir deja lsp.json por lenguaje. Nunca instala nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { revisar, OFICIALES } from '../skills/revisar-lsp/scripts/revisar-lsp.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'revisar-lsp', 'scripts', 'revisar-lsp.mjs');

function proyecto(archivos) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lsp-'));
  for (const rel of archivos) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), '');
  }
  return dir;
}
const conBinarios = (lista) => (cmd, args) => ({ status: (cmd === 'which' || cmd === 'where') && lista.includes(args[0]) ? 0 : 1 });

test('--help 0; opción rara 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--nada'], { encoding: 'utf8' }).status, 2);
});

test('estados por lenguaje', () => {
  const dir = proyecto(['a.ts', 'b.js', 'c.py', 'd.go', 'e.rb', 'f.dart']);
  const r = revisar(dir, { ejecutar: conBinarios(['typescript-language-server', 'pyright-langserver']), plataforma: 'linux' });
  const por = Object.fromEntries(r.lenguajes.map((f) => [f.lenguaje, f]));
  assert.equal(por['typescript+javascript']?.estado ?? por['javascript+typescript']?.estado, 'listo');
  assert.equal(por.python.estado, 'listo');
  assert.equal(por.python.binario, 'pyright-langserver');
  assert.equal(por.go.estado, 'falta-binario');
  // Solo TypeScript trae comando en la documentación oficial; los demás mandan al README de su plugin.
  assert.equal(por.go.comando, null);
  assert.match(por.go.nota, /README del gopls-lsp/);
  assert.equal(OFICIALES.typescript.instalar, 'npm install -g typescript-language-server typescript');
  for (const [k, of] of Object.entries(OFICIALES)) if (k !== 'typescript') assert.equal(of.instalar, null, k);
  assert.equal(por.ruby.estado, 'falta-binario');
  assert.equal(por.ruby.binario, 'ruby-lsp');
  assert.equal(por.dart.estado, 'sin-plugin');
  assert.equal(r.ok, false);
  assert.ok(r.ejemplo_lsp_json['dart-ejemplo'].extensionToLanguage['.dart']);
  assert.ok(r.sin_indice_de_simbolos.includes('python'));
});

test('Windows usa «where»', () => {
  const vistos = [];
  revisar(proyecto(['a.go']), { ejecutar: (c, a) => { vistos.push(c); return { status: 1 }; }, plataforma: 'win32' });
  assert.deepEqual([...new Set(vistos)], ['where']);
});

test('--escribir deja lsp.json con una fila por lenguaje', () => {
  const dir = proyecto(['a.ts', 'b.js']);
  const r = spawnSync(process.execPath, [SCRIPT, '--raiz', dir, '--escribir', '--json'], { encoding: 'utf8' });
  assert.ok([0, 1].includes(r.status), r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(dir, '.token-architect', 'lsp.json'), 'utf8'));
  assert.deepEqual(j.lenguajes.map((l) => l.lenguaje).sort(), ['javascript', 'typescript']);
});

test('proyecto sin código: nada pendiente, sale 0', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--raiz', proyecto(['notas.md'])], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no hace falta LSP/);
});
