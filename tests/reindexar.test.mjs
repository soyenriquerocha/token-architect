// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// scripts/reindexar.mjs: mantiene archivos.tsv y simbolos.tsv del índice de «crear-buscadores»; sin índice o sin
// config no hace nada; nunca indexa secretos, su carpeta ni lo que está en no-abrir.txt; --todo quita lo borrado y
// solo relee lo cambiado; respeta el candado (y reemplaza uno colgado); el tope de tiempo deja la cola; el modo hook
// calla y sale 0 aun con basura; TOKEN_ARCHITECT_APAGADO=1 no hace nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { reindexar, leerIndice, leerNoAbrir, tomarCandado, soltarCandado, rutaDelHook, indexable, hayIndice, CANDADO_VIEJO_MS } from '../scripts/reindexar.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'scripts', 'reindexar.mjs');
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
/** Proyecto con config y un índice recién creado (como lo deja «crear-buscadores» con símbolos para TypeScript y Python). */
function proyecto({ activo = true, indice = true } = {}) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'reidx-'));
  if (activo) escribir(t, '.token-architect/config.json', '{}');
  if (indice) {
    escribir(t, '.token-architect/indice/archivos.tsv', '\n');
    escribir(t, '.token-architect/indice/simbolos.tsv', '');
    escribir(t, '.token-architect/indice/no-abrir.txt', 'dist/\n*.min.js\n');
    escribir(t, '.token-architect/indice/meta.json', JSON.stringify({ version: 1, lenguaje: 'node', simbolos_para: ['typescript', 'python'] }));
  }
  escribir(t, 'src/pagos.ts', 'export function cobrar(monto: number) {}\nexport class Caja {}\n');
  escribir(t, 'app/main.py', 'class Pedido:\n    def total(self):\n        pass\n');
  escribir(t, 'dist/app.js', 'function compilado() {}');
  escribir(t, 'vendor.min.js', 'x');
  escribir(t, 'README.md', '# Hola');
  escribir(t, '.env', 'LLAVE=secreta');
  return t;
}
const filas = (t, f) => fs.readFileSync(path.join(t, '.token-architect/indice', f), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const correr = (args, opciones = {}) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', ...opciones });

test('--help sale 0; sin modo, con dos modos u opción rara sale 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr([]).status, 2);
  assert.equal(correr(['--todo', '--hook']).status, 2);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--archivo']).status, 2);
});

test('indexable niega .token-architect/ y secretos; no-abrir.txt entiende carpeta, comodín y ruta exacta', () => {
  assert.equal(indexable('.token-architect/MAP.md'), false);
  assert.equal(indexable('.env'), false);
  assert.equal(indexable(''), false);
  assert.equal(indexable('src/a.ts'), true);
  const t = proyecto();
  escribir(t, '.token-architect/indice/no-abrir.txt', 'dist/\n*.min.js\nreporte.pdf\n');
  const b = leerNoAbrir(t);
  assert.equal(b('dist/a.js'), true);
  assert.equal(b('vendor.min.js'), true);
  assert.equal(b('reporte.pdf'), true);
  assert.equal(b('src/a.ts'), false);
});

test('sin índice previo no hace nada y lo dice', () => {
  const t = proyecto({ indice: false });
  assert.equal(hayIndice(t), false);
  assert.deepEqual(reindexar({ raiz: t, todo: true }), { ok: false, sinIndice: true, procesados: 0, quitados: 0 });
  assert.equal(fs.existsSync(path.join(t, '.token-architect/indice')), false);
  const r = correr(['--todo', '--raiz', t]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /crear-buscadores/);
});

test('--todo llena archivos.tsv y simbolos.tsv con el formato de crear-buscadores, sin secretos ni NO ABRIR', () => {
  const t = proyecto();
  const r = reindexar({ raiz: t, todo: true });
  assert.equal(r.ok, true);
  const a = filas(t, 'archivos.tsv');
  assert.deepEqual(a.map((f) => f[0]), ['README.md', 'app/main.py', 'src/pagos.ts']);
  assert.deepEqual(a.find((f) => f[0] === 'src/pagos.ts').slice(1, 2), ['typescript']);
  assert.equal(a.find((f) => f[0] === 'README.md')[1], '-');
  const s = filas(t, 'simbolos.tsv');
  assert.ok(s.some(([n, ruta, linea]) => n === 'cobrar' && ruta === 'src/pagos.ts' && linea === '1'));
  assert.ok(s.some(([n, ruta]) => n === 'Pedido' && ruta === 'app/main.py'));
  const meta = JSON.parse(fs.readFileSync(path.join(t, '.token-architect/indice/meta.json'), 'utf8'));
  assert.equal(meta.archivos, 3);
  assert.equal(meta.lenguaje, 'node', 'conserva lo que ya traía meta.json');
  const estado = JSON.parse(fs.readFileSync(path.join(t, '.token-architect/indice/estado.json'), 'utf8'));
  assert.equal(estado.total, 3);
  assert.equal(fs.existsSync(path.join(t, '.token-architect/.candado')), false, 'suelta el candado');
});

