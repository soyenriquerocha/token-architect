// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// mapa-del-proyecto/armar-mapa.mjs: el mapa cabe en el tope, lleva zonas y NO ABRIR en los primeros 1,800
// caracteres, ordena por referencias, respeta las zonas de la entrevista, deja submapas en un monorepo, tapa rutas con
// forma de llave y sale 1 cuando no cabe ni recortando. Proyecto ficticio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { armarMapa, PRIMEROS, casa } from '../skills/mapa-del-proyecto/scripts/armar-mapa.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'mapa-del-proyecto', 'scripts', 'armar-mapa.mjs');
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const GIT = ['-c', 'user.name=Fulano', '-c', 'user.email=fulano@ejemplo.mx', '-c', 'commit.gpgsign=false'];

function proyecto(archivos, { commit = true, radiografia = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapa-'));
  for (const [rel, contenido] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), contenido);
  }
  spawnSync('git', ['init', '-q'], { cwd: dir });
  if (commit) {
    spawnSync('git', ['add', '-A'], { cwd: dir });
    spawnSync('git', [...GIT, 'commit', '-q', '-m', 'inicio'], { cwd: dir });
  }
  if (radiografia) {
    fs.mkdirSync(path.join(dir, '.token-architect'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.token-architect', 'radiografia.json'), JSON.stringify(radiografia));
  }
  return dir;
}

const app = () => ({
  'package.json': '{"name":"zz-app","main":"src/index.js"}',
  'src/index.js': "import { db } from './lib/db.js';\nimport { cobrar } from './pagos/cobro.js';\n",
  'src/lib/db.js': 'export const db = 1;\n',
  'src/pagos/cobro.js': "import { db } from '../lib/db.js';\nexport function cobrar() {}\n",
  'src/pagos/webhook.js': "import { db } from '../lib/db.js';\n",
  'src/auth/sesion.js': "import { db } from '../lib/db.js';\n",
  'src/auth/token.js': 'export const t = 1;\n',
  'docs/guia.md': 'Ver [db](../src/lib/db.js).\n',
  'docs/otra.md': 'nada\n',
  'dist/bundle.js': 'x\n',
  'dist/otro.js': 'y\n',
});
const radio = { no_abrir: [{ ruta: 'dist/', carpeta: true, modo: 'nunca', motivo: 'generado' }, { ruta: 'docs/*.pdf', carpeta: false, patron: true, modo: 'nunca', motivo: 'binario-pesado' }] };

test('--help 0; --tope fuera de rango 2; --zonas con «..» 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--tope', '20000']).status, 2);
  assert.equal(correr(['--tope', '8,000']).status, 2);
  assert.equal(correr(['--zonas', '../fuera']).status, 2);
});

test('casa: carpeta por prefijo, patrón por comodín, archivo exacto', () => {
  assert.ok(casa('dist/a.js', 'dist/'));
  assert.ok(casa('docs/x.pdf', 'docs/*.pdf'));
  assert.ok(!casa('docs/sub/x.pdf', 'docs/*.pdf'));
  assert.ok(casa('a.log', 'a.log'));
  assert.ok(!casa('a.log.1', 'a.log'));
});

