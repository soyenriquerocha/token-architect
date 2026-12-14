#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// regla.mjs: arma la regla que hace que Claude use el mapa (4 a 6 líneas, como hechos, no como órdenes), el bloque de
// permisos nativos del perfil para .claude/settings.local.json (deny de NO ABRIR y de secretos, ask para rm y mv) y
// el recordatorio del mapa en el subagente explorador. Muestra el diff; solo escribe con --si, respaldando antes.
// Nunca escribe en el .claude/settings.json compartido ni agrega hooks. Solo librería estándar, sin red.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, tieneInvisibles, tieneLlave, fechaHoraLocal, leerArgs, salirUso, leerJson, leerPerfil, noAbrirCompleto, interpretePython, lenguajeBuscadores } from './_base.mjs';

export const INICIO = '<!-- token-architect:inicio -->';
export const FIN = '<!-- token-architect:fin -->';
// Tope de la regla: 600 caracteres (criterio propio: seis líneas de unos 80 caracteres; lo que va en CLAUDE.md se paga
// en cada sesión y la regla solo tiene que decir qué existe y dónde).
export const TOPE_REGLA = 600;
export const MAX_LINEAS = 6;
// Del NO ABRIR, el explorador recibe hasta 15 entradas (criterio propio: más ya es leer el mapa entero dos veces).
const MAX_NO_ABRIR_EXPLORADOR = 15;
export const DESTINOS = ['CLAUDE.local.md', '.claude/rules', 'CLAUDE.md'];
const ARCHIVO_DESTINO = { 'CLAUDE.local.md': 'CLAUDE.local.md', '.claude/rules': '.claude/rules/token-architect.md', 'CLAUDE.md': 'CLAUDE.md' };
// Reglas deny para secretos (la guardia ya los niega por código; los permisos nativos cubren a las herramientas de
// archivo, y las dos capas se cubren entre sí).
const DENY_SECRETOS = ['Read(./.env)', 'Read(./.env.*)', 'Read(./secrets/**)'];
// Borrar o mover un archivo suelto pregunta en «estricto» y «normal».
const ASK_PERFIL = ['Bash(rm:*)', 'Bash(mv:*)'];
// Las reglas que dictaste en la entrevista (config.json → reglas) van dentro del mismo bloque, debajo de la regla del
// mapa, para que se carguen en cada sesión. Tope aparte (criterio propio): hasta 8 reglas de 200 caracteres cada una;
// más ya es un manual, y el manual vive en .token-architect/CLAUDE.md.
export const MAX_REGLAS_PERSONA = 8;
export const TOPE_REGLA_PERSONA = 200;
export const TITULO_REGLAS = 'Reglas que dictaste en la entrevista (aplican siempre):';

const AYUDA = `regla.mjs: la regla que hace que Claude use el mapa, y los permisos de tu perfil

Uso:
  node regla.mjs [--raiz .] [--destino CLAUDE.local.md|.claude/rules|CLAUDE.md] [--si] [--json]

Arma la regla (máximo ${MAX_LINEAS} líneas y ${TOPE_REGLA} caracteres, entre ${INICIO} y ${FIN}), revisa que las rutas que
menciona existan y que no lleve invisibles, y prepara según tu perfil (.token-architect/permisos.json):
  - estricto: regla con diff; ask para rm y mv; deny de secretos; NO propone deny de NO ABRIR
  - normal:   regla directa a CLAUDE.local.md; ask para rm y mv; deny de secretos y de NO ABRIR con diff
  - suelto:   regla directa; deny de secretos y de NO ABRIR
Debajo de la regla, dentro del mismo bloque, van las reglas que dictaste en la entrevista (config.json → reglas;
hasta ${MAX_REGLAS_PERSONA}, de ${TOPE_REGLA_PERSONA} caracteres cada una), para que se carguen en cada sesión. Si una nombra una ruta que
existe («no toques \`db/migraciones/\` sin preguntarme»), también va como permiso: ask Edit, o deny si dice «nunca».
Todo eso va a .claude/settings.local.json (personal, fuera de git). También repite el mapa y NO ABRIR en
.claude/agents/explorador.md si existe, para que no dependa de en qué archivo quedó la regla.

  --destino   dónde va la regla (por defecto la de config.json o CLAUDE.local.md). CLAUDE.md es compartido: diff y «sí»
  --si        escribe (respalda antes en .token-architect/respaldos/). Sin --si solo muestra el diff
  --json      salida en JSON

Salida: 0 = listo (o diff listo) · 1 = no pasa (falta el mapa, regla larga, invisibles o destino compartido) · 2 = error de uso.`;

