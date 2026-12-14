// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// radiografia/radiografia.mjs: encuentra texto gigante, log largo, carpeta generada, datos de personas, SKILL.md
// repetidos e invisibles; nunca abre ni cuenta como texto un .env; propone NO ABRIR (con patrón para muchos archivos
// iguales); --anterior reporta solo lo nuevo; sale 1 con fugas altas y 2 con errores de uso. Proyecto ficticio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { radiografiar } from '../skills/radiografia/scripts/radiografia.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'radiografia', 'scripts', 'radiografia.mjs');
const correr = (args, cwd) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd });

function proyecto(archivos) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radiografia-'));
  for (const [rel, contenido] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), contenido);
  }
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

const base = () => ({
  'src/app.js': 'export const a = 1;\n',
  'src/pagos/cobro.js': 'export function cobrar() {}\n',
  'datos/gigante.md': 'línea de prueba\n'.repeat(3000),
  'logs/servidor.log': 'ERROR algo\n'.repeat(2500),
  'dist/bundle.js': 'x'.repeat(200000),
  'exports/clientes.csv': 'nombre,correo\nFulano,fulano@ejemplo.mx\n',
  '.env': 'ZZ_LLAVE=no-se-lee\n',
  '.env.example': 'ZZ_LLAVE=\n',
  'a/SKILL.md': '---\nname: repetida\ndescription: x\n---\nuno\n',
  'b/SKILL.md': '---\nname: repetida\ndescription: y\n---\ndos\n',
  'CLAUDE.md': 'Reglas​ ocultas\n',
});

test('--help sale 0; opción rara sale 2; carpeta que no existe sale 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--raiz', path.join(os.tmpdir(), 'zz-no-existe-radiografia')]).status, 2);
});

test('encuentra cada tipo de fuga y sale 1 por las altas', () => {
  const dir = proyecto(base());
  const r = correr(['--raiz', dir, '--json']);
  assert.equal(r.status, 1, r.stderr);
  const j = JSON.parse(r.stdout);
  const tipos = (t) => j.fugas.filter((f) => f.tipo === t).map((f) => f.ruta);
  assert.deepEqual(tipos('texto-gigante'), ['datos/gigante.md']);
  assert.deepEqual(tipos('log'), ['logs/servidor.log']);
  assert.deepEqual(tipos('generado'), ['dist/']);
  assert.deepEqual(tipos('datos-personales'), ['exports/clientes.csv']);
  assert.deepEqual(tipos('invisibles'), ['CLAUDE.md']);
  assert.equal(j.fugas.find((f) => f.tipo === 'skill-duplicado').repetidos.length, 2);
  // El .env se cuenta, nunca se abre ni aparece como ruta.
  assert.equal(j.secretos_saltados, 1);
  assert.ok(!JSON.stringify(j).includes('no-se-lee'));
  assert.ok(!j.fugas.some((f) => f.ruta === '.env'));
  // Rango estimado: máximo con 2.5 caracteres por token y mínimo entre 1.35.
  const g = j.fugas.find((f) => f.tipo === 'texto-gigante');
  assert.equal(g.estimado.tokens, Math.ceil(('línea de prueba\n'.length * 3000) / 2.5));
  assert.equal(g.estimado.minimo, Math.round(g.estimado.tokens / 1.35));
  // NO ABRIR: carpeta generada como deny-able y el gigante por rango.
  assert.ok(j.no_abrir.some((n) => n.ruta === 'dist/' && n.carpeta && n.modo === 'nunca'));
  assert.ok(j.no_abrir.some((n) => n.ruta === 'datos/gigante.md' && n.modo === 'por-rango'));
  assert.equal(j.escala, 'chico');
});

test('5 o más archivos iguales en NO ABRIR se juntan en un patrón', () => {
  const a = base();
  for (let i = 0; i < 6; i++) a[`assets/img${i}.svg`] = '<svg>' + 'x'.repeat(110 * 1024) + '</svg>';
  const r = radiografiar(proyecto(a));
  assert.ok(r.no_abrir.some((n) => n.ruta === 'assets/*.svg' && n.patron && n.archivos === 6), JSON.stringify(r.no_abrir));
  assert.ok(!r.no_abrir.some((n) => n.ruta === 'assets/img0.svg'));
});

test('--escribir deja json y md en .token-architect/; --anterior reporta solo lo nuevo', () => {
  const dir = proyecto(base());
  assert.equal(correr(['--raiz', dir, '--escribir']).status, 1);
  const previo = path.join(dir, 'previa.json');
  fs.copyFileSync(path.join(dir, '.token-architect', 'radiografia.json'), previo);
  assert.match(fs.readFileSync(path.join(dir, '.token-architect', 'radiografia.md'), 'utf8'), /# Radiografía de/);
  fs.writeFileSync(path.join(dir, 'logs', 'otro.log'), 'x\n'.repeat(3000));
  fs.rmSync(path.join(dir, 'datos', 'gigante.md'));
  const j = JSON.parse(correr(['--raiz', dir, '--anterior', previo, '--json']).stdout);
  assert.deepEqual(j.nuevas.map((f) => f.ruta), ['logs/otro.log']);
  assert.equal(j.resueltas, 1);
});

test('--anterior con basura sale 1 sin traza; --rapido no lee contenido', () => {
  const dir = proyecto(base());
  fs.writeFileSync(path.join(dir, 'basura.json'), '[]');
  const r = correr(['--raiz', dir, '--anterior', path.join(dir, 'basura.json')]);
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stderr, /at .*\.mjs/);
  const rapido = radiografiar(dir, { rapido: true });
  assert.equal(rapido.rapido, true);
  assert.ok(!rapido.fugas.some((f) => f.tipo === 'invisibles'));
});

test('proyecto limpio sale 0', () => {
  const dir = proyecto({ 'src/a.py': 'def a():\n    return 1\n', 'README.md': '# Hola\n' });
  const r = correr(['--raiz', dir]);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /Sin fugas que reportar/);
});
