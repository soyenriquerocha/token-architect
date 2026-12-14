#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// detectar-entorno.mjs: averigua qué intérpretes corren DE VERDAD en esta máquina (no basta con que el nombre exista
// en el PATH), si hay rg, Universal Ctags y git, cuál es el lenguaje del proyecto y su tamaño, y recomienda en qué
// lenguaje generar los buscadores. Nunca abre el diálogo de instalación de Apple ni la tienda de Windows: en macOS
// revisa xcode-select antes de confiar en /usr/bin/python3, y en Windows prueba «py» y luego «python», nunca «python3».
// Solo librería estándar, sin red.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encontrarRaiz, listarArchivos, leerArgs, salirUso } from './_base.mjs';
import { contarLenguajes, dominante, tipoDeProyecto, escalaDe, detectarPaquetes } from './_lenguajes.mjs';

// Python mínimo para los buscadores generados: 3.8 (lo más viejo que todavía traen sistemas en uso y que ya tiene
// todo lo que usa la plantilla).
export const PYTHON_MIN = [3, 8];
// Prueba de vida: el intérprete tiene que imprimir esta suma; un stub que abre un instalador no lo hace.
const PRUEBA = 'print(6*7, *__import__("sys").version_info[:2])';

const AYUDA = `detectar-entorno.mjs: qué intérpretes corren de verdad y en qué lenguaje conviene generar tus buscadores

Uso:
  node detectar-entorno.mjs [--raiz .] [--json]

Revisa: node, Python (macOS: xcode-select antes de /usr/bin/python3; Windows: py y luego python, nunca python3),
rg, Universal Ctags, git, lenguaje dominante, tipo y tamaño del proyecto. Recomienda: proyecto Python → Python; JS o
TS → Node; los dos → el que más pesa; carpeta de documentos u otro lenguaje → Node. Si el elegido no corre, usa el
otro; si no corre ninguno, lo dice y no se generan buscadores rotos.

Salida: 0 = hay un intérprete para los buscadores · 1 = no corre ninguno · 2 = error de uso.`;

/** Corre un comando sin shell, con tope de tiempo. Nunca lanza: si no existe, status null. */
export function ejecutarReal(cmd, args) {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 8000, windowsHide: true });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  } catch {
    return { status: null, stdout: '', stderr: '' };
  }
}

function probarPython(ejecutar, comando, previos = []) {
  const r = ejecutar(comando, [...previos, '-I', '-c', PRUEBA]);
  const m = /^42\s+(\d+)\s+(\d+)/.exec((r.stdout ?? '').trim());
  if (r.status !== 0 || !m) return null;
  const version = [Number(m[1]), Number(m[2])];
  const sirve = version[0] > PYTHON_MIN[0] || (version[0] === PYTHON_MIN[0] && version[1] >= PYTHON_MIN[1]);
  return { comando, args: previos, version: version.join('.'), sirve };
}

/** Busca un Python que corra. Devuelve { ok, comando, args, version, probados, nota }. */
export function buscarPython(ejecutar, plataforma) {
  const probados = [];
  let nota = null;
  const candidatos = [];
  if (plataforma === 'win32') {
    candidatos.push(['py', ['-3']], ['python', []]);
  } else if (plataforma === 'darwin') {
    // El mapa y la regla llaman a los buscadores con el nombre suelto «python3», así que solo cuenta el PRIMERO del
    // PATH: es el que va a correr. Probar otro (el de Homebrew detrás de /usr/bin) daría un «sí» falso: los
    // buscadores pasarían la prueba de humo y luego «python3» abriría el instalador de Apple. Si el primero no sirve,
    // se usa Node.
    const which = ejecutar('which', ['-a', 'python3']);
    const primero = (which.status === 0 ? which.stdout.split('\n').map((s) => s.trim()).filter(Boolean) : [])[0];
    const xcode = primero === '/usr/bin/python3' ? ejecutar('xcode-select', ['-p']).status === 0 : true;
    if (!primero) nota = 'No hay python3 en el PATH.';
    else if (!xcode) nota = 'No probé /usr/bin/python3 (el primero de tu PATH): sin las herramientas de desarrollo de Apple abre un instalador en vez de correr. Si tienes otro Python, ponlo antes en el PATH; mientras, los buscadores van en Node.';
    else candidatos.push([primero, []]);
  } else {
    candidatos.push(['python3', []], ['python', []]);
  }
  for (const [c, a] of candidatos) {
    probados.push([c, ...a].join(' '));
    const p = probarPython(ejecutar, c, a);
    if (p?.sirve) return { ok: true, ...p, probados, nota };
    if (p && !p.sirve) nota = `${c} es Python ${p.version}; los buscadores piden ${PYTHON_MIN.join('.')} o más.`;
  }
  return { ok: false, comando: null, args: [], version: null, probados, nota };
}

