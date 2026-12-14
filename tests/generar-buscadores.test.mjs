// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// crear-buscadores/generar-buscadores.mjs y las plantillas: genera donde y texto (y simbolo desde 300 archivos y sin
// LSP), escribe el índice sin contenido, los buscadores devuelven a lo más 8 líneas de 160 caracteres, respetan NO
// ABRIR y .env, anotan uso.jsonl sin la consulta, y las plantillas no abren red. Python solo si corre en la máquina.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planear, simbolosPropios } from '../skills/crear-buscadores/scripts/generar-buscadores.mjs';
import { detectar } from '../skills/crear-buscadores/scripts/detectar-entorno.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'crear-buscadores', 'scripts', 'generar-buscadores.mjs');
const PLANTILLAS = path.join(RAIZ, 'skills', 'crear-buscadores', 'plantillas');
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

function proyecto(extra = {}, { mapa = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buscadores-'));
  const archivos = {
    'src/pagos/cobro.js': 'export function cobrarTarjeta() {\n  return "pago de prueba";\n}\n',
    'src/pagos/webhook.js': 'export const validarFirma = (x) => x;\n',
    'src/auth/sesion.js': 'export class Sesion {}\n',
    'dist/pagos.js': 'pago de prueba en dist\n',
    '.env': 'ZZ_SECRETO=pago de prueba\n',
    'README.md': '# Proyecto\n',
    ...extra,
  };
  for (const [rel, c] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), c);
  }
  spawnSync('git', ['init', '-q'], { cwd: dir });
  if (mapa) {
    fs.mkdirSync(path.join(dir, '.token-architect'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.token-architect', 'mapa.json'), JSON.stringify({
      escala: 'chico',
      temas: [{ tema: 'cobros', ruta: 'src/pagos/', archivos: 2 }],
      no_abrir: [{ ruta: 'dist/', carpeta: true, modo: 'nunca', motivo: 'generado' }],
    }));
  }
  return dir;
}
const buscar = (dir, archivo, consulta, cmd = [process.execPath]) => spawnSync(cmd[0], [...cmd.slice(1), path.join(dir, '.token-architect', 'buscar', archivo), ...consulta], { encoding: 'utf8', cwd: dir });

test('--help 0; --lenguaje raro 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--lenguaje', 'ruby']).status, 2);
});

