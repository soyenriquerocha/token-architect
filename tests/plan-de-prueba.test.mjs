// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// antes-y-despues/plan-de-prueba.mjs: no corre nada; arma 3 corridas «sin» (worktree + hooks apagados) y 3 «con», en
// modo plan y con salida JSON; las comillas aguantan una tarea con comilla simple y $(…); la tarea se valida (una
// línea, 10 a 240 caracteres, sin llaves); sin git la variante «sin» queda como [FALTA]; --lsp suma una variante;
// avisa si la regla viaja al worktree; el ejemplo de la entrevista pasa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { armarPlan, revisarTarea, comillas, tareaDeArchivo, avisosDeLimpieza } from '../skills/antes-y-despues/scripts/plan-de-prueba.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'antes-y-despues', 'scripts', 'plan-de-prueba.mjs');
// El ejemplo que recomienda la entrevista de «empezar» para TAREA_DE_PRUEBA, ya con un tema concreto.
const EJEMPLO = 'explícame dónde se calcula el total del carrito y qué archivos tocaría para cambiarlo';
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};
function proyecto(git = true) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-'));
  if (git) fs.mkdirSync(path.join(t, '.git'));
  fs.mkdirSync(path.join(t, '.token-architect'));
  return t;
}
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('--help sale 0; --corridas fuera de 3 a 5, opción rara o carpeta inexistente salen 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--corridas', '2', '--tarea', EJEMPLO]).status, 2);
  assert.equal(correr(['--corridas', '9', '--tarea', EJEMPLO]).status, 2);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--raiz', '/no/existe/de/verdad']).status, 2);
});

test('el ejemplo de la entrevista pasa el formato', () => {
  assert.deepEqual(revisarTarea(EJEMPLO), []);
});

test('revisarTarea: vacía, corta, larga, con salto, con ---, con llave o invisibles fallan', () => {
  assert.match(revisarTarea(undefined)[0], /falta/);
  assert.match(revisarTarea('corta').join(), /va de 10 a 240/);
  assert.match(revisarTarea('x'.repeat(241)).join(), /va de 10 a 240/);
  assert.match(revisarTarea('una tarea\ncon salto').join(), /una sola línea/);
  assert.match(revisarTarea('una tarea --- rara').join(), /---/);
  assert.match(revisarTarea(`busca la llave sk-ant-${'a'.repeat(30)}`).join(), /llave/);
  assert.match(revisarTarea('una tarea con​ invisible').join(), /invisibles/);
});

test('comillas de shell: todo literal', () => {
  assert.equal(comillas("it's"), `'it'\\''s'`);
  const r = spawnSync('sh', ['-c', `printf %s ${comillas("a'b $(echo no) `x`")}`], { encoding: 'utf8' });
  assert.equal(r.stdout, "a'b $(echo no) `x`");
});

