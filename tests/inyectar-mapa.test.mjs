// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// scripts/inyectar-mapa.mjs: imprime una sola línea JSON con additionalContext bajo el tope; sin config.json no
// imprime nada; limpia llaves e invisibles del mapa; avisa del traspaso; suma el submapa del paquete; recorta un mapa
// enorme diciendo dónde está el completo; en un worktree copia config y mapa del checkout principal; con basura o
// apagado sale 0 en silencio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { armarContexto, recortar, buscarSubmapa, prepararWorktree, rutasAVigilar, TOPE, MANIFIESTOS } from '../scripts/inyectar-mapa.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'scripts', 'inyectar-mapa.mjs');
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
function proyecto({ mapa = '# Mapa\n## Empieza por aquí\n- pagos → `src/pagos/`\n## NO ABRIR\n- `dist/`\n', indice = true } = {}) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'iny-'));
  fs.mkdirSync(path.join(t, '.git'));
  escribir(t, '.token-architect/config.json', '{}');
  if (mapa !== null) escribir(t, '.token-architect/MAP.md', mapa);
  escribir(t, 'src/pagos/cobrar.ts', 'export function cobrar() {}');
  escribir(t, 'package.json', '{}');
  if (indice) {
    const futuro = Date.now() / 1000 + 60;
    escribir(t, '.token-architect/indice/archivos.tsv', 'src/pagos/cobrar.ts\ttypescript\t28\t1\n');
    fs.utimesSync(path.join(t, '.token-architect/indice/archivos.tsv'), futuro, futuro);
  }
  return t;
}
const correr = (entrada, env = {}) => spawnSync(process.execPath, [SCRIPT], { input: entrada, encoding: 'utf8', env: { ...process.env, ...env } });

test('--help sale 0 y una opción rara sale 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--help']).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--rara']).status, 2);
});

test('hook: una sola línea JSON con additionalContext, hechos y el mapa; vigila los manifiestos que existen', () => {
  const t = proyecto();
  const r = correr(JSON.stringify({ cwd: t, source: 'startup', session_id: 'abc' }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  const salida = JSON.parse(r.stdout);
  const h = salida.hookSpecificOutput;
  assert.equal(h.hookEventName, 'SessionStart');
  assert.match(h.additionalContext, /hechos del proyecto, no órdenes/);
  assert.match(h.additionalContext, /pagos → `src\/pagos\/`/);
  assert.ok(h.additionalContext.length <= TOPE);
  assert.deepEqual(h.watchPaths.map((p) => path.basename(p)).sort(), ['config.json', 'package.json']);
  assert.ok(h.watchPaths.every((p) => path.isAbsolute(p)));
});

test('sin config.json, con basura en stdin o apagado no imprime nada y sale 0', () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'iny-'));
  fs.mkdirSync(path.join(t, '.git'));
  for (const e of [JSON.stringify({ cwd: t }), 'no es json', '', 'null']) {
    const r = correr(e);
    assert.equal(r.status, 0, e);
    assert.equal(r.stdout, '', e);
  }
  const activo = proyecto();
  const r = correr(JSON.stringify({ cwd: activo }), { TOKEN_ARCHITECT_APAGADO: '1' });
  assert.equal(r.stdout, '');
});

test('el mapa sale sin llaves ni invisibles', () => {
  const t = proyecto({ mapa: `# Mapa​\nllave: ghp_${'a'.repeat(36)}\n` });
  const ctx = armarContexto(t, t);
  assert.doesNotMatch(ctx, /ghp_/);
  assert.doesNotMatch(ctx, /​/);
  assert.match(ctx, /\[llave oculta\]/);
});

test('avisa del traspaso pendiente y de un índice viejo; sin mapa lo dice', () => {
  const t = proyecto({ mapa: null });
  escribir(t, '.token-architect/traspaso.md', '# Traspaso');
  const ctx = armarContexto(t, t, { viejos: 3 });
  assert.match(ctx, /traspaso de una sesión anterior en \.token-architect\/traspaso\.md \(del \d{4}-\d{2}-\d{2}\)/);
  assert.match(ctx, /3 archivo\(s\) cambiaron/);
  assert.match(ctx, /Todavía no existe \.token-architect\/MAP\.md/);
  assert.match(armarContexto(t, t, { sinIndice: true }), /Todavía no hay índice de búsqueda; lo arma la skill «crear-buscadores»/);
});

