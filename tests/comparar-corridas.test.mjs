// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// antes-y-despues/comparar-corridas.mjs: suma el uso una vez por respuesta aunque el transcript la repita; cuenta
// herramientas y búsquedas antes de la primera edición; encuentra el transcript de un resultado de «claude -p»; sale 1
// con menos de 3 corridas, con tareas distintas o con un archivo que no es corrida; dice «no es clara» cuando los
// rangos se enciman; nunca copia el contenido de la conversación al reporte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analizarTranscript, mediana, resumirVariante, veredicto, leerCorrida, buscarTranscript } from '../skills/antes-y-despues/scripts/comparar-corridas.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RAIZ, 'skills', 'antes-y-despues', 'scripts', 'comparar-corridas.mjs');
const TAREA = 'explícame dónde se calcula el total del carrito';
const SECRETO_DEL_PROYECTO = 'contenido-privado-del-archivo-que-no-debe-salir';

/** Transcript de juguete: la tarea, N búsquedas, una lectura, y uso que se repite en dos líneas de la misma respuesta. */
function transcript({ entrada = 1000, cache = 5000, salida = 200, busquedas = 3, tarea = TAREA, editar = false }) {
  const l = [{ type: 'user', message: { role: 'user', content: tarea } }];
  const uso = { input_tokens: entrada, cache_creation_input_tokens: 0, cache_read_input_tokens: cache, output_tokens: salida };
  const herramientas = [];
  for (let i = 0; i < busquedas; i++) herramientas.push({ type: 'tool_use', id: `b${i}`, name: 'Bash', input: { command: 'grep -rn total src' } });
  herramientas.push({ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/p/src/carrito.ts' } });
  if (editar) herramientas.push({ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: '/p/src/carrito.ts' } }, { type: 'tool_use', id: 'g9', name: 'Grep', input: { pattern: 'x' } });
  l.push({ type: 'assistant', message: { id: 'msg_1', usage: uso, content: [{ type: 'text', text: 'pienso' }] } });
  l.push({ type: 'assistant', message: { id: 'msg_1', usage: uso, content: herramientas } });
  l.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'r1', content: SECRETO_DEL_PROYECTO }] } });
  l.push({ type: 'assistant', message: { id: 'msg_2', usage: { ...uso, input_tokens: 10 }, content: [{ type: 'text', text: 'listo' }] } });
  return `${l.map((x) => JSON.stringify(x)).join('\n')}\nlínea rota que se ignora\n`;
}
function corridas(prefijo, n, opciones) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), `${prefijo}-`));
  return Array.from({ length: n }, (_, i) => {
    const r = path.join(t, `${prefijo}-${i + 1}.jsonl`);
    fs.writeFileSync(r, transcript(typeof opciones === 'function' ? opciones(i) : opciones));
    return r;
  });
}
const correr = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('--help sale 0; sin --sin/--con, opción rara o archivo inexistente salen 2', () => {
  assert.equal(correr(['--help']).status, 0);
  assert.equal(correr(['--sin', 'a']).status, 2);
  assert.equal(correr(['--rara']).status, 2);
  assert.equal(correr(['--sin', '/no/existe.json', '--con', '/no/existe2.json']).status, 2);
});

test('mediana con pares e impares; ignora no números', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([null, 5, NaN]), 5);
  assert.equal(mediana([]), null);
});

test('el uso de una respuesta repetida cuenta una sola vez; búsquedas antes de editar', () => {
  const a = analizarTranscript(transcript({ busquedas: 4, editar: true }));
  assert.equal(a.respuestas, 2);
  assert.equal(a.uso.input_tokens, 1010);
  assert.equal(a.uso.cache_read_input_tokens, 10000);
  assert.deepEqual(a.herramientas, { Bash: 4, Read: 1, Edit: 1, Grep: 1 });
  assert.equal(a.busquedasAntes, 4, 'el Grep después de editar no cuenta');
  assert.match(a.tarea, /^[0-9a-f]{12}$/);
});

test('una comparación válida con ahorro claro sale 0 y lo dice; el reporte no trae contenido', () => {
  const sin = corridas('sin', 3, (i) => ({ entrada: 5000 + i * 100, cache: 40000, busquedas: 8 }));
  const con = corridas('con', 3, (i) => ({ entrada: 1000 + i * 100, cache: 9000, busquedas: 1 }));
  const r = correr(['--sin', sin.join(','), '--con', con.join(','), '--json']);
  assert.equal(r.status, 0, r.stdout);
  const j = JSON.parse(r.stdout);
  assert.equal(j.veredicto.clara, true);
  assert.ok(j.veredicto.cambioEntrada < 0);
  assert.equal(j.variantes.sin.busquedasAntes.mediana, 8);
  assert.doesNotMatch(r.stdout, new RegExp(SECRETO_DEL_PROYECTO));
  assert.doesNotMatch(r.stdout, /carrito/);
});

test('rangos que se enciman: «no es clara»', () => {
  const sin = corridas('sin', 3, (i) => ({ entrada: [1000, 3000, 5000][i] }));
  const con = corridas('con', 3, (i) => ({ entrada: [2000, 2500, 6000][i] }));
  const r = correr(['--sin', sin.join(','), '--con', con.join(',')]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /La diferencia no es clara/);
});

