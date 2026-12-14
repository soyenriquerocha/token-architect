// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// rastro-de-lecturas/leer-sesiones.mjs: encuentra los transcripts del proyecto por su carpeta (y por cwd si no
// existe); cuenta lecturas, relecturas (3+), búsquedas amplias antes de usar el sistema, lecturas en NO ABRIR,
// salidas pesadas y ruidosas, ediciones que salieron en un buscador; cruza uso.jsonl; propone con la skill dueña;
// nunca imprime contenido ni argumentos de comandos; sale 1 si no hay sesiones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { carpetaDeProyecto, encontrarSesiones, enNoAbrir, nombreComando, analizarSesion, leerNoAbrir, leerUso, resumir } from '../skills/rastro-de-lecturas/scripts/leer-sesiones.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'rastro-de-lecturas', 'scripts', 'leer-sesiones.mjs');
const PRIVADO = 'texto-privado-que-nunca-sale';
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
function proyecto() {
  const t = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ras-')));
  fs.mkdirSync(path.join(t, '.git'));
  escribir(t, '.token-architect/config.json', '{}');
  escribir(t, '.token-architect/MAP.md', '# Mapa\n## Empieza por aquí\n- pagos → `src/pagos/`\n## NO ABRIR\n- `dist/`\n- `datos/*.csv`\n');
  escribir(t, '.token-architect/uso.jsonl', ['{"fecha":"2026-12-14","buscador":"donde","resultados":0}', '{"fecha":"2026-12-14","buscador":"donde","resultados":0}', '{"fecha":"2026-12-14","buscador":"donde","resultados":0}', '{"fecha":"2026-12-14","buscador":"texto","resultados":4}', 'roto'].join('\n'));
  return t;
}
/** Sesión de juguete: Claude busca a mano, lee mucho, corre pruebas ruidosas, luego usa el buscador y edita. */
function sesion(raiz, { conBuscador = true } = {}) {
  const a = (id, name, input) => ({ type: 'assistant', message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] } });
  const r = (id, content) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
  const l = [{ type: 'user', cwd: raiz, message: { content: 'arregla el cobro' } }];
  l.push(a('t1', 'Bash', { command: 'grep -rn cobro .' }), r('t1', 'muchas líneas'));
  for (let i = 0; i < 3; i++) l.push(a(`rd${i}`, 'Read', { file_path: path.join(raiz, 'src/pagos/cobrar.ts') }), r(`rd${i}`, PRIVADO));
  l.push(a('big', 'Read', { file_path: path.join(raiz, 'src/gigante.json') }), r('big', 'x'.repeat(25000)));
  l.push(a('na', 'Read', { file_path: path.join(raiz, 'dist/bundle.js') }), r('na', 'y'));
  l.push(a('csv', 'Read', { file_path: path.join(raiz, 'datos/clientes.csv') }), r('csv', 'z'));
  l.push(a('out', 'Read', { file_path: '/etc/hosts' }), r('out', 'h'));
  for (let i = 0; i < 2; i++) l.push(a(`np${i}`, 'Bash', { command: `npm test -- --token=${PRIVADO}` }), r(`np${i}`, [{ type: 'text', text: 'z'.repeat(3000) }]));
  for (let i = 0; i < 5; i++) l.push(a(`z${i}`, 'Read', { file_path: path.join(raiz, `lib/util/f${i}.ts`) }), r(`z${i}`, 'q'));
  if (conBuscador) l.push(a('bus', 'Bash', { command: 'node .token-architect/buscar/donde.mjs cobro' }), r('bus', 'src/pagos/cobrar.ts:12  función de cobro'));
  l.push(a('ed', 'Edit', { file_path: path.join(raiz, 'src/pagos/cobrar.ts') }), r('ed', 'ok'));
  return `${l.map((x) => JSON.stringify(x)).join('\n')}\nbasura\n`;
}
function transcripts(raiz, n = 2, opciones) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));
  const dir = path.join(base, carpetaDeProyecto(raiz));
  fs.mkdirSync(dir);
  for (let i = 0; i < n; i++) {
    const r = path.join(dir, `s${i}.jsonl`);
    fs.writeFileSync(r, sesion(raiz, opciones));
    const t = Date.now() / 1000 - (n - i) * 60;
    fs.utimesSync(r, t, t);
  }
  return base;
}
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('--help sale 0; --ultimas fuera de rango, opción rara o carpeta inexistente salen 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--ultimas', '0']).status, 2);
  assert.equal(correr(['--ultimas', 'x']).status, 2);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--proyecto', '/no/existe/de/verdad']).status, 2);
});

test('carpetaDeProyecto cambia todo lo que no es letra o número por «-»', () => {
  assert.equal(carpetaDeProyecto('/Users/ana/Mi Proyecto '), '-Users-ana-Mi-Proyecto-');
});

test('sin sesiones sale 1 con un mensaje claro', () => {
  const t = proyecto();
  const vacio = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));
  const r = correr(['--proyecto', t, '--transcripts', vacio]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /No encontré sesiones/);
});