/** Todo el diagnóstico. «ejecutar» y «plataforma» se pueden cambiar en las pruebas. */
export function detectar(raiz, { ejecutar = ejecutarReal, plataforma = process.platform } = {}) {
  const n = ejecutar('node', ['-e', 'process.stdout.write("42 " + process.version)']);
  const mNode = /^42 (v[\d.]+)/.exec(n.stdout ?? '');
  const node = { ok: n.status === 0 && !!mNode, version: mNode ? mNode[1] : null };
  const python = buscarPython(ejecutar, plataforma);
  const rgR = ejecutar('rg', ['--version']);
  const rg = { ok: rgR.status === 0, nota: rgR.status === 0 ? null : 'Claude Code trae su propio rg, pero no llega al PATH de un script: los buscadores usan su respaldo en librería estándar.' };
  const ct = ejecutar('ctags', ['--version']);
  const ctags = { ok: ct.status === 0 && /Universal Ctags/i.test(ct.stdout ?? ''), nota: ct.status === 0 && !/Universal Ctags/i.test(ct.stdout ?? '') ? 'El ctags instalado no es Universal Ctags; se usa el indexador propio.' : null };
  const gitR = ejecutar('git', ['--version']);
  const git = { ok: gitR.status === 0, repo: fs.existsSync(path.join(raiz, '.git')) };

  const archivos = listarArchivos(raiz);
  const lenguajes = contarLenguajes(archivos);
  const tipo = tipoDeProyecto(archivos);
  const paquetes = detectarPaquetes(raiz, archivos);
  const escala = escalaDe(archivos.length, tipo, paquetes);
  const py = lenguajes.python ?? 0;
  const js = (lenguajes.javascript ?? 0) + (lenguajes.typescript ?? 0);

  let preferido = 'node';
  let motivo;
  if (tipo === 'documentos') motivo = 'carpeta de documentos: Node lee zip y XML sin dependencias';
  else if (py && !js) { preferido = 'python'; motivo = 'proyecto en Python'; }
  else if (js && !py) motivo = 'proyecto en JavaScript o TypeScript';
  else if (py && js) { preferido = py > js ? 'python' : 'node'; motivo = `proyecto mixto: pesa más ${preferido === 'python' ? 'Python' : 'JS/TS'} (${Math.max(py, js)} contra ${Math.min(py, js)} archivos)`; }
  else motivo = dominante(lenguajes) ? `proyecto en ${dominante(lenguajes)}, sin intérprete propio: Node` : 'sin código de un lenguaje conocido: Node';

  const corre = { node: node.ok, python: python.ok };
  let lenguaje = corre[preferido] ? preferido : corre[preferido === 'node' ? 'python' : 'node'] ? (preferido === 'node' ? 'python' : 'node') : null;
  if (lenguaje && lenguaje !== preferido) motivo += `; ${preferido === 'node' ? 'Node' : 'Python'} no corre aquí, así que ${lenguaje === 'node' ? 'Node' : 'Python'}`;
  if (!lenguaje) motivo = 'no corre ni Node ni Python: instala uno (con tu «sí») antes de generar buscadores';

  return {
    ok: Boolean(lenguaje),
    plataforma,
    node,
    python,
    rg,
    ctags,
    git,
    proyecto: { archivos: archivos.length, lenguajes, lenguaje_dominante: dominante(lenguajes), tipo, escala, paquetes: paquetes.map((p) => p.ruta) },
    recomendacion: { lenguaje, preferido, motivo },
  };
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz'], ['json', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const r = detectar(o.raiz ? base : encontrarRaiz(base));
  if (o.json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else {
    const si = (x) => (x ? 'sí' : 'no');
    const l = [
      `Node: ${r.node.ok ? r.node.version : 'no corre'} · Python: ${r.python.ok ? `${r.python.version} (${[r.python.comando, ...r.python.args].join(' ')})` : 'no corre'} · rg: ${si(r.rg.ok)} · Universal Ctags: ${si(r.ctags.ok)} · git: ${si(r.git.ok)}${r.git.repo ? ' (repo)' : ''}`,
      `Proyecto: ${r.proyecto.archivos} archivos · tipo ${r.proyecto.tipo} · escala ${r.proyecto.escala}${r.proyecto.lenguaje_dominante ? ` · lenguaje ${r.proyecto.lenguaje_dominante}` : ''}`,
      `Buscadores en: ${r.recomendacion.lenguaje ?? 'ninguno'} (${r.recomendacion.motivo})`,
    ];
    for (const nota of [r.python.nota, r.rg.nota, r.ctags.nota].filter(Boolean)) l.push(`Nota: ${nota}`);
    process.stdout.write(l.join('\n') + '\n');
  }
  process.exit(r.ok ? 0 : 1);
}