test('el plan trae preparar, 3 «sin» con hooks apagados en el worktree, 3 «con», comparar y limpiar', () => {
  const t = proyecto();
  const p = armarPlan({ raiz: t, tarea: EJEMPLO, fecha: '2026-12-14' });
  const ids = p.pasos.map((s) => s.id);
  assert.deepEqual(ids, ['preparar', 'sin-1', 'sin-2', 'sin-3', 'con-1', 'con-2', 'con-3', 'limpiar']);
  for (const s of p.pasos.filter((x) => x.id.startsWith('sin'))) {
    assert.match(s.comando, /TOKEN_ARCHITECT_APAGADO=1 claude -p '/);
    assert.ok(s.comando.includes(p.worktree));
  }
  for (const s of p.pasos.filter((x) => /^(sin|con)-/.test(x.id))) {
    assert.match(s.comando, /--permission-mode plan --output-format json > '/);
    assert.equal(s.gasta, true);
    assert.doesNotMatch(s.comando, /\bfor\b|\bwhile\b|nohup|&\s*$/);
  }
  assert.match(p.pasos[0].comando, /worktree add --detach/);
  assert.match(p.comparar, /comparar-corridas\.mjs/);
  // Ruta absoluta real entre comillas: el plan guardado se corre desde la terminal, donde ${CLAUDE_SKILL_DIR} no existe.
  assert.doesNotMatch(p.comparar, /CLAUDE_SKILL_DIR/);
  const comparador = path.join(RAIZ, 'skills', 'antes-y-despues', 'scripts', 'comparar-corridas.mjs');
  assert.ok(p.comparar.startsWith(`node ${comillas(comparador)} `), p.comparar);
  assert.ok(fs.existsSync(comparador));
  assert.match(p.comparar, /--sin '.*sin-1\.json,.*sin-3\.json'/);
  assert.equal(path.basename(p.worktree), `${path.basename(t)}-sin-mapa`);
});

test('--lsp suma la variante con-sin-lsp; sin git la variante «sin» queda en [FALTA]', () => {
  const t = proyecto();
  const p = armarPlan({ raiz: t, tarea: EJEMPLO, lsp: true });
  assert.ok(p.variantes.some((v) => v.id === 'con-sin-lsp'));
  assert.ok(p.pasos.some((s) => /--disallowedTools LSP/.test(s.comando)));
  const sinGit = armarPlan({ raiz: proyecto(false), tarea: EJEMPLO, hayGit: false });
  assert.equal(sinGit.comparar, null);
  assert.equal(sinGit.variantes.length, 1);
  assert.match(sinGit.avisos.join(), /\[FALTA: variante «sin»/);
});

test('tarea desde .token-architect/mediciones/tarea.md, saltando títulos y comentarios', () => {
  const t = proyecto();
  escribir(t, '.token-architect/mediciones/tarea.md', `# Tarea de prueba\n<!-- fija -->\n\n- «${EJEMPLO}»\n`);
  assert.equal(tareaDeArchivo(t), EJEMPLO);
  const r = correr(['--raiz', t, '--json']);
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).tarea, EJEMPLO);
  assert.equal(tareaDeArchivo(proyecto()), null);
});

test('sin tarea sale 1; con --escribir deja el plan y la carpeta de corridas en .token-architect/mediciones/', () => {
  const t = proyecto();
  assert.equal(correr(['--raiz', t]).status, 1);
  const r = correr(['--raiz', t, '--tarea', EJEMPLO, '--escribir']);
  assert.equal(r.status, 0);
  const med = path.join(t, '.token-architect', 'mediciones');
  assert.ok(fs.readdirSync(med).some((n) => /^plan-\d{4}-\d{2}-\d{2}\.md$/.test(n)));
  assert.ok(fs.existsSync(path.join(med, 'corridas')));
  assert.match(r.stdout, /gasta tokens/);
});

test('avisa si la regla del mapa viaja al worktree «sin»', () => {
  const t = proyecto();
  escribir(t, 'CLAUDE.md', '# Proyecto\n<!-- token-architect:inicio -->\nregla\n<!-- token-architect:fin -->\n');
  escribir(t, '.claude/rules/token-architect.md', 'regla');
  assert.equal(avisosDeLimpieza(t).length, 2);
  assert.deepEqual(avisosDeLimpieza(proyecto()), []);
});

test('avisa si el explorador o la regla de trabajo están versionados y viajan al worktree «sin»', (t) => {
  const d = proyecto(false);
  const git = spawnSync('git', ['-C', d, 'init', '-q'], { encoding: 'utf8' });
  if (git.status !== 0) { t.skip('sin git en esta máquina'); return; }
  escribir(d, '.claude/agents/explorador.md', 'explorador');
  escribir(d, '.claude/rules/trabajo.md', 'trabajo');
  assert.deepEqual(avisosDeLimpieza(d), [], 'sin versionar no avisa');
  spawnSync('git', ['-C', d, 'add', '.claude'], { encoding: 'utf8' });
  const avisos = avisosDeLimpieza(d);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /explorador\.md/);
  assert.match(avisos[0], /trabajo\.md/);
});