test('encuentra sesiones por cwd cuando la carpeta no tiene el nombre esperado, y respeta --ultimas', () => {
  const t = proyecto();
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-'));
  fs.mkdirSync(path.join(base, 'otro-nombre'));
  fs.writeFileSync(path.join(base, 'otro-nombre', 'a.jsonl'), sesion(t));
  fs.writeFileSync(path.join(base, 'otro-nombre', 'b.jsonl'), sesion(t));
  fs.mkdirSync(path.join(base, 'ajeno'));
  fs.writeFileSync(path.join(base, 'ajeno', 'c.jsonl'), sesion('/otro/proyecto'));
  assert.equal(encontrarSesiones(base, t, 10).length, 2);
  assert.equal(encontrarSesiones(base, t, 1).length, 1);
});

test('NO ABRIR: de MAP.md y de radiografia.json; carpeta, exacto y comodines', () => {
  const t = proyecto();
  escribir(t, '.token-architect/radiografia.json', JSON.stringify({ noAbrir: ['logs/', { ruta: 'reporte.pdf' }] }));
  const p = leerNoAbrir(t);
  assert.deepEqual(p.sort(), ['datos/*.csv', 'dist/', 'logs/', 'reporte.pdf']);
  assert.equal(enNoAbrir('dist/bundle.js', p), true);
  assert.equal(enNoAbrir('datos/clientes.csv', p), true);
  assert.equal(enNoAbrir('datos/sub/clientes.csv', p), false);
  assert.equal(enNoAbrir('reporte.pdf', p), true);
  assert.equal(enNoAbrir('src/a.ts', p), false);
  assert.equal(enNoAbrir('a/b/c.min.js', ['**/*.min.js']), true);
  assert.equal(enNoAbrir('vendor/x/y.js', ['vendor/**']), true);
});

test('nombreComando nunca deja pasar argumentos con datos', () => {
  assert.equal(nombreComando('npm test -- --token=abc'), 'npm test');
  assert.equal(nombreComando('/usr/bin/python3 -m pytest'), 'python3 -m');
  assert.equal(nombreComando('API_KEY=xyz node a.js'), '(comando)');
  assert.equal(nombreComando('"raro" x'), '(comando)');
});

test('una sesión: relecturas, búsquedas antes del sistema, NO ABRIR, pesadas, ruidosas y ediciones acertadas', () => {
  const t = proyecto();
  const s = analizarSesion(sesion(t), t, leerNoAbrir(t));
  assert.deepEqual(s.relecturas, [{ ruta: 'src/pagos/cobrar.ts', veces: 3 }]);
  assert.equal(s.amplias, 1);
  assert.equal(s.usoSistema, true);
  assert.deepEqual(s.noAbrir.sort(), ['datos/clientes.csv', 'dist/bundle.js']);
  assert.deepEqual(s.pesadas, [{ ruta: 'src/gigante.json', caracteres: 25000 }]);
  assert.deepEqual(s.ruidosas, { 'npm test': 2 });
  assert.deepEqual(s.editados, ['src/pagos/cobrar.ts']);
  assert.deepEqual(s.acertados, ['src/pagos/cobrar.ts']);
  assert.equal(s.fuera, 1);
});

test('uso.jsonl: cuenta consultas y vacías por buscador, ignora líneas rotas', () => {
  const u = leerUso(proyecto());
  assert.equal(u.consultas, 4);
  assert.deepEqual(u.vacias, { donde: 3 });
  assert.equal(leerUso(fs.mkdtempSync(path.join(os.tmpdir(), 'x-'))).consultas, 0);
});

test('propuestas: zona nueva, NO ABRIR, filtrar comando, regla más clara y tema faltante, cada una con su skill', () => {
  const t = proyecto();
  const sesiones = [0, 1].map(() => analizarSesion(sesion(t, { conBuscador: false }), t, leerNoAbrir(t)));
  const r = resumir(sesiones, leerUso(t), fs.readFileSync(path.join(t, '.token-architect/MAP.md'), 'utf8'));
  const por = (tipo) => r.propuestas.filter((p) => p.tipo === tipo);
  assert.equal(por('zona-nueva')[0].skill, 'mapa-del-proyecto');
  assert.match(por('zona-nueva').map((p) => p.detalle).join(), /lib\/util\//);
  assert.equal(por('no-abrir')[0].skill, 'radiografia');
  assert.equal(por('filtrar-comando')[0].skill, 'salida-corta');
  assert.equal(por('regla-mas-clara')[0].skill, 'regla-del-mapa');
  assert.equal(por('tema-faltante')[0].skill, 'evolucionar');
  assert.equal(r.sesionesSinSistema, 2);
});

test('CLI: reporte en texto y JSON sin contenido ni argumentos; --escribir deja .md y .json en reportes/', () => {
  const t = proyecto();
  const base = transcripts(t, 3);
  const r = correr(['--proyecto', t, '--transcripts', base, '--json', '--escribir']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, new RegExp(PRIVADO));
  assert.doesNotMatch(r.stdout, /arregla el cobro/);
  const j = JSON.parse(r.stdout);
  assert.equal(j.sesiones, 3);
  assert.equal(j.ediciones.enBuscador, 3);
  const reportes = fs.readdirSync(path.join(t, '.token-architect', 'reportes')).sort();
  assert.equal(reportes.length, 2);
  const md = fs.readFileSync(path.join(t, '.token-architect', 'reportes', reportes.find((n) => n.endsWith('.md'))), 'utf8');
  assert.match(md, /## Relecturas/);
  assert.doesNotMatch(md, new RegExp(PRIVADO));
  const texto = correr(['--proyecto', t, '--transcripts', base, '--ultimas', '1']);
  assert.match(texto.stdout, /Sesiones revisadas: 1\./);
});
