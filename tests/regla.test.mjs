// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// regla-del-mapa/regla.mjs: sin --si no escribe; el ejemplo de la entrevista (perfil normal, regla en
// CLAUDE.local.md, 3 zonas) pasa por armar-mapa, generar-buscadores y regla; el bloque se reemplaza sin duplicar; el
// settings.local.json se combina sin perder lo previo; cada perfil pone lo suyo; el settings compartido sale 1; sin
// mapa sale 1; settings.local.json roto no se toca. Proyecto ficticio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ponerBloque, reglaDeny, combinarSettings, reglasPersona, permisosDeReglas, INICIO, FIN, TOPE_REGLA } from '../skills/regla-del-mapa/scripts/regla.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const S = (skill, script) => path.join(RAIZ, 'skills', skill, 'scripts', script);
const node = (script, args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const regla = (args) => node(S('regla-del-mapa', 'regla.mjs'), args);

// Proyecto con mapa y buscadores reales, armado con los scripts del plugin.
function listo(perfil = 'normal') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'regla-'));
  const archivos = {
    'src/pagos/cobro.js': 'export function cobrar() {}\n',
    'src/pagos/webhook.js': 'export const w = 1;\n',
    'src/auth/sesion.js': 'export class Sesion {}\n',
    'src/lib/db.js': 'export const db = 1;\n',
    'dist/app.js': 'x\n',
    '.claude/agents/explorador.md': '---\nname: explorador\n---\nBuscas por la sesión principal.\n',
  };
  for (const [rel, c] of Object.entries(archivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), c);
  }
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.mkdirSync(path.join(dir, '.token-architect'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.token-architect', 'permisos.json'), JSON.stringify({ perfil, monitor: 'no' }));
  fs.writeFileSync(path.join(dir, '.token-architect', 'config.json'), JSON.stringify({ ubicacion_regla: 'CLAUDE.local.md', zonas_calientes: ['src/pagos', 'src/auth', 'src/lib'] }));
  assert.equal(node(S('radiografia', 'radiografia.mjs'), ['--raiz', dir, '--escribir']).status, 0);
  const m = node(S('mapa-del-proyecto', 'armar-mapa.mjs'), ['--raiz', dir, '--zonas', 'src/pagos,src/auth,src/lib', '--escribir']);
  assert.equal(m.status, 0, m.stdout);
  assert.equal(node(S('crear-buscadores', 'generar-buscadores.mjs'), ['--raiz', dir, '--lenguaje', 'node', '--escribir']).status, 0);
  return dir;
}
const leer = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

test('--help 0; --destino raro 2; settings compartido 1', () => {
  assert.equal(regla(['--help']).status, 0);
  assert.equal(regla(['--destino', 'otro.md']).status, 2);
  const r = regla(['--destino', '.claude/settings.json']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /compartido/);
});

test('sin mapa ni buscadores sale 1 y no escribe', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'regla-vacio-'));
  const r = regla(['--raiz', dir, '--si']);
  assert.equal(r.status, 1);
  assert.ok(!fs.existsSync(path.join(dir, 'CLAUDE.local.md')));
});

test('ejemplo de la entrevista: perfil normal, CLAUDE.local.md y 3 zonas pasan de punta a punta', () => {
  const dir = listo('normal');
  const mapa = leer(dir, '.token-architect/MAP.md');
  for (const z of ['src/pagos/', 'src/auth/', 'src/lib/']) assert.ok(mapa.slice(0, 1800).includes(z), z);
  const plan = regla(['--raiz', dir, '--json']);
  assert.equal(plan.status, 0, plan.stdout);
  const j = JSON.parse(plan.stdout);
  assert.equal(j.destino, 'CLAUDE.local.md');
  assert.ok(j.regla.caracteres <= TOPE_REGLA);
  assert.ok(j.regla.lineas <= 6);
  assert.ok(!fs.existsSync(path.join(dir, 'CLAUDE.local.md')), 'sin --si no se escribe');
  const r = regla(['--raiz', dir, '--si', '--json']);
  assert.equal(r.status, 0, r.stdout);
  const local = leer(dir, 'CLAUDE.local.md');
  assert.ok(local.startsWith(INICIO));
  assert.match(local, /node \.token-architect\/buscar\/donde\.mjs <tema>/);
  assert.match(local, /Perfil de permisos de Token Architect: normal\./);
  const s = JSON.parse(leer(dir, '.claude/settings.local.json'));
  assert.ok(s.permissions.deny.includes('Read(./.env)'));
  assert.ok(s.permissions.deny.includes('Read(./dist/**/*)'));
  assert.deepEqual(s.permissions.ask, ['Bash(rm:*)', 'Bash(mv:*)']);
  assert.ok(!('allow' in s.permissions));
  assert.match(leer(dir, '.claude/agents/explorador.md'), /`dist\/`/);
  // Segunda vez: todo al día, nada duplicado.
  const otra = JSON.parse(regla(['--raiz', dir, '--si', '--json']).stdout);
  assert.deepEqual(otra.escritos, []);
  assert.equal(leer(dir, 'CLAUDE.local.md').split(INICIO).length, 2);
});