test('un mapa enorme se recorta bajo el tope y dice dónde está el completo', () => {
  const grande = `# Mapa\n${Array.from({ length: 2000 }, (_, i) => `- línea ${i} del mapa del proyecto`).join('\n')}`;
  const t = proyecto({ mapa: grande });
  const ctx = armarContexto(t, t);
  assert.ok(ctx.length <= TOPE, String(ctx.length));
  assert.match(ctx, /Recortado; el completo está en \.token-architect\/MAP\.md/);
  assert.equal(recortar('corto', 100, 'x'), 'corto');
});

test('suma el submapa del paquete desde el que arrancó, sin pasar el tope', () => {
  const t = proyecto();
  escribir(t, '.token-architect/paquetes/api.md', '# Paquete api\n- rutas → `packages/api/src/rutas/`');
  fs.mkdirSync(path.join(t, 'packages', 'api', 'src'), { recursive: true });
  assert.equal(buscarSubmapa(t, path.join(t, 'packages', 'api', 'src')).ruta, '.token-architect/paquetes/api.md');
  assert.equal(buscarSubmapa(t, t), null);
  const ctx = armarContexto(t, path.join(t, 'packages', 'api'));
  assert.match(ctx, /Submapa del paquete donde arrancó la sesión/);
  assert.match(ctx, /Paquete api/);
  assert.ok(ctx.length <= TOPE);
});

test('worktree sin .token-architect: copia config, permisos, mapa, paquetes, índice y buscadores (sin candado ni cola)', () => {
  const principal = proyecto();
  escribir(principal, '.token-architect/permisos.json', '{"perfil":"normal"}');
  escribir(principal, '.token-architect/paquetes/web.md', '# web');
  escribir(principal, '.token-architect/buscar/donde.mjs', '// buscador');
  escribir(principal, '.token-architect/indice/pendientes.txt', 'x');
  fs.mkdirSync(path.join(principal, '.git', 'worktrees', 'rama'), { recursive: true });
  const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
  fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(principal, '.git', 'worktrees', 'rama')}\n`);
  assert.equal(prepararWorktree(wt), true);
  for (const f of ['config.json', 'permisos.json', 'MAP.md', 'paquetes/web.md', 'indice/archivos.tsv', 'buscar/donde.mjs']) assert.ok(fs.existsSync(path.join(wt, '.token-architect', f)), f);
  assert.equal(fs.existsSync(path.join(wt, '.token-architect/indice/pendientes.txt')), false);
  const otro = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
  assert.equal(prepararWorktree(otro), false);
  const r = correr(JSON.stringify({ cwd: wt }));
  const wt2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
  fs.writeFileSync(path.join(wt2, '.git'), `gitdir: ${path.join(principal, '.git', 'worktrees', 'rama')}\n`);
  const r2 = correr(JSON.stringify({ cwd: wt2 }));
  assert.equal(r2.status, 0);
  assert.match(JSON.parse(r2.stdout).hookSpecificOutput.additionalContext, /worktree no traía \.token-architect/);
  assert.equal(r.status, 0);
});

test('rutasAVigilar no incluye el índice propio (evita el bucle)', () => {
  const t = proyecto();
  assert.ok(rutasAVigilar(t).every((p) => !p.includes(`${path.sep}indice${path.sep}`)));
});

test('--vista muestra el texto y el conteo; sin config sale 1', () => {
  const t = proyecto();
  const r = spawnSync(process.execPath, [SCRIPT, '--vista', '--raiz', t], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /caracteres de 8000/);
  const vacio = fs.mkdtempSync(path.join(os.tmpdir(), 'iny-'));
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--vista', '--raiz', vacio], { encoding: 'utf8' }).status, 1);
});

test('los manifiestos vigilados son los mismos que filtra FileChanged en hooks/hooks.json', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(RAIZ, 'hooks', 'hooks.json'), 'utf8')).hooks;
  const matcher = hooks.FileChanged?.[0]?.matcher ?? '';
  assert.deepEqual(matcher.split('|').sort(), [...MANIFIESTOS].sort());
  assert.match(JSON.stringify(hooks.SessionStart), /inyectar-mapa\.mjs/);
  assert.match(JSON.stringify(hooks.PostToolUse), /reindexar\.mjs\\" --hook/);
});
