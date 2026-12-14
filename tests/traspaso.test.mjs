// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// cerrar-sesion/traspaso.mjs: el esqueleto trae las seis secciones y lo que sabe git (sin secretos ni su carpeta);
// --revisar falla con secciones faltantes, vacías o con [FALTA], de más de 3,000 caracteres, con llaves, con
// invisibles o con rutas fuera del proyecto; avisa de rutas que no existen; --guardar reescribe un solo archivo y
// suma una línea a la bitácora; no guarda si no pasa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { esqueleto, revisar, partir, datosGit, SECCIONES, TOPE } from '../skills/cerrar-sesion/scripts/traspaso.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'cerrar-sesion', 'scripts', 'traspaso.mjs');
const hayGit = spawnSync('git', ['--version']).status === 0;
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
function proyecto() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'tras-'));
  escribir(t, 'src/pagos.ts', 'x');
  fs.mkdirSync(path.join(t, '.token-architect'));
  return t;
}
const bueno = `# Traspaso · 2026-12-14 · rama main

## Objetivo
Cobrar con tarjeta en la caja.

## Hecho
- La función de cobro ya valida el monto.

## Pendiente
- Probar el reembolso parcial.

## Decisiones
- El redondeo va al final, no por partida.

## Trampas
- La prueba de reembolso falla si corre sola.

## Archivos clave
- \`src/pagos.ts\`
`;
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('--help sale 0; --revisar y --guardar juntos, opción rara o borrador que no existe salen 2', () => {
  const t = proyecto();
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--revisar', 'a', '--guardar', 'b']).status, 2);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--revisar', path.join(t, 'no-existe.md'), '--raiz', t]).status, 2);
});

test('el esqueleto trae las seis secciones con [FALTA] y no pasa la revisión tal cual', () => {
  const e = esqueleto({ git: false, rama: null, archivos: [], resumen: null }, '2026-12-14');
  for (const s of SECCIONES) assert.match(e, new RegExp(`^## ${s}$`, 'm'));
  assert.equal(revisar(e, proyecto()).ok, false);
});

test('con git, el esqueleto lista los archivos tocados sin secretos ni .token-architect/', { skip: !hayGit }, () => {
  const t = proyecto();
  spawnSync('git', ['init', '-q'], { cwd: t });
  escribir(t, '.env', 'X=1');
  escribir(t, '.token-architect/MAP.md', '# m');
  const d = datosGit(t);
  assert.equal(d.git, true);
  assert.ok(d.archivos.some((a) => a.startsWith('src')));
  assert.ok(!d.archivos.some((a) => a.includes('.env') || a.startsWith('.token-architect')));
  const r = correr(['--raiz', t, '--json']);
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).esqueleto, /## Archivos clave/);
});

test('un traspaso completo pasa', () => {
  const r = revisar(bueno, proyecto());
  assert.deepEqual(r.fallas, []);
  assert.equal(r.ok, true);
  assert.equal(partir(bueno).get('Objetivo'), 'Cobrar con tarjeta en la caja.');
});

test('fallas: sección faltante, vacía, con [FALTA], largo, llave, invisibles, ruta fuera o de secretos', () => {
  const t = proyecto();
  const casos = [
    [bueno.replace(/## Trampas[\s\S]*?(?=## Archivos)/, ''), /falta la sección «## Trampas»/],
    [bueno.replace('Probar el reembolso parcial.', '').replace('- \n', ''), /«Pendiente» está vacía/],
    [bueno.replace('Cobrar con tarjeta en la caja.', '[FALTA: objetivo]'), /todavía tiene \[FALTA/],
    [bueno + 'x'.repeat(TOPE), new RegExp(`el tope es ${TOPE}`)],
    [bueno.replace('Cobrar', `Cobrar con ghp_${'a'.repeat(36)}`), /forma de llave/],
    [bueno.replace('Cobrar', 'Co​brar'), /invisibles/],
    [bueno.replace('`src/pagos.ts`', '`../otro/x.ts`'), /sale del proyecto/],
    [bueno.replace('`src/pagos.ts`', '`config/.env.local`'), /archivo de secretos/],
  ];
  for (const [texto, re] of casos) assert.match(revisar(texto, t).fallas.join(' | '), re);
});

test('avisos: ruta que no existe y secciones fuera de orden (no fallan)', () => {
  const t = proyecto();
  const r = revisar(bueno.replace('`src/pagos.ts`', '`src/no-existe.ts:12`'), t);
  assert.equal(r.ok, true);
  assert.match(r.avisos.join(' '), /no existe en el proyecto/);
  const desorden = bueno.replace('## Objetivo\nCobrar con tarjeta en la caja.\n\n', '') + '\n## Objetivo\nCobrar.\n';
  assert.match(revisar(desorden, t).avisos.join(' '), /en este orden/);
  assert.equal(revisar(null, t).ok, false);
});

test('--guardar: escribe traspaso.md, lo reescribe la segunda vez y suma una línea por sesión a la bitácora', () => {
  const t = proyecto();
  const borrador = path.join(t, 'borrador.md');
  fs.writeFileSync(borrador, bueno);
  assert.equal(correr(['--guardar', borrador, '--raiz', t]).status, 0);
  fs.writeFileSync(borrador, bueno.replace('Cobrar con tarjeta en la caja.', 'Segundo objetivo.'));
  assert.equal(correr(['--guardar', borrador, '--raiz', t]).status, 0);
  assert.match(fs.readFileSync(path.join(t, '.token-architect/traspaso.md'), 'utf8'), /Segundo objetivo/);
  assert.match(fs.readFileSync(path.join(t, '.token-architect/traspaso.anterior.md'), 'utf8'), /Cobrar con tarjeta en la caja/);
  const bitacora = fs.readFileSync(path.join(t, '.token-architect/memoria/bitacora.md'), 'utf8').trim().split('\n');
  assert.equal(bitacora.length, 2);
  assert.match(bitacora[1], /^- \d{4}-\d{2}-\d{2} · traspaso guardado · Segundo objetivo\.$/);
});

test('--guardar no escribe nada si el borrador no pasa', () => {
  const t = proyecto();
  const borrador = path.join(t, 'malo.md');
  fs.writeFileSync(borrador, '# nada');
  const r = correr(['--guardar', borrador, '--raiz', t, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).guardado, null);
  assert.equal(fs.existsSync(path.join(t, '.token-architect/traspaso.md')), false);
});

test('revisión final: git status no se come la primera letra y trae rutas con acentos y renombres tal cual', () => {
  const t = proyecto();
  const g = (...a) => spawnSync('git', a, { cwd: t, encoding: 'utf8' });
  g('init', '-q'); g('config', 'user.email', 'p@p'); g('config', 'user.name', 'p');
  escribir(t, 'CLAUDE.md', 'uno\n'); escribir(t, 'src/viejo.ts', 'v\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  escribir(t, 'CLAUDE.md', 'dos\n');
  g('mv', 'src/viejo.ts', 'src/nuevo.ts');
  escribir(t, 'src/señal con espacio.ts', 'x');
  const d = datosGit(t);
  assert.ok(d.archivos.includes('CLAUDE.md'), JSON.stringify(d.archivos));
  assert.ok(d.archivos.includes('src/nuevo.ts'));
  assert.ok(!d.archivos.includes('src/viejo.ts'));
  assert.ok(d.archivos.includes('src/señal con espacio.ts'));
  assert.ok(!d.archivos.some((a) => a.startsWith('LAUDE')));
});
