#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// generar-buscadores.mjs: escribe en .token-architect/buscar/ los buscadores del proyecto (donde, texto y, si hace
// falta, simbolo) en el lenguaje que encaje, rellenando plantillas propias, y arma el índice inicial en
// .token-architect/indice/ (rutas, temas, lista NO ABRIR y símbolos solo donde no hay LSP). Al final corre una
// consulta de humo con cada buscador. Lo generado no abre red ni instala nada. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, listarArchivos, limpiarTexto, fechaLocal, fechaHoraLocal, leerArgs, salirUso, leerJson, noAbrirCompleto } from './_base.mjs';
import { lenguajeDe, contarLenguajes, tipoDeProyecto, escalaDe, detectarPaquetes } from './_lenguajes.mjs';
import { detectar, ejecutarReal } from './detectar-entorno.mjs';

export const VERSION_INDICE = 1;
// Para el índice de símbolos solo se leen archivos de hasta 500 KB: más grande casi siempre es generado.
const SIMBOLOS_MAX_BYTES = 500 * 1024;
// Tope de símbolos por archivo (criterio propio: un archivo con más de 400 definiciones es una tabla generada).
const SIMBOLOS_POR_ARCHIVO = 400;
// Cuánto puede tardar cada consulta de humo antes de darla por rota.
const HUMO_MS = 20000;

const PLANTILLAS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'plantillas');

const AYUDA = `generar-buscadores.mjs: crea los buscadores de tu proyecto en .token-architect/buscar/

Uso:
  node generar-buscadores.mjs [--raiz .] [--lenguaje auto|node|python] [--escribir] [--json]

Buscadores: donde <tema> (de un tema a rutas, usando el mapa), texto <frase> (con rg si está en el PATH, si no en
librería estándar) y simbolo <nombre> (solo en proyectos de 300 archivos o más y para lenguajes sin LSP listo; usa
Universal Ctags si ya está instalado). Todos devuelven hasta 8 resultados con archivo:línea, respetan NO ABRIR y
nunca abren .env ni llaves. Lee .token-architect/mapa.json, radiografia.json, config.json, documentos.json y lsp.json
si existen. Un buscador que ya no toca (por ejemplo, los .mjs al pasar a Python) no se borra: se mueve a
.token-architect/respaldos/<fecha-hora>-buscadores/, por si lo habías personalizado.

  --lenguaje   auto (por defecto: el que recomienda detectar-entorno), node o python
  --escribir   escribe buscadores e índice y corre una consulta de humo con cada uno (sin esto, solo el plan)
  --json       salida en JSON

Salida: 0 = buscadores listos (o plan) · 1 = no hay intérprete o un buscador falló la prueba · 2 = error de uso.`;

// Definiciones por lenguaje para el índice de símbolos propio (respaldo cuando no hay Universal Ctags).
const DEFINICIONES = {
  javascript: [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(function)\*?\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:abstract\s+)?(class)\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/],
  python: [/^\s*(?:async\s+)?(def)\s+([A-Za-z_]\w*)/, /^\s*(class)\s+([A-Za-z_]\w*)/],
  go: [/^(func)\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, /^(type)\s+([A-Za-z_]\w*)/],
  rust: [/^\s*(?:pub(?:\([^)]*\))?\s+)?(fn|struct|enum|trait|type|mod)\s+([A-Za-z_]\w*)/],
  ruby: [/^\s*(def|class|module)\s+([\w.?!]+)/],
  php: [/^\s*(?:(?:public|private|protected|static|abstract|final)\s+)*(function|class|interface|trait)\s+([A-Za-z_]\w*)/],
  otro: [/\b(class|interface|enum|struct|fun|func|object)\s+([A-Za-z_]\w*)/],
};
DEFINICIONES.typescript = [...DEFINICIONES.javascript, /^\s*(?:export\s+)?(interface|type|enum)\s+([A-Za-z_$][\w$]*)/];

function definicionesDe(lang) {
  if (DEFINICIONES[lang]) return DEFINICIONES[lang];
  if (['java', 'kotlin', 'csharp', 'swift', 'scala', 'dart'].includes(lang)) return DEFINICIONES.otro;
  return null;
}

