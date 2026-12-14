// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// arranque-ligero/arranque.mjs: suma CLAUDE.md con sus @imports (un correo no es import), reglas sin paths:, skills
// y MCP (solo nombre y tipo, nunca env); parte el CLAUDE.md en bloques con su destino; --si sin --mover sale 2; en
// perfil «estricto» no crea archivos fuera de .token-architect/; en «normal» muda, respalda y no pisa. HOME apunta a
// una carpeta de prueba para no leer la memoria real. Proyecto ficticio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { imports, partirEnBloques } from '../skills/arranque-ligero/scripts/arranque.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'arranque-ligero', 'scripts', 'arranque.mjs');

const CLAUDE = `# Proyecto Fulano
Reglas generales. Ver @docs/extra.md y escribe a fulano@ejemplo.mx

## Cómo desplegar
1. npm run build
2. npm test
3. revisa el reporte
4. git tag
5. git push --tags
6. espera la CI
7. npm publish
8. avisa al equipo

## Estructura
├── src/
├── docs/
├── tests/
├── scripts/
├── public/
└── config/

## Pagos
- En \`src/pagos/cobro.ts\` no cambies nada sin pruebas.
- \`src/pagos/webhook.ts\` valida firmas.
- \`src/pagos/tipos.ts\` es generado.

## Lecciones
- Cuando el servidor de pruebas no arranca casi siempre es porque el puerto quedó ocupado por otra corrida anterior
`;

function proyecto() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'arranque-'));
  const dir = path.join(base, 'p');
  const home = path.join(base, 'home');
  fs.mkdirSync(path.join(dir, '.claude', 'rules'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.claude', 'skills', 'uno'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), CLAUDE);
  fs.writeFileSync(path.join(dir, 'docs', 'extra.md'), 'importado\n');
  fs.writeFileSync(path.join(dir, '.claude', 'skills', 'uno', 'SKILL.md'), '---\nname: uno\ndescription: >-\n  Hace una cosa\n  muy útil\n---\nx\n');
  fs.writeFileSync(path.join(dir, '.claude', 'rules', 'general.md'), 'regla siempre\n');
  fs.writeFileSync(path.join(dir, '.claude', 'rules', 'zona.md'), '---\npaths:\n  - "src/**"\n---\nsolo en src\n');
  fs.writeFileSync(path.join(dir, '.mcp.json'), JSON.stringify({ mcpServers: { 'zz-notas': { type: 'stdio', command: 'x', env: { ZZ_TOKEN: 'valor-que-no-se-lee' } } } }));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  return { dir, home };
}
const correr = (args, { dir, home }) => spawnSync(process.execPath, [SCRIPT, '--raiz', dir, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });

test('--help sale 0; --si sin --mover sale 2; --mover con letras sale 2', () => {
  const p = proyecto();
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' }).status, 0);
  assert.equal(correr(['--si'], p).status, 2);
  assert.equal(correr(['--si', '--mover', 'dos'], p).status, 2);
});

test('imports: rutas sí, correos y código no', () => {
  assert.deepEqual(imports('Ver @docs/a.md y @~/notas.md; correo fulano@ejemplo.mx\n```\n@no/esto.md\n```'), ['docs/a.md', '~/notas.md']);
});

test('mide fuentes, MCP sin env y bloques con su destino', () => {
  const p = proyecto();
  const r = correr(['--json'], p);
  assert.equal(r.status, 1, r.stderr);
  const j = JSON.parse(r.stdout);
  const tipos = j.fuentes.map((f) => `${f.tipo}:${f.ruta}`);
  assert.ok(tipos.includes('proyecto:CLAUDE.md'));
  assert.ok(tipos.includes('import:docs/extra.md'));
  assert.ok(tipos.includes('regla-sin-paths:.claude/rules/general.md'));
  assert.ok(!tipos.some((t) => t.includes('zona.md')));
  assert.equal(j.fuentes.find((f) => f.tipo === 'skills').caracteres, 'Hace una cosa muy útil'.length);
  assert.deepEqual(j.mcp, [{ nombre: 'zz-notas', tipo: 'stdio', uso_aparente: false }]);
  assert.ok(!r.stdout.includes('valor-que-no-se-lee'));
  const etiquetas = j.claude_md.bloques.map((b) => b.etiqueta);
  assert.deepEqual(etiquetas, ['queda', 'procedimiento', 'arbol', 'zona', 'lecciones']);
  assert.equal(j.claude_md.bloques[3].destino, '.claude/rules/src-pagos.md');
  assert.ok(j.claude_md.lineas_despues < j.claude_md.lineas);
  assert.equal(j.total.tokens, j.fuentes.reduce((a, f) => a + f.estimado.tokens, 0));
});

test('perfil estricto: --si no crea nada fuera de .token-architect/ y no toca CLAUDE.md', () => {
  const p = proyecto();
  const r = correr(['--si', '--mover', '2,3,4'], p);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /estricto/);
  assert.equal(fs.readFileSync(path.join(p.dir, 'CLAUDE.md'), 'utf8'), CLAUDE);
  assert.ok(!fs.existsSync(path.join(p.dir, '.claude', 'skills', 'como-desplegar')));
});

