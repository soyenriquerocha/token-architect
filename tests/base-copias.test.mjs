// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// _base.mjs: todas las copias (una por skill que la usa y la de scripts/) son iguales byte a byte; la raíz se toma del
// cwd y respeta worktrees; los secretos nunca se listan; las llaves y los invisibles se limpian; el perfil por defecto
// es «estricto»; la fecha es local.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  encontrarRaiz, raizPrincipal, esSecreto, listarArchivos, limpiarTexto, tieneLlave, tieneInvisibles, fechaLocal,
  fechaHoraLocal, leerPerfil, relativa, activo, apagado,
} from '../scripts/_base.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COPIAS = [
  'scripts/_base.mjs',
  ...['indice-al-dia', 'salida-corta', 'carpeta-de-documentos', 'cerrar-sesion', 'antes-y-despues', 'rastro-de-lecturas']
    .map((s) => `skills/${s}/scripts/_base.mjs`),
];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'base-'));
const escribir = (base, rel, texto = 'x') => {
  fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
  fs.writeFileSync(path.join(base, rel), texto);
};

test('todas las copias de _base.mjs son iguales byte a byte', () => {
  const original = fs.readFileSync(path.join(RAIZ, COPIAS[0]));
  for (const c of COPIAS.slice(1)) {
    assert.ok(fs.existsSync(path.join(RAIZ, c)), `falta ${c}`);
    assert.ok(original.equals(fs.readFileSync(path.join(RAIZ, c))), `${c} es distinta de ${COPIAS[0]}`);
  }
});

test('esSecreto: .env y llaves sí; los de ejemplo no', () => {
  for (const s of ['.env', 'config/.env.local', '.env.production', '.envrc', 'id_rsa', 'a/id_ed25519.pub', 'cert.pem', 'credentials.json', '.npmrc', '.netrc', 'secrets/x.txt', '.aws/config', 'a/b/server.key']) {
    assert.equal(esSecreto(s), true, s);
  }
  for (const s of ['.env.example', 'a/.env.sample', '.env.template', 'src/env.ts', 'environment.md', 'README.md', 'llaves.md']) {
    assert.equal(esSecreto(s), false, s);
  }
});

test('encontrarRaiz sube hasta .token-architect o .git; sin ninguno devuelve el punto de partida', () => {
  const t = tmp();
  fs.mkdirSync(path.join(t, 'p', '.git'), { recursive: true });
  fs.mkdirSync(path.join(t, 'p', 'src', 'x'), { recursive: true });
  assert.equal(encontrarRaiz(path.join(t, 'p', 'src', 'x')), path.join(t, 'p'));
  fs.mkdirSync(path.join(t, 'p', 'src', '.token-architect'));
  assert.equal(encontrarRaiz(path.join(t, 'p', 'src', 'x')), path.join(t, 'p', 'src'));
  fs.mkdirSync(path.join(t, 'suelta'));
  assert.equal(encontrarRaiz(path.join(t, 'suelta')), path.join(t, 'suelta'));
});

test('raizPrincipal reconoce un worktree por su archivo .git y no confunde un repo normal', () => {
  const t = tmp();
  fs.mkdirSync(path.join(t, 'main', '.git', 'worktrees', 'otro'), { recursive: true });
  fs.mkdirSync(path.join(t, 'otro'));
  fs.writeFileSync(path.join(t, 'otro', '.git'), `gitdir: ${path.join(t, 'main', '.git', 'worktrees', 'otro')}\n`);
  assert.equal(raizPrincipal(path.join(t, 'otro')), path.join(t, 'main'));
  assert.equal(raizPrincipal(path.join(t, 'main')), null);
  fs.writeFileSync(path.join(t, 'raro'), '');
  fs.mkdirSync(path.join(t, 'r2'));
  fs.writeFileSync(path.join(t, 'r2', '.git'), 'no soy un gitdir');
  assert.equal(raizPrincipal(path.join(t, 'r2')), null);
});

test('listarArchivos sin git salta dependencias, .token-architect y secretos', () => {
  const t = tmp();
  for (const r of ['src/a.js', 'node_modules/x/i.js', '.token-architect/MAP.md', '.env', 'docs/.env.example', 'build/b.js']) escribir(t, r);
  assert.deepEqual(listarArchivos(t), ['docs/.env.example', 'src/a.js']);
});

test('limpiarTexto tapa llaves y quita invisibles', () => {
  const sucio = `hola​mundo sk-ant-${'a'.repeat(30)} AKIA${'B'.repeat(16)}`;
  const limpio = limpiarTexto(sucio);
  assert.equal(tieneInvisibles(limpio), false);
  assert.equal(tieneLlave(limpio), false);
  assert.match(limpio, /holamundo \[llave oculta\] \[llave oculta\]/);
  assert.equal(limpiarTexto(null), '');
});

test('fechas locales con el formato esperado', () => {
  const d = new Date(2026, 11, 14, 16, 35, 7);
  assert.equal(fechaLocal(d), '2026-12-14');
  assert.equal(fechaHoraLocal(d), '2026-12-14-163507');
});

test('leerPerfil: sin archivo o con basura es «estricto» y sin monitor; en estricto el monitor nunca se enciende', () => {
  const t = tmp();
  assert.deepEqual(leerPerfil(t), { perfil: 'estricto', monitor: false, instalado: false });
  escribir(t, '.token-architect/permisos.json', 'null');
  assert.equal(leerPerfil(t).perfil, 'estricto');
  escribir(t, '.token-architect/permisos.json', JSON.stringify({ perfil: 'estricto', monitor: 'sí' }));
  assert.equal(leerPerfil(t).monitor, false);
  escribir(t, '.token-architect/permisos.json', JSON.stringify({ perfil: 'normal', monitor: 'sí' }));
  assert.deepEqual(leerPerfil(t), { perfil: 'normal', monitor: true, instalado: true });
  escribir(t, '.token-architect/permisos.json', JSON.stringify({ perfil: 'todo-vale' }));
  assert.equal(leerPerfil(t).perfil, 'estricto');
});

test('relativa, activo y apagado', () => {
  const t = tmp();
  assert.equal(relativa(t, path.join(t, 'a', 'b.js')), 'a/b.js');
  assert.equal(relativa(t, path.join(t, '..', 'fuera.js')), null);
  assert.equal(relativa(t, t), null);
  assert.equal(activo(t), false);
  escribir(t, '.token-architect/config.json', '{}');
  assert.equal(activo(t), true);
  assert.equal(apagado({ TOKEN_ARCHITECT_APAGADO: '1' }), true);
  assert.equal(apagado({}), false);
});