test('las plantillas no abren red ni guardan la consulta', () => {
  for (const n of ['buscar.mjs.tpl', 'buscar.py.tpl']) {
    const t = fs.readFileSync(path.join(PLANTILLAS, n), 'utf8');
    assert.doesNotMatch(t, /https?:\/\/|\bfetch\(|urllib|http\.client|\brequests\.|node:https?|\bsocket\b/, n);
    assert.match(t, /__MODO__/);
  }
});

test('sin --escribir solo planea y no crea nada', () => {
  const dir = proyecto();
  const r = correr(['--raiz', dir, '--lenguaje', 'node', '--json']);
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(JSON.parse(r.stdout).buscadores, ['donde', 'texto']);
  assert.ok(!fs.existsSync(path.join(dir, '.token-architect', 'buscar')));
});

test('Node: genera, pasa el humo y los buscadores respetan NO ABRIR y .env', () => {
  const dir = proyecto();
  const r = correr(['--raiz', dir, '--lenguaje', 'node', '--escribir', '--json']);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.ok(j.humo.every((h) => h.ok));
  const indice = fs.readFileSync(path.join(dir, '.token-architect', 'indice', 'archivos.tsv'), 'utf8');
  assert.ok(!indice.includes('dist/') && !indice.includes('.env'));
  assert.ok(!indice.includes('return'), 'el índice no lleva contenido');
  const d = buscar(dir, 'donde.mjs', ['cobros']);
  assert.equal(d.status, 0, d.stderr);
  assert.match(d.stdout, /^src\/pagos\/(cobro|webhook)\.js:1 — tema «cobros»/m);
  const t = buscar(dir, 'texto.mjs', ['pago de prueba']);
  assert.equal(t.status, 0);
  assert.match(t.stdout, /src\/pagos\/cobro\.js:2/);
  assert.doesNotMatch(t.stdout, /dist\/|\.env/);
  for (const l of t.stdout.trim().split('\n')) assert.ok(l.length <= 160);
  const nada = buscar(dir, 'texto.mjs', ['zzz-no-existe-zzz']);
  assert.equal(nada.status, 1);
  assert.equal(buscar(dir, 'donde.mjs', []).status, 2);
  const uso = fs.readFileSync(path.join(dir, '.token-architect', 'uso.jsonl'), 'utf8');
  assert.ok(!uso.includes('cobros') && !uso.includes('pago de prueba'));
  assert.equal(uso.trim().split('\n').length, 3);
});

test('a lo más 8 resultados y aviso de cuántos más', () => {
  const muchos = Object.fromEntries([...Array(12)].map((_, i) => [`src/zona/archivo${i}.js`, 'marca-comun\n']));
  const dir = proyecto(muchos);
  assert.equal(correr(['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  const t = buscar(dir, 'texto.mjs', ['marca-comun']);
  const lineas = t.stdout.trim().split('\n');
  assert.equal(lineas.length, 9);
  assert.match(lineas[8], /… y 4 más/);
});

test('simbolo: solo desde 300 archivos y sin LSP listo; índice propio encuentra la definición', () => {
  const muchos = Object.fromEntries([...Array(300)].map((_, i) => [`lib/m${i}.ts`, `export function util${i}() {}\n`]));
  const dir = proyecto(muchos, { mapa: false });
  const plan = planear(dir, { lenguaje: 'node' });
  assert.equal(plan.escala, 'mediano');
  assert.ok(plan.buscadores.includes('simbolo'));
  fs.mkdirSync(path.join(dir, '.token-architect'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.token-architect', 'lsp.json'), JSON.stringify({ lenguajes: [{ lenguaje: 'typescript', estado: 'listo' }, { lenguaje: 'javascript', estado: 'listo' }] }));
  assert.ok(!planear(dir, { lenguaje: 'node' }).buscadores.includes('simbolo'));
  fs.rmSync(path.join(dir, '.token-architect', 'lsp.json'));
  assert.equal(correr(['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  // meta.json guarda de qué lenguajes sale el índice de símbolos: reindexar.mjs lo lee para mantenerlo al día.
  const meta = JSON.parse(fs.readFileSync(path.join(dir, '.token-architect', 'indice', 'meta.json'), 'utf8'));
  assert.ok(Array.isArray(meta.simbolos_para) && meta.simbolos_para.includes('typescript'), JSON.stringify(meta));
  const s = buscar(dir, 'simbolo.mjs', ['cobrarTarjeta']);
  assert.equal(s.status, 0, s.stdout);
  assert.match(s.stdout, /^src\/pagos\/cobro\.js:1 — function cobrarTarjeta/m);
  const f = simbolosPropios(dir, ['src/auth/sesion.js']);
  assert.deepEqual(f, [['Sesion', 'src/auth/sesion.js', 1, 'class']]);
});

test('Python: genera y responde igual (si hay un Python que corra aquí)', (t) => {
  const ent = detectar(proyecto({}, { mapa: false }));
  if (!ent.python.ok) { t.skip('no hay Python en esta máquina'); return; }
  const dir = proyecto();
  // Primero en Node, luego en Python: los .mjs viejos no se borran, se mueven a respaldos/.
  assert.equal(correr(['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  fs.appendFileSync(path.join(dir, '.token-architect', 'buscar', 'donde.mjs'), '// cambio mío\n');
  const r = correr(['--raiz', dir, '--lenguaje', 'python', '--escribir', '--json']);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.ok(j.apartados.some((x) => x.endsWith('-buscadores/donde.mjs')), JSON.stringify(j.apartados));
  const resp = j.apartados.find((x) => x.endsWith('/donde.mjs'));
  assert.match(fs.readFileSync(path.join(dir, resp), 'utf8'), /cambio mío/);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, '.token-architect', 'indice', 'meta.json'), 'utf8'));
  assert.match(meta.interprete, /^(python[\d.]*|py)( -3)?$/);
  const cmd = [ent.python.comando, ...ent.python.args, '-I'];
  const d = buscar(dir, 'donde.py', ['cobros'], cmd);
  assert.equal(d.status, 0, d.stderr);
  assert.match(d.stdout, /^src\/pagos\/(cobro|webhook)\.js:1 — tema «cobros»/m);
  const tx = buscar(dir, 'texto.py', ['pago de prueba'], cmd);
  assert.match(tx.stdout, /src\/pagos\/cobro\.js:2/);
  assert.doesNotMatch(tx.stdout, /dist\/|\.env/);
  assert.equal(buscar(dir, 'texto.py', ['zzz-no-existe-zzz'], cmd).status, 1);
  // Al cambiar a Python ya no quedan .mjs en buscar/.
  assert.ok(!fs.existsSync(path.join(dir, '.token-architect', 'buscar', 'donde.mjs')));
});

test('NO ABRIR une el mapa con config.json y los documentos personales: los buscadores no los devuelven', () => {
  const dir = proyecto({ 'privado/notas.js': 'pago de prueba privado\n', 'datos/clientes.csv': 'pago de prueba,correo\n' });
  fs.writeFileSync(path.join(dir, '.token-architect', 'config.json'), JSON.stringify({ no_abrir: ['privado/'] }));
  fs.writeFileSync(path.join(dir, '.token-architect', 'documentos.json'), JSON.stringify({ fichas: [{ ruta: 'datos/clientes.csv', personal: true }] }));
  const rutas = planear(dir, { lenguaje: 'node' }).no_abrir.map((n) => n.ruta);
  for (const x of ['dist/', 'privado/', 'datos/clientes.csv']) assert.ok(rutas.includes(x), x);
  assert.equal(correr(['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  const t = buscar(dir, 'texto.mjs', ['pago de prueba']);
  assert.match(t.stdout, /src\/pagos\/cobro\.js:2/);
  assert.doesNotMatch(t.stdout, /privado|clientes|dist\/|\.env/);
});

test('revisión final: si la búsqueda sin rg se detiene antes de tiempo, «y N más» dice «al menos»', () => {
  const extra = {};
  for (let i = 0; i < 40; i++) extra[`src/muchos/m${i}.js`] = 'const aguja = 1;\n';
  const dir = proyecto(extra);
  assert.equal(correr(['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  // Sin rg en el PATH: el respaldo en librería estándar recorre archivo por archivo y corta en 25.
  const r = spawnSync(process.execPath, [path.join(dir, '.token-architect', 'buscar', 'texto.mjs'), 'aguja'], { cwd: dir, encoding: 'utf8', env: { PATH: path.dirname(process.execPath), TOKEN_ARCHITECT_SIN_USO: '1' } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /… y al menos \d+ más/);
});