test('perfil estricto: sin deny de NO ABRIR y todo pide «sí»; suelto: sin ask', () => {
  const e = JSON.parse(regla(['--raiz', listo('estricto'), '--json']).stdout);
  const settingsE = JSON.parse(e.cambios.find((c) => c.archivo === '.claude/settings.local.json').despues);
  assert.ok(!settingsE.permissions.deny.some((d) => d.includes('dist')));
  assert.ok(e.cambios.every((c) => c.requiere_si));
  const s = JSON.parse(regla(['--raiz', listo('suelto'), '--json']).stdout);
  const settingsS = JSON.parse(s.cambios.find((c) => c.archivo === '.claude/settings.local.json').despues);
  assert.equal(settingsS.permissions.ask, undefined);
  assert.ok(settingsS.permissions.deny.includes('Read(./dist/**/*)'));
});

test('settings.local.json previo se combina; uno roto no se toca', () => {
  const dir = listo('normal');
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'settings.local.json'), JSON.stringify({ model: 'zz', permissions: { deny: ['Read(./privado/**)'] } }));
  assert.equal(regla(['--raiz', dir, '--si']).status, 0);
  const s = JSON.parse(leer(dir, '.claude/settings.local.json'));
  assert.equal(s.model, 'zz');
  assert.equal(s.permissions.deny[0], 'Read(./privado/**)');
  const respaldos = fs.readdirSync(path.join(dir, '.token-architect', 'respaldos'));
  assert.equal(respaldos.length, 1);
  fs.writeFileSync(path.join(dir, '.claude', 'settings.local.json'), '{ roto');
  const r = regla(['--raiz', dir, '--si']);
  assert.equal(r.status, 1);
  assert.equal(leer(dir, '.claude/settings.local.json'), '{ roto');
});

test('CLAUDE.md compartido pide «sí» y conserva lo que ya tenía', () => {
  const dir = listo('suelto');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Equipo\nRegla del equipo.\n');
  const j = JSON.parse(regla(['--raiz', dir, '--destino', 'CLAUDE.md', '--json']).stdout);
  assert.equal(j.cambios[0].requiere_si, true);
  assert.equal(regla(['--raiz', dir, '--destino', 'CLAUDE.md', '--si']).status, 0);
  const t = leer(dir, 'CLAUDE.md');
  assert.ok(t.startsWith('# Equipo\nRegla del equipo.\n'));
  assert.ok(t.includes(FIN));
});

test('piezas: bloque, deny y combinación', () => {
  assert.equal(ponerBloque('a\n' + INICIO + '\nviejo\n' + FIN + '\nb\n', 'nuevo'), `a\n${INICIO}\nnuevo\n${FIN}\nb\n`);
  assert.equal(reglaDeny({ ruta: 'dist/', carpeta: true }), 'Read(./dist/**/*)');
  assert.equal(reglaDeny({ ruta: 'assets/*.svg', carpeta: false }), 'Read(./assets/*.svg)');
  assert.equal(reglaDeny({ ruta: 'logs/a.log', carpeta: false }), 'Read(./logs/a.log)');
  assert.deepEqual(combinarSettings({ permissions: { deny: ['x'] } }, { deny: ['x', 'y'], ask: [] }).permissions.deny, ['x', 'y']);
});

test('buscadores .py con interprete «node» en config: la regla usa Python, nunca «node -I»', () => {
  const dir = listo('normal');
  const cfg = path.join(dir, '.token-architect', 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), interprete: 'node', lenguaje_buscadores: 'auto' }));
  const buscar = path.join(dir, '.token-architect', 'buscar');
  for (const f of fs.readdirSync(buscar)) fs.renameSync(path.join(buscar, f), path.join(buscar, f.replace(/\.mjs$/, '.py')));
  fs.rmSync(path.join(dir, '.token-architect', 'indice', 'meta.json'));
  const j = JSON.parse(regla(['--raiz', dir, '--json']).stdout);
  assert.match(j.regla.texto, /(python3|py) -I \.token-architect\/buscar\/donde\.py <tema>/);
  assert.doesNotMatch(j.regla.texto, /node -I/);
});