test('--escribir con --mover deja la propuesta sin tocar el proyecto', () => {
  const p = proyecto();
  const r = correr(['--mover', '2', '--escribir', '--json'], p);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.ok(fs.existsSync(path.join(p.dir, j.propuesta, 'CLAUDE.md.propuesto')));
  assert.ok(fs.existsSync(path.join(p.dir, j.propuesta, 'destinos', '.claude', 'skills', 'como-desplegar', 'SKILL.md')));
  assert.equal(fs.readFileSync(path.join(p.dir, 'CLAUDE.md'), 'utf8'), CLAUDE);
});

test('perfil normal: muda, respalda, deja punteros y no pisa en la segunda vuelta', () => {
  const p = proyecto();
  fs.mkdirSync(path.join(p.dir, '.token-architect'), { recursive: true });
  fs.writeFileSync(path.join(p.dir, '.token-architect', 'permisos.json'), '{"perfil":"normal"}');
  const r = correr(['--si', '--mover', '2,3,4', '--json'], p);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.creados, ['.claude/skills/como-desplegar/SKILL.md', '.claude/rules/src-pagos.md']);
  const nuevo = fs.readFileSync(path.join(p.dir, 'CLAUDE.md'), 'utf8');
  assert.match(nuevo, /skill \/como-desplegar/);
  assert.doesNotMatch(nuevo, /├──/);
  assert.match(nuevo, /## Lecciones/);
  const skill = fs.readFileSync(path.join(p.dir, '.claude', 'skills', 'como-desplegar', 'SKILL.md'), 'utf8');
  assert.match(skill, /disable-model-invocation: true/);
  assert.match(skill, /7\. npm publish/);
  assert.match(fs.readFileSync(path.join(p.dir, '.claude', 'rules', 'src-pagos.md'), 'utf8'), /paths:\n {2}- "src\/pagos\/\*\*"/);
  assert.equal(fs.readFileSync(path.join(p.dir, j.respaldo, 'CLAUDE.md'), 'utf8'), CLAUDE);
  assert.match(fs.readFileSync(path.join(p.dir, j.respaldo, 'bloques-retirados.md'), 'utf8'), /├── src\//);
  // Segunda vuelta con el CLAUDE.md original: el destino ya existe y no se pisa.
  fs.writeFileSync(path.join(p.dir, 'CLAUDE.md'), CLAUDE);
  const otra = correr(['--si', '--mover', '2'], p);
  assert.equal(otra.status, 1);
  assert.match(otra.stdout, /ya existe y no se pisa/);
});

test('partirEnBloques: un bloque «queda» no tiene destino', () => {
  const b = partirEnBloques('# Hola\nUna regla corta.\n');
  assert.equal(b.length, 1);
  assert.equal(b[0].etiqueta, 'queda');
  assert.equal(b[0].destino, null);
});

test('los avisos de MCP y UserPromptSubmit no afirman costo por turno ni historial sin respaldo', () => {
  const p = proyecto();
  fs.writeFileSync(path.join(p.dir, '.claude', 'settings.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo hola' }] }] } }));
  const r = correr(['--json'], p);
  const j = JSON.parse(r.stdout);
  const avisos = JSON.stringify(j);
  assert.match(avisos, /búsqueda de herramientas diferida solo pesan los nombres/);
  assert.match(avisos, /UserPromptSubmit: si inyectan texto, entra a la conversación/);
  assert.ok(!/cobra sus definiciones en cada turno/.test(avisos));
  assert.ok(!/queda en el historial/.test(avisos));
});