/** Símbolos con el indexador propio: [nombre, ruta, línea, clase]. */
export function simbolosPropios(raiz, archivos, lenguajesFuera = []) {
  const filas = [];
  for (const rel of archivos) {
    const lang = lenguajeDe(rel);
    if (!lang || lenguajesFuera.includes(lang)) continue;
    const defs = definicionesDe(lang);
    if (!defs) continue;
    let t;
    try {
      if (fs.statSync(path.join(raiz, rel)).size > SIMBOLOS_MAX_BYTES) continue;
      t = fs.readFileSync(path.join(raiz, rel), 'utf8');
    } catch { continue; }
    let n = 0;
    const lineas = t.split('\n');
    for (let i = 0; i < lineas.length && n < SIMBOLOS_POR_ARCHIVO; i++) {
      for (const re of defs) {
        const m = re.exec(lineas[i]);
        if (!m) continue;
        const [clase, nombre] = m.length > 2 && m[2] ? [m[1], m[2]] : ['función', m[1]];
        filas.push([nombre, rel, i + 1, clase]);
        n++;
        break;
      }
    }
  }
  return filas;
}

/** Símbolos con Universal Ctags (si ya está instalado). null si falla. */
function simbolosCtags(raiz, archivos) {
  const r = spawnSync('ctags', ['--output-format=json', '--fields=+n', '-f', '-', '-L', '-'], { cwd: raiz, input: archivos.join('\n'), encoding: 'utf8', timeout: 60000, maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const filas = [];
  for (const l of r.stdout.split('\n')) {
    try {
      const j = JSON.parse(l);
      if (j._type === 'tag' && j.name && j.path && j.line) filas.push([j.name, j.path.replace(/\\/g, '/'), j.line, j.kind ?? 'símbolo']);
    } catch { /* línea que no es JSON */ }
  }
  return filas;
}

/** El plan: qué lenguaje, qué buscadores, qué índice. No escribe. */
export function planear(raiz, { lenguaje = 'auto', entorno = null } = {}) {
  const ent = entorno ?? detectar(raiz);
  const avisos = [];
  let lang = lenguaje === 'auto' ? ent.recomendacion.lenguaje : lenguaje;
  if (lenguaje === 'python' && !ent.python.ok) return { ok: false, motivo: 'Pediste Python, pero no corre ningún Python en esta máquina. Usa --lenguaje node o instala Python (con tu «sí»).', entorno: ent };
  if (lenguaje === 'node' && !ent.node.ok) return { ok: false, motivo: 'Pediste Node, pero «node» no corre desde el PATH.', entorno: ent };
  if (!lang) return { ok: false, motivo: ent.recomendacion.motivo, entorno: ent };

  const archivos = listarArchivos(raiz);
  const mapa = leerJson(path.join(raiz, CARPETA, 'mapa.json'));
  const radio = leerJson(path.join(raiz, CARPETA, 'radiografia.json'));
  const lsp = leerJson(path.join(raiz, CARPETA, 'lsp.json'));
  // NO ABRIR = la del mapa (o la radiografía) + lo que elegiste en config.json + documentos personales.
  const noAbrir = noAbrirCompleto(raiz, mapa?.no_abrir ?? radio?.no_abrir ?? []);
  if (!mapa) avisos.push('No hay .token-architect/mapa.json: «donde» busca solo por nombres de carpeta y archivo. Corre el mapa para que use los temas.');
  const tipo = tipoDeProyecto(archivos);
  const escala = mapa?.escala ?? radio?.escala ?? escalaDe(archivos.length, tipo, detectarPaquetes(raiz, archivos));
  const conLsp = Array.isArray(lsp?.lenguajes) ? lsp.lenguajes.filter((l) => l.estado === 'listo').map((l) => l.lenguaje) : [];
  // typescript-lsp cubre JS y TS: si uno está listo, el otro también.
  if (conLsp.includes('typescript') || conLsp.includes('javascript')) conLsp.push('typescript', 'javascript');
  const lenguajes = Object.keys(contarLenguajes(archivos));
  const sinLsp = lenguajes.filter((l) => !conLsp.includes(l) && definicionesDe(l));
  const simbolos = ['mediano', 'grande'].includes(escala) && sinLsp.length > 0;
  if (!simbolos && ['mediano', 'grande'].includes(escala) && lenguajes.length) avisos.push('Sin buscador de símbolos: todos los lenguajes del proyecto tienen LSP listo, que va directo a la definición.');
  return {
    ok: true,
    lenguaje: lang,
    entorno: ent,
    escala,
    tipo,
    buscadores: ['donde', 'texto', ...(simbolos ? ['simbolo'] : [])],
    simbolos_para: simbolos ? sinLsp : [],
    con_lsp: [...new Set(conLsp)],
    no_abrir: noAbrir,
    temas: Array.isArray(mapa?.temas) ? mapa.temas : [],
    archivos,
    avisos,
  };
}

function comandoDe(plan, archivo) {
  if (plan.lenguaje === 'python') return [plan.entorno.python.comando, [...plan.entorno.python.args, '-I', archivo]];
  return ['node', [archivo]];
}

/** Escribe índice y buscadores, y corre la consulta de humo. */
export function escribir(raiz, plan, { ejecutar = ejecutarReal } = {}) {
  const dir = path.join(raiz, CARPETA);
  const buscar = path.join(dir, 'buscar');
  const indice = path.join(dir, 'indice');
  fs.mkdirSync(buscar, { recursive: true });
  fs.mkdirSync(indice, { recursive: true });
  const casa = (rel, r) => (r.endsWith('/') ? rel.startsWith(r) : r.includes('*') ? new RegExp('^' + r.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$').test(rel) : rel === r);
  const bloqueada = (rel) => plan.no_abrir.some((n) => casa(rel, n.ruta));
  const visibles = plan.archivos.filter((a) => !bloqueada(a));

  // archivos.tsv: ruta, lenguaje o «-», bytes, mtime. Solo metadatos, nunca contenido.
  const filas = [];
  for (const rel of visibles) {
    try {
      const st = fs.statSync(path.join(raiz, rel));
      filas.push([rel, lenguajeDe(rel) ?? '-', st.size, Math.round(st.mtimeMs)].join('\t'));
    } catch { /* desapareció entre la lista y el stat */ }
  }
  fs.writeFileSync(path.join(indice, 'archivos.tsv'), limpiarTexto(filas.join('\n')) + '\n');
  fs.writeFileSync(path.join(indice, 'no-abrir.txt'), plan.no_abrir.map((n) => n.ruta).join('\n') + (plan.no_abrir.length ? '\n' : ''));
  fs.writeFileSync(path.join(indice, 'temas.tsv'), plan.temas.map((t) => `${limpiarTexto(t.tema)}\t${t.ruta}`).join('\n') + (plan.temas.length ? '\n' : ''));

  let fuenteSimbolos = null;
  let nSimbolos = 0;
  const simbolosTsv = path.join(indice, 'simbolos.tsv');
  if (plan.buscadores.includes('simbolo')) {
    const codigo = visibles.filter((a) => plan.simbolos_para.includes(lenguajeDe(a)));
    let s = plan.entorno.ctags?.ok ? simbolosCtags(raiz, codigo) : null;
    fuenteSimbolos = s ? 'universal-ctags' : 'propio';
    if (!s) s = simbolosPropios(raiz, codigo, plan.con_lsp);
    nSimbolos = s.length;
    fs.writeFileSync(simbolosTsv, limpiarTexto(s.map((f) => f.join('\t')).join('\n')) + (s.length ? '\n' : ''));
  } else if (fs.existsSync(simbolosTsv)) {
    fs.rmSync(simbolosTsv);
  }
  // El intérprete de Python que se probó (solo el nombre, nunca la ruta completa): lo usan el mapa y la regla.
  const interprete = plan.lenguaje === 'python' && plan.entorno.python?.comando
    ? [path.basename(String(plan.entorno.python.comando).replace(/\\/g, '/')).replace(/\.exe$/i, ''), ...(plan.entorno.python.args ?? [])].join(' ')
    : null;
  const meta = { version: VERSION_INDICE, fecha: fechaLocal(), lenguaje: plan.lenguaje, interprete, buscadores: plan.buscadores, archivos: filas.length, simbolos: nSimbolos, simbolos_para: plan.simbolos_para, fuente_simbolos: fuenteSimbolos };
  fs.writeFileSync(path.join(indice, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

  // Buscadores desde la plantilla. Los que ya no tocan (p. ej. simbolo tras instalar el LSP, o los .mjs al pasar a
  // Python) no se borran: se mueven a respaldos/, por si los habías personalizado.
  const ext = plan.lenguaje === 'python' ? 'py' : 'mjs';
  const tpl = fs.readFileSync(path.join(PLANTILLAS, `buscar.${ext}.tpl`), 'utf8');
  const respaldo = path.join(dir, 'respaldos', `${fechaHoraLocal()}-buscadores`);
  const apartados = [];
  for (const b of ['donde', 'texto', 'simbolo']) {
    for (const e of ['mjs', 'py']) {
      const viejo = path.join(buscar, `${b}.${e}`);
      if ((e !== ext || !plan.buscadores.includes(b)) && fs.existsSync(viejo)) {
        fs.mkdirSync(respaldo, { recursive: true });
        fs.renameSync(viejo, path.join(respaldo, `${b}.${e}`));
        apartados.push(path.relative(raiz, path.join(respaldo, `${b}.${e}`)).split(path.sep).join('/'));
      }
    }
  }
  const escritos = [];
  for (const b of plan.buscadores) {
    const destino = path.join(buscar, `${b}.${ext}`);
    fs.writeFileSync(destino, tpl.replaceAll('__MODO__', b).replaceAll('__FECHA__', fechaLocal()).replaceAll('__VERSION__', String(VERSION_INDICE)), { mode: 0o755 });
    escritos.push(path.relative(raiz, destino).split(path.sep).join('/'));
  }

  // Consulta de humo: cada buscador tiene que terminar con 0 (hay resultados) o 1 (nada), nunca tronar.
  const muestra = {
    donde: plan.temas[0]?.tema?.split(' ')[0] || visibles.find((a) => a.includes('/'))?.split('/')[0] || 'readme',
    texto: 'a',
    simbolo: (() => { try { return fs.readFileSync(simbolosTsv, 'utf8').split('\t')[0] || 'main'; } catch { return 'main'; } })(),
  };
  const humo = plan.buscadores.map((b) => {
    const [cmd, args] = comandoDe(plan, path.join(buscar, `${b}.${ext}`));
    const r = spawnSync(cmd, [...args, muestra[b]], { cwd: raiz, encoding: 'utf8', timeout: HUMO_MS, env: { ...process.env, TOKEN_ARCHITECT_SIN_USO: '1' } });
    const lineas = (r.stdout ?? '').split('\n').filter(Boolean);
    const ok = (r.status === 0 || r.status === 1) && lineas.length <= 9 && lineas.every((l) => l.length <= 160);
    return { buscador: b, ok, salida: r.status, lineas: lineas.length, error: ok ? null : (r.stderr || r.error?.message || 'salida inesperada').slice(0, 300) };
  });
  return { escritos, apartados, indice: meta, humo };
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'lenguaje'], ['json', 'escribir', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const lenguaje = o.lenguaje ?? 'auto';
  if (!['auto', 'node', 'python'].includes(lenguaje)) salirUso('--lenguaje va con auto, node o python');
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  const plan = planear(raiz, { lenguaje });
  if (!plan.ok) {
    process.stdout.write(o.json ? JSON.stringify({ ok: false, motivo: plan.motivo }, null, 2) + '\n' : `No pasa: ${plan.motivo}\n`);
    process.exit(1);
  }
  const resumen = { ok: true, lenguaje: plan.lenguaje, motivo: lenguaje === 'auto' ? plan.entorno.recomendacion.motivo : 'lo pediste con --lenguaje', escala: plan.escala, buscadores: plan.buscadores, simbolos_para: plan.simbolos_para, con_lsp: plan.con_lsp, no_abrir: plan.no_abrir.length, avisos: plan.avisos };
  if (o.escribir) {
    const r = escribir(raiz, plan);
    resumen.escritos = r.escritos;
    resumen.apartados = r.apartados;
    resumen.indice = r.indice;
    resumen.humo = r.humo;
    resumen.ok = r.humo.every((h) => h.ok);
  }
  if (o.json) process.stdout.write(JSON.stringify(resumen, null, 2) + '\n');
  else {
    const ext = plan.lenguaje === 'python' ? 'py' : 'mjs';
    const l = [`Buscadores en ${plan.lenguaje === 'python' ? 'Python' : 'Node'} (${resumen.motivo}) · escala ${plan.escala}: ${plan.buscadores.join(', ')}.`];
    if (plan.simbolos_para.length) l.push(`Índice de símbolos para: ${plan.simbolos_para.join(', ')}${plan.con_lsp.length ? ` (con LSP listo: ${plan.con_lsp.join(', ')})` : ''}.`);
    if (!o.escribir) l.push(`Plan: se escribirían ${plan.buscadores.map((b) => `${CARPETA}/buscar/${b}.${ext}`).join(', ')} y el índice en ${CARPETA}/indice/. Corre con --escribir.`);
    else {
      l.push(`Escritos: ${resumen.escritos.join(', ')} · índice: ${resumen.indice.archivos} archivos${resumen.indice.simbolos ? `, ${resumen.indice.simbolos} símbolos (${resumen.indice.fuente_simbolos})` : ''}.`);
      if (resumen.apartados.length) l.push(`Buscadores viejos movidos a respaldos (no se borraron): ${resumen.apartados.join(', ')}.`);
      for (const h of resumen.humo) l.push(`Prueba de ${h.buscador}: ${h.ok ? 'ok' : `FALLÓ (${h.error})`}`);
    }
    for (const a of plan.avisos) l.push(`Aviso: ${a}`);
    process.stdout.write(l.join('\n') + '\n');
  }
  process.exit(resumen.ok ? 0 : 1);
}