const leer = (abs) => { try { return fs.readFileSync(abs, 'utf8'); } catch { return null; } };

/** Cómo se llama a cada buscador en este proyecto (según lo que exista en .token-architect/buscar/). Los .py se
 *  llaman siempre con un Python (nunca con el «node» que pudo quedar en config.json en un proyecto mixto). */
export function comandos(raiz, plataforma = process.platform) {
  const dir = path.join(raiz, CARPETA, 'buscar');
  const py = lenguajeBuscadores(raiz) === 'python';
  const interprete = interpretePython(raiz, plataforma);
  const llamar = (b) => (py ? `${interprete} -I ${CARPETA}/buscar/${b}.py` : `node ${CARPETA}/buscar/${b}.mjs`);
  const hay = (b) => fs.existsSync(path.join(dir, `${b}.${py ? 'py' : 'mjs'}`));
  return { llamar, hay, lenguaje: py ? 'python' : 'node' };
}

/** Las reglas de la persona: lista de config.json (o texto con una por renglón), sin vacías, sin «CAMPO» sin
 *  rellenar, sin [FALTA…], de un renglón y sin invisibles. Hasta MAX_REGLAS_PERSONA. */
export function reglasPersona(cfg) {
  const v = cfg?.reglas;
  const lista = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n/) : [];
  return lista
    .map((x) => String(x ?? '').replace(/^\s*-\s+/, '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && !/^«[A-Z_]+»$/.test(x) && !/^\[FALTA/.test(x) && !tieneInvisibles(x) && !tieneLlave(x))
    .map((x) => x.slice(0, TOPE_REGLA_PERSONA))
    .slice(0, MAX_REGLAS_PERSONA);
}

/** Las líneas de las reglas de la persona para el bloque ('' si no dictó ninguna). */
export function textoReglasPersona(reglas) {
  return reglas.length ? [TITULO_REGLAS, ...reglas.map((r) => `- ${r}`)].join('\n') : '';
}

/**
 * Permisos nativos que salen de las reglas de la persona cuando nombran una ruta que existe en el proyecto (escrita con
 * «/» o entre comillas invertidas, como `db/migraciones/`). Así la regla no depende solo de que Claude la lea:
 *  - «no abras / no leas / nunca leas X» → deny Read(X)
 *  - «nunca / jamás toques, edites, cambies, borres X» → deny Edit(X)
 *  - cualquier otra que nombre una ruta («no toques X sin preguntarme») → ask Edit(X)
 * Edit cubre todas las herramientas de archivo que editan; Bash no (eso lo cubre la guardia).
 */
export function permisosDeReglas(raiz, reglas) {
  const deny = [];
  const ask = [];
  for (const r of reglas) {
    const rutas = new Set();
    for (const m of r.matchAll(/`([^`]+)`|((?:\.?[\w-][\w.-]*\/)+[\w.-]*)/g)) {
      const t = (m[1] ?? m[2]).trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/[.,;:]+$/, '');
      if (!t || t.split('/').includes('..') || /^(?:\/|~|[A-Za-z]:)/.test(t) || /[*?\s]/.test(t)) continue;
      const limpia = t.replace(/\/+$/, '');
      let st;
      try { st = fs.statSync(path.join(raiz, limpia)); } catch { continue; }
      rutas.add(st.isDirectory() ? `./${limpia}/**` : `./${limpia}`);
    }
    if (!rutas.size) continue;
    const lectura = /\b(?:no|nunca|jam[aá]s)\s+(?:abras|abrir|leas|leer|lee|abre)\b/i.test(r);
    const conPregunta = /\bsin\s+(?:pregunt|avis|permiso|consult|mi\s+(?:ok|«s[ií]»|s[ií]))/i.test(r);
    const nunca = !conPregunta && (/\b(?:nunca|jam[aá]s|prohibido)\b/i.test(r) || /\bno\s+(?:se\s+)?(?:toca|toques|tocar|edites|editar|cambies|cambiar|modifiques|modificar|borres|borrar)\b/i.test(r));
    for (const x of rutas) {
      if (lectura) deny.push(`Read(${x})`);
      if (nunca) deny.push(`Edit(${x})`);
      else if (!lectura) ask.push(`Edit(${x})`);
    }
  }
  return { deny: [...new Set(deny)], ask: [...new Set(ask)] };
}

/** El texto de la regla (sin marcadores). */
export function textoRegla(raiz, perfil) {
  const c = comandos(raiz);
  const l = [`Este proyecto tiene mapa en \`${CARPETA}/MAP.md\`: zonas, temas y qué no abrir.`];
  if (c.hay('donde')) l.push(`Antes de una búsqueda amplia se corre \`${c.llamar('donde')} <tema>\`; devuelve archivo:línea.`);
  if (c.hay('texto')) l.push(`Para una frase exacta está \`${c.llamar('texto')} <frase>\`.`);
  l.push(c.hay('simbolo') ? `Definiciones: herramienta LSP si está lista; si no, \`${c.llamar('simbolo')} <nombre>\`.` : 'Definiciones: herramienta LSP si está lista.');
  l.push('Lo marcado NO ABRIR en el mapa se lee por rango o no se lee.');
  l.push(`Perfil de permisos de Token Architect: ${perfil}.`);
  return l.slice(0, MAX_LINEAS).join('\n');
}

/** Quita el bloque delimitado (y la línea en blanco que lo separaba) sin tocar lo demás. Sin bloque, deja el texto igual. */
export function quitarBloque(actual) {
  if (actual == null) return actual;
  const i = actual.indexOf(INICIO);
  const j = actual.indexOf(FIN);
  if (i === -1 || j < i) return actual;
  const antes = actual.slice(0, i).replace(/\n{2,}$/, '\n');
  const despues = actual.slice(j + FIN.length).replace(/^\n/, '');
  return antes + despues;
}

/** Pone o reemplaza el bloque delimitado dentro de un texto. */
export function ponerBloque(actual, cuerpo) {
  const bloque = `${INICIO}\n${cuerpo}\n${FIN}`;
  if (actual == null || actual === '') return `${bloque}\n`;
  const i = actual.indexOf(INICIO);
  const j = actual.indexOf(FIN);
  if (i !== -1 && j > i) return actual.slice(0, i) + bloque + actual.slice(j + FIN.length);
  return `${actual.replace(/\s*$/, '')}\n\n${bloque}\n`;
}

/** Diff simple por líneas: «-» sale, «+» entra. */
export function diff(antes, despues, nombre) {
  const a = (antes ?? '').split('\n');
  const b = despues.split('\n');
  const out = [`--- ${nombre}${antes == null ? ' (no existe)' : ''}`, `+++ ${nombre}`];
  const enA = new Set(a);
  const enB = new Set(b);
  for (const l of a) if (!enB.has(l)) out.push(`-${l}`);
  for (const l of b) if (!enA.has(l)) out.push(`+${l}`);
  return out.join('\n') + '\n';
}

/** Regla Read(...) para una entrada de NO ABRIR: carpetas terminan en /**\/* para que se puedan listar pero no abrir. */
export function reglaDeny(entrada) {
  const r = entrada.ruta.replace(/^\.\//, '');
  return (entrada.carpeta || r.endsWith('/')) && !r.includes('*') ? `Read(./${r.replace(/\/+$/, '')}/**/*)` : `Read(./${r})`;
}

/** Combina permisos en un settings.local.json existente sin quitar nada ni tocar otras claves. */
export function combinarSettings(actual, { deny = [], ask = [] }) {
  const s = actual ? JSON.parse(JSON.stringify(actual)) : {};
  s.permissions = s.permissions && typeof s.permissions === 'object' ? s.permissions : {};
  for (const [k, nuevas] of [['deny', deny], ['ask', ask]]) {
    if (!nuevas.length) continue;
    const previas = Array.isArray(s.permissions[k]) ? s.permissions[k] : [];
    s.permissions[k] = [...previas, ...nuevas.filter((x) => !previas.includes(x))];
  }
  return s;
}

function ignorado(raiz, rel) {
  const r = spawnSync('git', ['check-ignore', '-q', rel], { cwd: raiz, encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? true : r.status === 1 ? false : null;
}

/** Arma todos los cambios (sin escribir). */
export function preparar(raiz, { destino = null } = {}) {
  const avisos = [];
  const { perfil, instalado } = leerPerfil(raiz);
  if (!instalado) avisos.push('No hay .token-architect/permisos.json: trabajo en perfil «estricto». Corre empezar para elegir tu perfil.');
  const cfg = leerJson(path.join(raiz, CARPETA, 'config.json')) ?? {};
  const elegido = destino ?? (DESTINOS.includes(cfg.ubicacion_regla) ? cfg.ubicacion_regla : 'CLAUDE.local.md');
  const fallas = [];
  if (!fs.existsSync(path.join(raiz, CARPETA, 'MAP.md'))) fallas.push(`no existe ${CARPETA}/MAP.md: corre primero mapa-del-proyecto`);
  const c = comandos(raiz);
  if (!c.hay('donde')) fallas.push(`no existe ${CARPETA}/buscar/donde: corre primero crear-buscadores`);
  const textoMapa = textoRegla(raiz, perfil);
  if (textoMapa.length > TOPE_REGLA) fallas.push(`la regla mide ${textoMapa.length} caracteres (tope ${TOPE_REGLA})`);
  if (tieneInvisibles(textoMapa) || tieneLlave(textoMapa)) fallas.push('la regla trae invisibles o algo con forma de llave');
  // Tus reglas de la entrevista van en el mismo bloque, debajo: así se cargan siempre (no solo al tocar .token-architect/).
  const reglas = reglasPersona(cfg);
  const cuerpo = [textoMapa, textoReglasPersona(reglas)].filter(Boolean).join('\n');

  // NO ABRIR = la del mapa (o la radiografía) + lo que elegiste en config.json + documentos personales.
  const mapa = leerJson(path.join(raiz, CARPETA, 'mapa.json')) ?? leerJson(path.join(raiz, CARPETA, 'radiografia.json')) ?? {};
  const noAbrir = noAbrirCompleto(raiz, Array.isArray(mapa.no_abrir) ? mapa.no_abrir : []);

  const cambios = [];
  const local = perfil === 'estricto';
  // 1. La regla.
  const archivoRegla = ARCHIVO_DESTINO[elegido];
  const antesRegla = leer(path.join(raiz, archivoRegla));
  const despuesRegla = ponerBloque(antesRegla, cuerpo);
  cambios.push({ archivo: archivoRegla, antes: antesRegla, despues: despuesRegla, requiere_si: elegido === 'CLAUDE.md' || local, motivo: elegido === 'CLAUDE.md' ? 'CLAUDE.md se comparte con tu equipo por git' : null });
  // La regla vive en un solo lugar: si cambias de destino, el bloque viejo sale del otro archivo (solo el bloque; lo
  // tuyo se queda). Dos bloques a la vez se cargan dos veces y pueden contradecirse.
  for (const otro of DESTINOS.filter((d) => d !== elegido)) {
    const archivo = ARCHIVO_DESTINO[otro];
    const antes = leer(path.join(raiz, archivo));
    if (antes == null || !antes.includes(INICIO)) continue;
    cambios.push({ archivo, antes, despues: quitarBloque(antes), requiere_si: true, motivo: `la regla se muda a ${archivoRegla}: sale de aquí solo el bloque de Token Architect` });
  }
  // config.json recuerda dónde quedó la regla (lo leen empezar, el revisor y la siguiente corrida de esta skill).
  const rutaConfig = path.join(CARPETA, 'config.json');
  const textoConfig = leer(path.join(raiz, rutaConfig));
  if (textoConfig != null && cfg.ubicacion_regla !== elegido && Object.keys(cfg).length) {
    cambios.push({ archivo: rutaConfig, antes: textoConfig, despues: JSON.stringify({ ...cfg, ubicacion_regla: elegido }, null, 2) + '\n', requiere_si: local, motivo: 'anota dónde quedó la regla' });
  }

  // 2. Permisos nativos del perfil en settings.local.json (personal).
  const rutaSettings = '.claude/settings.local.json';
  const textoSettings = leer(path.join(raiz, rutaSettings));
  let previo = null;
  if (textoSettings != null) {
    try { previo = JSON.parse(textoSettings); } catch { fallas.push(`${rutaSettings} no es JSON válido; no lo toco. Arréglalo a mano primero.`); }
    if (previo != null && (typeof previo !== 'object' || Array.isArray(previo))) { fallas.push(`${rutaSettings} no es un objeto JSON; no lo toco.`); previo = null; }
  }
  // Tus reglas que nombran una ruta también van como permiso nativo, en cualquier perfil (las dictaste tú).
  const deReglas = permisosDeReglas(raiz, reglas);
  const deny = [...DENY_SECRETOS, ...(perfil === 'estricto' ? [] : noAbrir.filter((n) => n.modo !== 'por-rango').map(reglaDeny)), ...deReglas.deny];
  const ask = [...(perfil === 'suelto' ? [] : ASK_PERFIL), ...deReglas.ask];
  const nuevoSettings = combinarSettings(previo, { deny, ask });
  cambios.push({ archivo: rutaSettings, antes: textoSettings, despues: JSON.stringify(nuevoSettings, null, 2) + '\n', requiere_si: perfil !== 'suelto', motivo: 'permisos nativos del perfil (personal, fuera de git)' });

  // 3. El explorador repite mapa y NO ABRIR, para no depender de en qué archivo quedó la regla.
  const rutaExp = '.claude/agents/explorador.md';
  const antesExp = leer(path.join(raiz, rutaExp));
  if (antesExp != null) {
    const lista = noAbrir.slice(0, MAX_NO_ABRIR_EXPLORADOR).map((n) => `\`${n.ruta}\``).join(', ');
    const cuerpoExp = [`Mapa del proyecto: \`${CARPETA}/MAP.md\` (léelo antes de buscar).`, `Buscador por tema: \`${c.llamar('donde')} <tema>\`.`, `NO ABRIR: ${lista || 'ver el mapa'}${noAbrir.length > MAX_NO_ABRIR_EXPLORADOR ? ' y el resto en el mapa' : ''}; tampoco .env, llaves ni credenciales.`].join('\n');
    cambios.push({ archivo: rutaExp, antes: antesExp, despues: ponerBloque(antesExp, cuerpoExp), requiere_si: local, motivo: 'el explorador repite el mapa para no depender de CLAUDE.md' });
  } else {
    avisos.push(`No hay ${rutaExp}: el subagente explorador lo instala empezar.`);
  }

  for (const rel of [rutaSettings, ...(elegido === 'CLAUDE.local.md' ? ['CLAUDE.local.md'] : [])]) {
    if (fs.existsSync(path.join(raiz, '.git')) && ignorado(raiz, rel) === false) avisos.push(`${rel} no está en tu .gitignore: agrégalo para que no se suba (es personal).`);
  }

  return {
    ok: fallas.length === 0,
    perfil,
    destino: elegido,
    regla: { texto: cuerpo, caracteres: textoMapa.length, lineas: textoMapa.split('\n').length },
    reglas_persona: reglas,
    permisos_de_reglas: deReglas,
    no_abrir_en_deny: perfil === 'estricto' ? 0 : noAbrir.filter((n) => n.modo !== 'por-rango').length,
    cambios: cambios.map((x) => ({ ...x, accion: x.antes == null ? 'crear' : x.antes === x.despues ? 'sin-cambios' : 'actualizar', diff: diff(x.antes, x.despues, x.archivo) })),
    fallas,
    avisos,
  };
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'destino'], ['json', 'si', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  const salir = (obj, codigo) => {
    if (o.json) process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
    else {
      const l = [];
      if (obj.regla) l.push(`Regla (${obj.regla.caracteres} caracteres, ${obj.regla.lineas} líneas) → ${obj.destino} · perfil ${obj.perfil}`, '', obj.regla.texto, '');
      for (const x of obj.cambios ?? []) l.push(`## ${x.archivo}: ${x.accion}${x.requiere_si ? ' (espera tu «sí»)' : ''}${x.motivo ? ` · ${x.motivo}` : ''}`, x.accion === 'sin-cambios' ? '' : x.diff);
      for (const f of obj.fallas ?? []) l.push(`No pasa: ${f}`);
      for (const a of obj.avisos ?? []) l.push(`Aviso: ${a}`);
      if (obj.mensaje) l.push(obj.mensaje);
      process.stdout.write(l.join('\n') + '\n');
    }
    process.exit(codigo);
  };
  if (o.destino != null) {
    if (/(^|\/)settings\.json$/.test(o.destino) || o.destino === '.claude/settings.json') {
      salir({ ok: false, fallas: ['el .claude/settings.json compartido corre para cualquiera que clone el repo: Token Architect no escribe ahí. Usa CLAUDE.local.md o .claude/rules.'] }, 1);
    }
    if (!DESTINOS.includes(o.destino)) salirUso(`--destino va con ${DESTINOS.join(', ')}`);
  }
  const r = preparar(raiz, { destino: o.destino ?? null });
  if (!r.ok) salir(r, 1);
  if (!o.si) salir({ ...r, mensaje: 'Nada escrito. Revisa el diff; con tu «sí», corre lo mismo con --si.' }, 0);
  const pendientes = r.cambios.filter((x) => x.accion !== 'sin-cambios');
  const respaldo = path.join(raiz, CARPETA, 'respaldos', `${fechaHoraLocal()}-regla`);
  for (const x of pendientes) {
    if (x.antes != null) {
      fs.mkdirSync(path.join(respaldo, path.dirname(x.archivo)), { recursive: true });
      fs.writeFileSync(path.join(respaldo, x.archivo), x.antes);
    }
    fs.mkdirSync(path.dirname(path.join(raiz, x.archivo)), { recursive: true });
    fs.writeFileSync(path.join(raiz, x.archivo), x.despues);
  }
  salir({ ...r, aplicado: true, escritos: pendientes.map((x) => x.archivo), respaldo: pendientes.some((x) => x.antes != null) ? path.relative(raiz, respaldo) : null, mensaje: pendientes.length ? `Escrito: ${pendientes.map((x) => x.archivo).join(', ')}. Pásale el cambio al podador.` : 'Todo estaba al día; no escribí nada.' }, 0);
}