test('--todo incremental: no relee lo que no cambió, quita lo borrado y cambia los símbolos del archivo tocado', () => {
  const t = proyecto();
  reindexar({ raiz: t, todo: true });
  assert.equal(reindexar({ raiz: t, todo: true }).procesados, 0);
  fs.unlinkSync(path.join(t, 'app/main.py'));
  escribir(t, 'src/pagos.ts', 'export function reembolsar() {}\n');
  const futuro = Date.now() / 1000 + 30;
  fs.utimesSync(path.join(t, 'src/pagos.ts'), futuro, futuro);
  const r = reindexar({ raiz: t, todo: true });
  assert.equal(r.quitados, 1);
  assert.equal(r.procesados, 1);
  const s = filas(t, 'simbolos.tsv').map((f) => f[0]);
  assert.deepEqual(s, ['reembolsar']);
});

test('un archivo borrado o que pasó a NO ABRIR sale del índice; un lenguaje sin símbolos no suma filas', () => {
  const t = proyecto();
  reindexar({ raiz: t, todo: true });
  fs.unlinkSync(path.join(t, 'src/pagos.ts'));
  reindexar({ raiz: t, archivos: ['src/pagos.ts'] });
  assert.ok(!filas(t, 'archivos.tsv').some((f) => f[0] === 'src/pagos.ts'));
  assert.ok(!filas(t, 'simbolos.tsv').some((f) => f[1] === 'src/pagos.ts'));
  escribir(t, 'otro.go', 'func Hola() {}');
  reindexar({ raiz: t, archivos: ['otro.go'] });
  assert.ok(filas(t, 'archivos.tsv').some((f) => f[0] === 'otro.go'));
  assert.ok(!filas(t, 'simbolos.tsv').some((f) => f[1] === 'otro.go'), 'go no está en simbolos_para');
  escribir(t, '.token-architect/indice/no-abrir.txt', 'otro.go\n');
  reindexar({ raiz: t, archivos: ['otro.go'] });
  assert.ok(!filas(t, 'archivos.tsv').some((f) => f[0] === 'otro.go'));
});

test('sin meta.simbolos_para usa los lenguajes que ya tienen filas en simbolos.tsv', () => {
  const t = proyecto();
  escribir(t, '.token-architect/indice/meta.json', '{}');
  escribir(t, '.token-architect/indice/simbolos.tsv', 'viejo\tapp/main.py\t1\tclase\n');
  assert.deepEqual([...leerIndice(t).conSimbolos], ['python']);
  reindexar({ raiz: t, todo: true });
  const s = filas(t, 'simbolos.tsv');
  assert.ok(s.some((f) => f[1] === 'app/main.py'));
  assert.ok(!s.some((f) => f[1] === 'src/pagos.ts'));
});

test('con el candado tomado encola; uno colgado se reemplaza; la cola se procesa en la siguiente corrida', () => {
  const t = proyecto();
  assert.equal(tomarCandado(t), true);
  const r = reindexar({ raiz: t, archivos: ['src/pagos.ts'] });
  assert.equal(r.ocupado, true);
  assert.match(fs.readFileSync(path.join(t, '.token-architect/indice/pendientes.txt'), 'utf8'), /src\/pagos\.ts/);
  const viejo = (Date.now() - CANDADO_VIEJO_MS - 5000) / 1000;
  fs.utimesSync(path.join(t, '.token-architect/.candado'), viejo, viejo);
  const r2 = reindexar({ raiz: t, archivos: [] });
  assert.equal(r2.ocupado, false);
  assert.ok(filas(t, 'archivos.tsv').some((f) => f[0] === 'src/pagos.ts'), 'procesó la cola');
  assert.equal(fs.existsSync(path.join(t, '.token-architect/indice/pendientes.txt')), false);
  soltarCandado(t);
});

test('el tope de tiempo corta y deja lo que falta en la cola', () => {
  const t = proyecto();
  let reloj = 0;
  const r = reindexar({ raiz: t, todo: true, tope: 5, ahora: () => (reloj += 10) });
  assert.equal(r.incompleto, true);
  assert.ok(r.faltan >= 1);
  assert.ok(fs.readFileSync(path.join(t, '.token-architect/indice/pendientes.txt'), 'utf8').trim().length > 0);
});