test('mapa con zonas de git, NO ABRIR arriba, ranking y sin lo bloqueado', () => {
  const dir = proyecto(app(), { radiografia: radio });
  const r = armarMapa(dir);
  assert.equal(r.ok, true, r.avisos.join(' '));
  assert.ok(r.caracteres <= 8000);
  assert.ok(r.primeros <= PRIMEROS);
  const arriba = r.texto.slice(0, PRIMEROS);
  assert.match(arriba, /## Empieza por aquí/);
  assert.match(arriba, /`dist\/`/);
  assert.match(arriba, /`src\/pagos\/`|`src\/auth\/`|`src\/lib\/`/);
  assert.equal(r.mapa.ranking[0].ruta, 'src/lib/db.js');
  assert.equal(r.mapa.ranking[0].referencias, 5);
  assert.ok(!r.mapa.temas.some((t) => t.ruta.startsWith('dist')));
  assert.ok(r.mapa.entradas.includes('src/index.js'));
  assert.match(r.texto, /## NO ABRIR/);
});

test('zonas de la entrevista mandan; una que no existe se avisa', () => {
  const dir = proyecto(app(), { radiografia: radio });
  const r = armarMapa(dir, { zonasFijas: ['src/pagos', 'src/auth', 'src/lib', 'zz-no-existe'] });
  assert.deepEqual(r.mapa.zonas.map((z) => z.ruta), ['src/pagos/', 'src/auth/', 'src/lib/']);
  assert.ok(r.avisos.some((a) => a.includes('zz-no-existe')));
});

test('--escribir deja MAP.md y mapa.json; sin radiografía avisa', () => {
  const dir = proyecto(app());
  const r = correr(['--raiz', dir, '--escribir']);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /No hay \.token-architect\/radiografia\.json/);
  assert.match(fs.readFileSync(path.join(dir, '.token-architect', 'MAP.md'), 'utf8'), /^# Mapa de /);
  const j = JSON.parse(fs.readFileSync(path.join(dir, '.token-architect', 'mapa.json'), 'utf8'));
  assert.ok(Array.isArray(j.temas) && j.temas.length);
});

test('monorepo: un submapa por paquete', () => {
  const dir = proyecto({
    'package.json': '{"name":"zz-mono","workspaces":["packages/*"]}',
    'packages/web/package.json': '{"name":"web"}',
    'packages/web/src/index.ts': 'export {};\n',
    'packages/web/src/vista.ts': 'export {};\n',
    'packages/api/package.json': '{"name":"api"}',
    'packages/api/src/index.ts': 'export {};\n',
    'packages/api/src/rutas.ts': 'export {};\n',
  });
  const r = armarMapa(dir);
  assert.deepEqual(r.submapas.map((s) => s.nombre).sort(), ['api', 'web']);
  assert.match(r.texto, /\.token-architect\/paquetes\/web\.md/);
  assert.equal(r.mapa.escala, 'grande');
});

test('rutas con forma de llave se tapan', () => {
  const llave = 'AKIA' + 'ABCDEFGHIJKLMNOP';
  const dir = proyecto({ [`src/${llave}/a.js`]: 'x\n', [`src/${llave}/b.js`]: 'y\n' });
  const r = armarMapa(dir);
  assert.ok(!r.texto.includes(llave));
  assert.ok(!JSON.stringify(r.mapa).includes(llave));
});

test('sale 1 si zonas y NO ABRIR no caben en los primeros 1,800 caracteres', () => {
  const zonas = [...Array(5)].map((_, i) => `${String(i).repeat(1)}${'z'.repeat(180)}/${'y'.repeat(180)}`);
  const dir = proyecto(Object.fromEntries(zonas.map((z) => [`${z}/a.js`, 'x\n'])));
  const r = correr(['--raiz', dir, '--zonas', zonas.join(','), '--escribir']);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /deben caber en 1800/);
  assert.ok(!fs.existsSync(path.join(dir, '.token-architect', 'MAP.md')));
});

// Escribe archivos dentro de .token-architect/ de un proyecto de prueba.
const ta = (dir, rel, contenido) => {
  fs.mkdirSync(path.dirname(path.join(dir, '.token-architect', rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, '.token-architect', rel), typeof contenido === 'string' ? contenido : JSON.stringify(contenido));
};

test('lenguaje «auto» y solo buscadores .py: el mapa usa los de Python que hay en disco', () => {
  const dir = proyecto({ 'app/main.py': 'import app.util\n', 'app/util.py': 'x = 1\n', 'app/vistas.py': 'y = 2\n' });
  ta(dir, 'config.json', { lenguaje_buscadores: 'auto', interprete: 'node' });
  for (const b of ['donde', 'texto']) ta(dir, `buscar/${b}.py`, '# buscador\n');
  ta(dir, 'indice/meta.json', { lenguaje: 'python', interprete: 'python3' });
  const r = armarMapa(dir);
  assert.doesNotMatch(r.texto, /todavía no se generan/);
  assert.match(r.texto, /`python3 -I \.token-architect\/buscar\/donde\.py <tema>`/);
  assert.match(r.texto, /`python3 -I \.token-architect\/buscar\/texto\.py Z`/);
  assert.doesNotMatch(r.texto, /node \.token-architect\/buscar\/donde/);
  assert.equal(r.mapa.lenguaje_buscadores, 'python');
});

test('NO ABRIR suma lo de config.json y los documentos personales; los nombres de tema aprobados se guardan', () => {
  const dir = proyecto({ ...app(), 'assets/logo.png': 'x', 'assets/fondo.png': 'y', 'datos/clientes.xlsx': 'z', 'datos/otra.xlsx': 'w' }, { radiografia: radio });
  ta(dir, 'config.json', { no_abrir: ['assets/'], nombres_temas: { 'src/pagos/': 'cobros con tarjeta' } });
  ta(dir, 'documentos.json', { fichas: [{ ruta: 'datos/clientes.xlsx', tipo: 'xlsx', personal: true }, { ruta: 'datos/otra.xlsx', tipo: 'xlsx', personal: false }] });
  ta(dir, 'documentos.md', '# Documentos\n');
  const r = armarMapa(dir);
  assert.equal(r.ok, true, r.avisos.join(' '));
  const rutas = r.mapa.no_abrir.map((n) => n.ruta);
  for (const x of ['dist/', 'assets/', 'datos/clientes.xlsx']) assert.ok(rutas.includes(x), x);
  assert.ok(!rutas.includes('datos/otra.xlsx'));
  assert.match(r.texto, /`assets\/` · no abrir \(lo elegiste tú\)/);
  assert.match(r.texto, /`datos\/clientes\.xlsx` · no abrir/);
  assert.ok(!r.mapa.temas.some((t) => t.ruta === 'assets/'), 'lo de NO ABRIR no sale como tema');
  assert.equal(r.mapa.temas.find((t) => t.ruta === 'src/pagos/').tema, 'cobros con tarjeta');
  assert.match(r.texto, /\.token-architect\/documentos\.md/);
  assert.match(r.texto, /Se regenera con la skill mapa-del-proyecto/);
  assert.doesNotMatch(r.texto, /Se regenera solo/);
});