test('menos de 3 corridas, tareas distintas o un archivo que no es corrida salen 1 y no guardan', () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'proy-'));
  fs.mkdirSync(path.join(t, '.token-architect'));
  const pocas = correr(['--sin', corridas('sin', 2, {}).join(','), '--con', corridas('con', 3, {}).join(','), '--raiz', t, '--escribir']);
  assert.equal(pocas.status, 1);
  assert.match(pocas.stdout, /«sin» tiene 2 corrida/);
  assert.equal(fs.existsSync(path.join(t, '.token-architect', 'mediciones')), false);
  const distintas = correr(['--sin', corridas('sin', 3, {}).join(','), '--con', corridas('con', 3, { tarea: 'otra tarea distinta' }).join(',')]);
  assert.equal(distintas.status, 1);
  assert.match(distintas.stdout, /no son de la misma tarea/);
  const basura = path.join(t, 'basura.json');
  fs.writeFileSync(basura, '[]');
  const b = correr(['--sin', [...corridas('sin', 3, {}), basura].join(','), '--con', corridas('con', 3, {}).join(',')]);
  assert.equal(b.status, 1, 'un archivo que no es corrida invalida la comparación');
  assert.match(b.stdout, /basura\.json: no trae «usage»|basura\.json: no parece un transcript/);
});

test('resultado de «claude -p»: toma el transcript por session_id y el costo que reporta', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'trans-'));
  fs.mkdirSync(path.join(base, '-p'));
  fs.writeFileSync(path.join(base, '-p', 'ses-1.jsonl'), transcript({ busquedas: 2 }));
  assert.equal(buscarTranscript(base, 'ses-1'), path.join(base, '-p', 'ses-1.jsonl'));
  assert.equal(buscarTranscript(base, '../x'), null);
  const res = path.join(base, 'con-1.json');
  fs.writeFileSync(res, JSON.stringify({ type: 'result', session_id: 'ses-1', total_cost_usd: 0.42, usage: { input_tokens: 1 } }));
  const c = leerCorrida(res, base);
  assert.equal(c.transcript, true);
  assert.equal(c.costo, 0.42);
  assert.equal(c.uso.input_tokens, 1010, 'el transcript manda sobre el resumen');
  const sinTrans = path.join(base, 'con-2.json');
  fs.writeFileSync(sinTrans, JSON.stringify({ type: 'result', session_id: 'otra', usage: { input_tokens: 7, output_tokens: 3 } }));
  const d = leerCorrida(sinTrans, base);
  assert.equal(d.transcript, false);
  assert.equal(d.uso.input_tokens, 7);
  const error = path.join(base, 'con-3.json');
  fs.writeFileSync(error, JSON.stringify({ type: 'result', is_error: true, usage: { input_tokens: 7 } }));
  assert.match(leerCorrida(error, base).error, /terminó con error/);
});

test('--escribir guarda el reporte en .token-architect/mediciones/<fecha>.md sin pisar uno anterior', () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'proy-'));
  fs.mkdirSync(path.join(t, '.token-architect'));
  const args = ['--sin', corridas('sin', 3, { entrada: 9000 }).join(','), '--con', corridas('con', 3, { entrada: 100, cache: 10 }).join(','), '--raiz', t, '--escribir'];
  assert.equal(correr(args).status, 0);
  assert.equal(correr(args).status, 0);
  const archivos = fs.readdirSync(path.join(t, '.token-architect', 'mediciones')).sort();
  assert.equal(archivos.length, 2);
  assert.match(archivos[0], /^\d{4}-\d{2}-\d{2}(-2)?\.md$/);
  const md = fs.readFileSync(path.join(t, '.token-architect', 'mediciones', archivos[0]), 'utf8');
  assert.match(md, /mediana \/ peor caso/);
  assert.match(md, /No es una promesa/);
});

test('veredicto: más llamadas evitadas pero más costo lo advierte', () => {
  const v = (entrada, llamadas, costo) => ({ entrada: { mediana: entrada, peor: entrada, mejor: entrada }, llamadas: { mediana: llamadas }, costo: { mediana: costo } });
  const r = veredicto(v(1000, 10, 0.1), v(1000, 4, 0.2));
  assert.match(r.notas.join(), /menos llamadas no es menos gasto/);
  assert.equal(veredicto({ entrada: { mediana: null } }, { entrada: { mediana: 1 } }).clara, false);
  assert.equal(resumirVariante([]).corridas, 0);
});

test('revisión final: con menos de 3 corridas no hay lectura ni porcentaje, aunque los números parezcan claros', () => {
  const sin = corridas('sin', 1, { entrada: 9000 });
  const con = corridas('con', 1, { entrada: 1000 });
  const r = correr(['--sin', sin.join(','), '--con', con.join(','), '--json']);
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.veredicto.clara, false);
  assert.equal(j.veredicto.cambioEntrada, null);
  const texto = correr(['--sin', sin.join(','), '--con', con.join(',')]).stdout;
  assert.match(texto, /Sin lectura/);
  assert.doesNotMatch(texto, /\*\*Lectura:\*\*[^\n]*%/);
});