test('rutaDelHook entiende PostToolUse, FileChanged y basura', () => {
  assert.deepEqual(rutaDelHook({ cwd: '/p', tool_input: { file_path: '/p/a.ts' } }), { cwd: '/p', ruta: '/p/a.ts' });
  assert.deepEqual(rutaDelHook({ cwd: '/p', file_path: '/p/package.json', event: 'change' }), { cwd: '/p', ruta: '/p/package.json' });
  assert.deepEqual(rutaDelHook(null), { cwd: null, ruta: null });
  assert.deepEqual(rutaDelHook({ cwd: 3, tool_input: 'x' }), { cwd: null, ruta: null });
});

test('modo hook: indexa el archivo tocado, calla y sale 0; con basura, sin config, apagado o secreto no hace nada', () => {
  const t = proyecto();
  const entrada = JSON.stringify({ cwd: t, tool_name: 'Edit', tool_input: { file_path: path.join(t, 'src/pagos.ts') } });
  const r = correr(['--hook'], { input: entrada });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.ok(filas(t, 'archivos.tsv').some((f) => f[0] === 'src/pagos.ts'));
  for (const basura of ['', 'no es json', 'null', '[]', '{"cwd":"/no/existe","tool_input":{"file_path":"/x"}}']) {
    const b = correr(['--hook'], { input: basura });
    assert.equal(b.status, 0, basura);
    assert.equal(b.stdout, '');
  }
  const sinConfig = proyecto({ activo: false });
  correr(['--hook'], { input: JSON.stringify({ cwd: sinConfig, tool_input: { file_path: path.join(sinConfig, 'src/pagos.ts') } }) });
  assert.equal(filas(sinConfig, 'archivos.tsv').length, 0);
  const apagado = proyecto();
  correr(['--hook'], { input: JSON.stringify({ cwd: apagado, tool_input: { file_path: path.join(apagado, 'src/pagos.ts') } }), env: { ...process.env, TOKEN_ARCHITECT_APAGADO: '1' } });
  assert.equal(filas(apagado, 'archivos.tsv').length, 0);
  const secreto = proyecto();
  correr(['--hook'], { input: JSON.stringify({ cwd: secreto, tool_input: { file_path: path.join(secreto, '.env') } }) });
  assert.equal(filas(secreto, 'archivos.tsv').length, 0);
});

test('CLI: sin config sale 1; --archivo fuera del proyecto sale 2; --todo --json sale 0; un secreto se avisa', () => {
  const sin = proyecto({ activo: false });
  assert.equal(correr(['--todo', '--raiz', sin]).status, 1);
  const t = proyecto();
  assert.equal(correr(['--archivo', '/etc/hosts', '--raiz', t], { cwd: t }).status, 2);
  const r = correr(['--todo', '--raiz', t, '--json']);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).total, 3);
  const s = correr(['--archivo', '.env', '--raiz', t, '--json'], { cwd: t });
  assert.equal(s.status, 0);
  assert.match(JSON.parse(s.stdout).aviso, /secretos/);
  const apagado = correr(['--todo', '--raiz', t], { env: { ...process.env, TOKEN_ARCHITECT_APAGADO: '1' } });
  assert.match(apagado.stdout, /apagado/);
});

test('revisión final: los scripts corren aunque el plugin viva detrás de un enlace simbólico', () => {
  const enlace = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'enlace-')), 'plugin');
  fs.symlinkSync(RAIZ, enlace, 'dir');
  const scripts = ['scripts/reindexar.mjs', 'scripts/inyectar-mapa.mjs', 'scripts/vigilar.mjs',
    'skills/salida-corta/scripts/filtrar.mjs', 'skills/cerrar-sesion/scripts/traspaso.mjs', 'skills/indice-al-dia/scripts/estado.mjs',
    'skills/rastro-de-lecturas/scripts/leer-sesiones.mjs', 'skills/carpeta-de-documentos/scripts/leer-oficina.mjs',
    'skills/antes-y-despues/scripts/plan-de-prueba.mjs', 'skills/antes-y-despues/scripts/comparar-corridas.mjs'];
  for (const s of scripts) {
    const r = spawnSync(process.execPath, [path.join(enlace, s), '--help'], { encoding: 'utf8' });
    assert.ok(r.stdout.length > 20, `${s} no hizo nada a través del enlace`);
  }
});