test('NO ABRIR de config.json y documentos personales pasan a deny', () => {
  const dir = listo('normal');
  const cfg = path.join(dir, '.token-architect', 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), no_abrir: ['assets/'] }));
  fs.writeFileSync(path.join(dir, '.token-architect', 'documentos.json'), JSON.stringify({ fichas: [{ ruta: 'datos/clientes.xlsx', personal: true }] }));
  const r = regla(['--raiz', dir, '--si', '--json']);
  assert.equal(r.status, 0, r.stdout);
  const s = JSON.parse(leer(dir, '.claude/settings.local.json'));
  for (const d of ['Read(./assets/**/*)', 'Read(./datos/clientes.xlsx)', 'Read(./dist/**/*)']) assert.ok(s.permissions.deny.includes(d), d);
});

test('las reglas de la entrevista van dentro del bloque (se cargan siempre), sobreviven al rehacerlo y las rutas pasan a permisos', () => {
  const dir = listo('estricto');
  fs.mkdirSync(path.join(dir, 'db', 'migraciones'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'db', 'migraciones', '001.sql'), 'x\n');
  fs.mkdirSync(path.join(dir, 'privado'), { recursive: true });
  const cfg = path.join(dir, '.token-architect', 'config.json');
  const reglas = ['No tocar nada de db/migraciones/ sin preguntarme.', 'Nunca edites `src/lib/db.js`.', 'No abras privado/ por nada.', 'Respuestas cortas.'];
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), reglas }));
  for (let i = 0; i < 2; i++) assert.equal(regla(['--raiz', dir, '--si', '--json']).status, 0);
  const local = leer(dir, 'CLAUDE.local.md');
  assert.equal(local.split(INICIO).length, 2, 'un solo bloque aunque se corra dos veces');
  const adentro = local.slice(local.indexOf(INICIO), local.indexOf(FIN));
  for (const r of reglas) assert.ok(adentro.includes(`- ${r}`), r);
  assert.ok(adentro.indexOf('MAP.md') < adentro.indexOf('Reglas que dictaste'), 'primero la regla del mapa');
  const p = JSON.parse(leer(dir, '.claude/settings.local.json')).permissions;
  assert.ok(p.ask.includes('Edit(./db/migraciones/**)'), 'sin preguntarme → ask');
  assert.ok(p.deny.includes('Edit(./src/lib/db.js)'), 'nunca → deny');
  assert.ok(p.deny.includes('Read(./privado/**)'), 'no abras → deny Read');
  assert.ok(!p.deny.some((x) => x.includes('dist')), 'en estricto sigue sin deny de NO ABRIR');
});

test('reglasPersona y permisosDeReglas: limpian, topan y solo usan rutas que existen', () => {
  assert.deepEqual(reglasPersona({ reglas: '«REGLAS»' }), []);
  assert.deepEqual(reglasPersona({ reglas: ['  ', '[FALTA: x]', '- una\nregla'] }), ['una regla']);
  assert.equal(reglasPersona({ reglas: Array(12).fill('r') }).length, 8);
  assert.equal(reglasPersona({ reglas: ['x'.repeat(300)] })[0].length, 200);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reglas-'));
  fs.mkdirSync(path.join(dir, 'db'));
  const r = permisosDeReglas(dir, ['No toques db/ sin avisar', 'Nunca toques fantasma/ ni ../fuera/', 'Nunca, jamás, toques db/ sin preguntarme']);
  assert.deepEqual(r, { deny: [], ask: ['Edit(./db/**)'] });
});

test('revisión final: mudar la regla a otro archivo la saca del anterior (solo el bloque) y lo anota en config.json', () => {
  const dir = listo('normal');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), `# Mío\nantes\n\n${INICIO}\nregla vieja\n${FIN}\ndespués\n`);
  const r = regla(['--raiz', dir, '--destino', 'CLAUDE.local.md', '--si', '--json']);
  assert.equal(r.status, 0, r.stdout);
  const claude = leer(dir, 'CLAUDE.md');
  assert.ok(!claude.includes(INICIO));
  assert.match(claude, /# Mío\nantes\n/);
  assert.match(claude, /después/);
  assert.ok(leer(dir, 'CLAUDE.local.md').includes(INICIO));
  assert.equal(JSON.parse(leer(dir, '.token-architect/config.json')).ubicacion_regla, 'CLAUDE.local.md');
  // Hay respaldo del CLAUDE.md de antes.
  const resp = fs.readdirSync(path.join(dir, '.token-architect', 'respaldos')).find((x) => x.endsWith('-regla'));
  assert.ok(fs.readFileSync(path.join(dir, '.token-architect', 'respaldos', resp, 'CLAUDE.md'), 'utf8').includes('regla vieja'));
});
