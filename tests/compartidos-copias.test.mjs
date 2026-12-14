// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// _estimar.mjs y _lenguajes.mjs: una sola escala y una sola tabla de lenguajes. Cada skill que los usa trae su copia
// (para funcionar sola después de «exportar») y todas tienen que ser iguales byte a byte. Además se fijan los valores
// del estimador: 2.5 / 2.6 / 1.7 caracteres por token y rango de 1.35.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS = path.join(RAIZ, 'skills');

function copias(nombre) {
  return fs.readdirSync(SKILLS)
    .map((s) => path.join(SKILLS, s, 'scripts', nombre))
    .filter((r) => fs.existsSync(r));
}

for (const nombre of ['_estimar.mjs', '_lenguajes.mjs']) {
  test(`${nombre}: todas las copias son iguales`, () => {
    const lista = copias(nombre);
    assert.ok(lista.length >= 1, `no encontré ninguna copia de ${nombre}`);
    const base = fs.readFileSync(lista[0]);
    for (const r of lista.slice(1)) assert.ok(base.equals(fs.readFileSync(r)), `${path.relative(RAIZ, r)} no es igual a ${path.relative(RAIZ, lista[0])}`);
  });
}

test('_estimar: divisores propios, rango y binarios sin convertir', async () => {
  const e = await import(path.join(SKILLS, 'radiografia', 'scripts', '_estimar.mjs'));
  assert.deepEqual({ ...e.CARACTERES_POR_TOKEN }, { prosa: 2.5, codigo: 2.6, datos: 1.7 });
  assert.equal(e.MARGEN, 1.35);
  assert.deepEqual(e.estimar(2500, 'prosa'), { tokens: 1000, minimo: 741, tipo: 'prosa' });
  assert.equal(e.estimar(2600, 'codigo').tokens, 1000);
  assert.equal(e.estimar(1700, 'datos').tokens, 1000);
  assert.equal(e.estimar(100, 'binario').tokens, null);
  assert.equal(e.tipoDeContenido('src/a.ts'), 'codigo');
  assert.equal(e.tipoDeContenido('logs/app.log.1'), 'datos');
  assert.equal(e.tipoDeContenido('CLAUDE.md'), 'prosa');
  assert.equal(e.tipoDeContenido('foto.PNG'), 'binario');
  // Nunca «caracteres entre 4»: con 4,000 caracteres de prosa salen 1,600 tokens, no 1,000.
  assert.equal(e.estimar(4000, 'prosa').tokens, 1600);
  // Caracteres Unicode de un Buffer sin decodificar: «ñandú» son 5.
  assert.equal(e.caracteresDeBuffer(Buffer.from('ñandú')), 5);
  assert.equal(e.lineasDeBuffer(Buffer.from('a\nb\nc')), 3);
  assert.equal(e.lineasDeBuffer(Buffer.from('a\nb\n')), 2);
});

test('_lenguajes: tipo de proyecto, escala y paquetes de workspaces', async () => {
  const l = await import(path.join(SKILLS, 'radiografia', 'scripts', '_lenguajes.mjs'));
  assert.equal(l.tipoDeProyecto(['a.py', 'b.py', 'README.md']), 'codigo');
  assert.equal(l.tipoDeProyecto([...Array(20)].map((_, i) => `doc${i}.pdf`).concat(['x.py'])), 'documentos');
  assert.equal(l.escalaDe(299, 'codigo'), 'chico');
  assert.equal(l.escalaDe(300, 'codigo'), 'mediano');
  assert.equal(l.escalaDe(3001, 'codigo'), 'grande');
  assert.equal(l.escalaDe(10, 'codigo', [{}, {}]), 'grande');
  assert.equal(l.escalaDe(10, 'documentos'), 'documentos');
  assert.equal(l.dominante(l.contarLenguajes(['a.ts', 'b.tsx', 'c.py'])), 'typescript');
});
