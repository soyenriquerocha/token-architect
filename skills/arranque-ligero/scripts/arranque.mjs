#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// arranque.mjs: mide lo que Claude paga antes del primer mensaje (CLAUDE.md propios y de carpetas padre con sus
// @imports, CLAUDE.local.md, MEMORY.md, reglas sin paths:, descripciones de skills y MCP del proyecto), parte el
// CLAUDE.md en bloques y propone a dónde se muda cada uno. Sin --si no escribe nada fuera de .token-architect/; con
// --si y --mover aplica la mudanza elegida, con respaldo. De .mcp.json solo lee nombre y type, nunca llaves.
// Solo librería estándar, sin red.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CARPETA, encontrarRaiz, tieneInvisibles, limpiarTexto, fechaLocal, fechaHoraLocal, leerArgs, salirUso, leerJson,
  leerPerfil,
} from './_base.mjs';
import { estimar, rangoEnTexto } from './_estimar.mjs';

// Umbrales oficiales de la documentación de memoria de Claude Code: la meta es menos de 200 líneas por CLAUDE.md;
// con ventana de 200K avisa desde 40,000 caracteres por archivo; de MEMORY.md entran 200 líneas o 25 KB.
export const LINEAS_META = 200;
export const CARACTERES_AVISO = 40000;
export const MEMORIA_LINEAS = 200;
export const MEMORIA_BYTES = 25 * 1024;
// description + when_to_use de una skill se cortan juntos a 1,536 caracteres (documentación vigente de skills).
export const TOPE_DESCRIPCION = 1536;
// @imports: se siguen hasta 5 niveles (criterio propio: evita ciclos y más allá casi no hay imports reales).
export const NIVELES_IMPORT = 5;
// Procedimiento: 8 o más renglones seguidos numerados o de comandos (criterio propio: una lista de 3 a 7 pasos todavía
// es una regla; de 8 para arriba ya es un flujo que se llama cuando hace falta).
export const RENGLONES_PROCEDIMIENTO = 8;
// Lecciones: una viñeta de más de 15 palabras ya no es una lección corta.
export const PALABRAS_LECCION = 15;
// Árbol de carpetas: 6 o más renglones de dibujo de árbol o de rutas que terminan en «/» (Claude puede ver el árbol solo).
export const RENGLONES_ARBOL = 6;

const AYUDA = `arranque.mjs: cuánto pagas antes del primer mensaje y qué se puede mudar de tu CLAUDE.md

Uso:
  node arranque.mjs [--raiz .] [--json]
  node arranque.mjs [--raiz .] --mover 2,5 --escribir [--json]
  node arranque.mjs [--raiz .] --si --mover 2,5 [--json]

Suma por fuente: CLAUDE.md de la carpeta y de las carpetas padre (con lo que traen sus @imports, que no ahorran),
.claude/CLAUDE.md, CLAUDE.local.md, CLAUDE.md de tu usuario, MEMORY.md (entran ${MEMORIA_LINEAS} líneas o ${MEMORIA_BYTES / 1024} KB), reglas de
.claude/rules/ sin «paths:», description + when_to_use de las skills del proyecto y los MCP de .mcp.json (solo
nombre y tipo). Compara contra ${LINEAS_META} líneas y ${CARACTERES_AVISO.toLocaleString('en-US')} caracteres por archivo.

Parte el CLAUDE.md del proyecto en bloques (por encabezado) y propone:
  procedimiento → una skill nueva (.claude/skills/<nombre>/SKILL.md, solo se carga si la llamas)
  zona          → una regla con paths: (.claude/rules/<zona>.md, se carga al tocar esa carpeta)
  arbol         → fuera (Claude ve el árbol solo; queda guardado en el respaldo)
  lecciones     → reescribir en viñetas cortas (eso lo haces tú; el script no reescribe prosa)

  --escribir   con --mover: guarda la propuesta en .token-architect/reportes/<fecha>-arranque/ (CLAUDE.md propuesto,
               diff y destinos), sin tocar nada más
  --si         aplica la mudanza de los bloques de --mover (números de bloque del reporte), respalda antes en
               .token-architect/respaldos/ y respeta tu perfil (en «estricto» no escribe fuera de .token-architect/)
  --json       salida en JSON

Los tokens son estimados (rango); la cifra real está en /usage y /context.
Salida: 0 = todo bajo los umbrales · 1 = algo pasa un umbral o la mudanza no se pudo · 2 = error de uso.`;

function leerTexto(abs) {
  try { return fs.readFileSync(abs, 'utf8'); } catch { return null; }
}

const contarLineas = (t) => (t ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0);

/** Quita bloques de código cercados para no tomar ejemplos como imports. */
function sinCodigo(t) {
  return t.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
}

/** Rutas @import de un texto (relativas a su carpeta o a ~). Un correo como fulano@ejemplo.mx no casa. */
export function imports(texto) {
  const res = [];
  for (const m of sinCodigo(texto).matchAll(/(?:^|[\s(])@((?:~\/|\.{1,2}\/|\/)?[\w.\-/]+[\w])/gm)) res.push(m[1]);
  return res;
}

/** Sigue @imports desde un archivo, hasta NIVELES_IMPORT, sin repetir. Devuelve [{ abs, nivel }]. */
function seguirImports(abs, vistos, nivel = 1) {
  if (nivel > NIVELES_IMPORT) return [];
  const t = leerTexto(abs);
  if (t == null) return [];
  const res = [];
  for (const r of imports(t)) {
    const destino = r.startsWith('~/') ? path.join(os.homedir(), r.slice(2)) : path.resolve(path.dirname(abs), r);
    if (vistos.has(destino) || !fs.existsSync(destino) || !fs.statSync(destino).isFile()) continue;
    vistos.add(destino);
    res.push({ abs: destino, nivel });
    res.push(...seguirImports(destino, vistos, nivel + 1));
  }
  return res;
}

function frontmatter(t) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(t ?? '');
  return m ? m[1] : null;
}

// Valor de un campo YAML de una línea o en bloque (>- / |); suficiente para description y when_to_use.
function campoYaml(fm, campo) {
  const m = new RegExp(`^${campo}:\\s*(.*)$`, 'm').exec(fm);
  if (!m) return '';
  if (/^[>|][-+]?\s*$/.test(m[1])) {
    const resto = fm.slice(m.index + m[0].length).split('\n').slice(1);
    const lineas = [];
    for (const l of resto) { if (/^\s+\S/.test(l) || l === '') lineas.push(l.trim()); else break; }
    return lineas.join(' ').trim();
  }
  return m[1].replace(/^["']|["']$/g, '').trim();
}

/** Carpeta de memoria automática del proyecto: ~/.claude/projects/<ruta con todo lo que no es letra o número → «-»>. */
export function carpetaMemoria(raiz) {
  return path.join(os.homedir(), '.claude', 'projects', path.resolve(raiz).replace(/[^A-Za-z0-9]/g, '-'), 'memory');
}

/** Bloques del CLAUDE.md por encabezado (# a ####), con etiqueta y destino propuesto. */
export function partirEnBloques(texto) {
  const lineas = texto.split('\n');
  const bloques = [];
  let actual = { titulo: '(inicio)', desde: 1, lineas: [] };
  let enCodigo = false;
  lineas.forEach((l, i) => {
    if (/^```/.test(l)) enCodigo = !enCodigo;
    if (!enCodigo && /^#{1,4}\s+\S/.test(l) && actual.lineas.length) {
      bloques.push(actual);
      actual = { titulo: l.replace(/^#+\s+/, '').trim(), desde: i + 1, lineas: [] };
    } else if (!enCodigo && /^#{1,4}\s+\S/.test(l)) {
      actual.titulo = l.replace(/^#+\s+/, '').trim();
    }
    actual.lineas.push(l);
  });
  if (actual.lineas.length) bloques.push(actual);
  return bloques.map((b, n) => {
    const texto = b.lineas.join('\n');
    const e = etiquetar(b.titulo, b.lineas);
    const est = estimar([...texto].length, 'prosa');
    return { n: n + 1, titulo: limpiarTexto(b.titulo).slice(0, 80), desde: b.desde, hasta: b.desde + b.lineas.length - 1, lineas: b.lineas.length, estimado: est, ...e };
  });
}

function rachaMaxima(lineas, prueba) {
  let max = 0;
  let r = 0;
  let enCodigo = false;
  for (const l of lineas) {
    if (/^```/.test(l)) { enCodigo = !enCodigo; r++; max = Math.max(max, r); continue; }
    if (enCodigo || prueba(l)) { r++; max = Math.max(max, r); } else if (l.trim() !== '') r = 0;
  }
  return max;
}

const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'bloque';

function etiquetar(titulo, lineas) {
  const cuerpo = lineas.slice(1);
  if (rachaMaxima(cuerpo, (l) => /[├└│]|^\s*[\w.\-]+\/\s*(#.*)?$/.test(l)) >= RENGLONES_ARBOL && cuerpo.some((l) => /[├└│]|\/\s*$/.test(l))) {
    return { etiqueta: 'arbol', destino: 'fuera', motivo: 'árbol de carpetas: Claude lo ve solo con una búsqueda' };
  }
  if (rachaMaxima(cuerpo, (l) => /^\s*(\d+[.)]|\$\s|>\s*\w|(npm|pnpm|yarn|npx|node|python3?|pip|git|make|cargo|go|docker|bash|sh)\s)/.test(l)) >= RENGLONES_PROCEDIMIENTO) {
    return { etiqueta: 'procedimiento', destino: `.claude/skills/${slug(titulo)}/SKILL.md`, motivo: 'procedimiento largo: como skill solo se carga cuando lo llamas' };
  }
  // Zona: al menos 3 rutas y la mitad o más bajo la misma carpeta (hasta 2 niveles, p. ej. src/pagos).
  const rutas = [];
  for (const l of cuerpo) {
    for (const m of l.matchAll(/`?((?:[\w.-]+\/)+[\w.*-]*)`?/g)) {
      const partes = m[1].split('/');
      if (partes[0].includes(':') || partes[0].startsWith('.')) continue;
      rutas.push(partes.slice(0, Math.min(2, partes.length - 1)).join('/'));
    }
  }
  if (rutas.length >= 3) {
    const cuenta = {};
    for (const r of rutas) cuenta[r] = (cuenta[r] ?? 0) + 1;
    const [seg, n] = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0];
    if (seg && n / rutas.length >= 0.5) {
      return { etiqueta: 'zona', destino: `.claude/rules/${slug(seg)}.md`, paths: `${seg}/**`, motivo: `reglas de la zona ${seg}/: con paths: solo se cargan al tocar esa carpeta` };
    }
  }
  if (/lecci|aprend|errores|cuidado|ojo|gotcha|lesson|trampa/i.test(titulo)) {
    const largas = cuerpo.filter((l) => /^\s*[-*]\s/.test(l) && l.trim().split(/\s+/).length - 1 > PALABRAS_LECCION).length;
    if (largas) return { etiqueta: 'lecciones', destino: 'reescribir', motivo: `${largas} viñeta(s) de más de ${PALABRAS_LECCION} palabras: una lección se dice en una línea` };
  }
  return { etiqueta: 'queda', destino: null, motivo: null };
}

function fuente(tipo, abs, raiz, texto, extra = {}) {
  const caracteres = [...texto].length;
  const rel = path.relative(raiz, abs);
  const avisos = [];
  const lineas = contarLineas(texto);
  if (/CLAUDE(\.local)?\.md$/.test(abs) && lineas > LINEAS_META) avisos.push(`${lineas} líneas (meta: menos de ${LINEAS_META})`);
  if (caracteres > CARACTERES_AVISO) avisos.push(`${caracteres.toLocaleString('en-US')} caracteres (Claude Code avisa desde ${CARACTERES_AVISO.toLocaleString('en-US')})`);
  if (tieneInvisibles(texto)) avisos.push('trae caracteres invisibles: revísalo a mano');
  return {
    tipo,
    ruta: rel && !rel.startsWith('..') ? rel.split(path.sep).join('/') : abs.replace(os.homedir(), '~'),
    lineas,
    caracteres,
    estimado: estimar(caracteres, 'prosa'),
    avisos,
    ...extra,
  };
}

/** Todo lo que se carga antes del primer mensaje, con sus bloques y propuestas. No escribe nada. */
export function medirArranque(raiz) {
  const fuentes = [];
  const avisos = [];
  const vistos = new Set();
  const agregar = (tipo, abs, extra) => {
    if (vistos.has(abs)) return;
    const t = leerTexto(abs);
    if (t == null) return;
    vistos.add(abs);
    fuentes.push(fuente(tipo, abs, raiz, t, extra));
    for (const imp of seguirImports(abs, vistos)) {
      const ti = leerTexto(imp.abs);
      if (ti != null) fuentes.push(fuente('import', imp.abs, raiz, ti, { desde: path.basename(abs), nivel: imp.nivel }));
    }
  };

  // CLAUDE.md del proyecto y de las carpetas padre (se cargan todos al arrancar desde aquí).
  agregar('proyecto', path.join(raiz, 'CLAUDE.md'));
  agregar('proyecto', path.join(raiz, '.claude', 'CLAUDE.md'));
  agregar('local', path.join(raiz, 'CLAUDE.local.md'));
  const casa = path.resolve(os.homedir());
  let padre = path.dirname(path.resolve(raiz));
  while (padre !== path.dirname(padre)) {
    if (padre !== casa) agregar('carpeta-padre', path.join(padre, 'CLAUDE.md'));
    padre = path.dirname(padre);
  }
  agregar('usuario', path.join(casa, '.claude', 'CLAUDE.md'));

  // MEMORY.md: solo entra lo primero (200 líneas o 25 KB).
  const memoria = path.join(carpetaMemoria(raiz), 'MEMORY.md');
  const tm = leerTexto(memoria);
  if (tm != null) {
    const bytes = Buffer.byteLength(tm);
    let cargado = tm.split('\n').slice(0, MEMORIA_LINEAS).join('\n');
    if (Buffer.byteLength(cargado) > MEMORIA_BYTES) cargado = Buffer.from(cargado).subarray(0, MEMORIA_BYTES).toString('utf8');
    const f = fuente('memoria', memoria, raiz, cargado, { recortado: cargado.length < tm.length });
    if (f.recortado) f.avisos.push(`pasa de ${MEMORIA_LINEAS} líneas o ${MEMORIA_BYTES / 1024} KB: lo de abajo no se carga (${bytes.toLocaleString('en-US')} bytes en total)`);
    fuentes.push(f);
  }

  // Reglas sin paths: se cargan siempre.
  const reglas = path.join(raiz, '.claude', 'rules');
  const pila = [reglas];
  while (pila.length) {
    const d = pila.pop();
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) pila.push(abs);
      else if (e.name.endsWith('.md')) {
        const t = leerTexto(abs) ?? '';
        const fm = frontmatter(t);
        if (!fm || !/^paths:/m.test(fm)) fuentes.push(fuente('regla-sin-paths', abs, raiz, t));
      }
    }
  }

  // Skills del proyecto: lo que pesa siempre es description + when_to_use (cortado a 1,536).
  let skillsTexto = 0;
  const skills = [];
  try {
    for (const n of fs.readdirSync(path.join(raiz, '.claude', 'skills'))) {
      const t = leerTexto(path.join(raiz, '.claude', 'skills', n, 'SKILL.md'));
      const fm = frontmatter(t);
      if (!fm) continue;
      const solo = /^disable-model-invocation:\s*true/m.test(fm);
      const largo = solo ? 0 : Math.min(TOPE_DESCRIPCION, (campoYaml(fm, 'description') + campoYaml(fm, 'when_to_use')).length);
      skillsTexto += largo;
      skills.push({ nombre: n, caracteres: largo, solo_con_comando: solo });
    }
  } catch { /* sin skills del proyecto */ }
  if (skills.length) {
    fuentes.push({ tipo: 'skills', ruta: '.claude/skills/*/SKILL.md (description + when_to_use)', lineas: null, caracteres: skillsTexto, estimado: estimar(skillsTexto, 'prosa'), avisos: [], skills });
  }

  // MCP del proyecto: solo nombre y type. Cada uno suma al arranque: con la búsqueda de herramientas diferida solo
  // pesan los nombres; sin ella, las definiciones completas.
  const mcp = [];
  const j = leerJson(path.join(raiz, '.mcp.json'));
  if (j && j.mcpServers && typeof j.mcpServers === 'object') {
    const textos = fuentes.filter((f) => f.tipo !== 'memoria').map((f) => {
      const abs = path.isAbsolute(f.ruta) ? f.ruta : path.join(raiz, f.ruta);
      return leerTexto(abs.replace(/^~/, os.homedir())) ?? '';
    }).join('\n');
    const permisos = ['settings.json', 'settings.local.json'].map((n) => leerTexto(path.join(raiz, '.claude', n)) ?? '').join('\n');
    for (const nombre of Object.keys(j.mcpServers)) {
      const tipo = typeof j.mcpServers[nombre]?.type === 'string' ? j.mcpServers[nombre].type : '[FALTA: type]';
      const mencionado = textos.includes(nombre) || permisos.includes(`mcp__${nombre}`);
      mcp.push({ nombre: limpiarTexto(nombre), tipo, uso_aparente: mencionado });
    }
  }

  // Hooks UserPromptSubmit: lo que inyectan entra a la conversación junto a cada mensaje (doc de hooks).
  for (const n of ['settings.json', 'settings.local.json']) {
    const s = leerJson(path.join(raiz, '.claude', n));
    if (s?.hooks?.UserPromptSubmit) avisos.push(`.claude/${n} tiene hooks UserPromptSubmit: si inyectan texto, entra a la conversación junto a cada mensaje; revisa que sea corto.`);
  }

  const claudeMd = leerTexto(path.join(raiz, 'CLAUDE.md'));
  const bloques = claudeMd ? partirEnBloques(claudeMd) : [];
  const total = fuentes.reduce((a, f) => ({ tokens: a.tokens + (f.estimado.tokens ?? 0), minimo: a.minimo + (f.estimado.minimo ?? 0) }), { tokens: 0, minimo: 0 });
  const movibles = bloques.filter((b) => ['procedimiento', 'zona', 'arbol'].includes(b.etiqueta)).map((b) => b.n);
  const pasaUmbral = fuentes.some((f) => f.avisos.length) || mcp.some((m) => !m.uso_aparente);
  if (mcp.some((m) => !m.uso_aparente)) avisos.push('Hay MCP sin uso aparente en el proyecto: cada MCP suma al arranque (con la búsqueda de herramientas diferida solo pesan los nombres; sin ella, las definiciones completas). Si no lo usas aquí, apágalo con /mcp.');

  return {
    ok: true,
    fecha: fechaLocal(),
    proyecto: path.basename(raiz),
    fuentes,
    total,
    mcp,
    claude_md: claudeMd == null ? null : {
      lineas: contarLineas(claudeMd),
      lineas_despues: contarLineas(planMudanza(claudeMd, bloques, movibles).nuevo),
      movibles,
      bloques,
    },
    pasa_umbral: pasaUmbral,
    avisos,
    recomendacion: 'Para una auditoría general de calidad de tu CLAUDE.md está el plugin claude-md-management de Anthropic; aquí solo se mide el costo y se propone la mudanza.',
  };
}

/** Diff simple por líneas (antes/después), suficiente para revisar una mudanza de bloques. */
export function diffLineas(antes, despues, nombre) {
  const a = antes.split('\n');
  const b = despues.split('\n');
  const out = [`--- ${nombre} (antes, ${a.length} líneas)`, `+++ ${nombre} (después, ${b.length} líneas)`];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    const k = b.indexOf(a[i], j);
    if (i < a.length && (k === -1 || k - j > 50)) { out.push(`-${a[i]}`); i++; } else { out.push(`+${b[j]}`); j++; }
  }
  return out.join('\n') + '\n';
}

/** Arma el CLAUDE.md nuevo y los archivos destino para los bloques elegidos. No escribe. */
export function planMudanza(claudeMd, bloques, numeros) {
  const lineas = claudeMd.split('\n');
  const elegidos = bloques.filter((b) => numeros.includes(b.n));
  const archivos = [];
  const retirados = [];
  const nuevo = [];
  for (const b of bloques) {
    const texto = lineas.slice(b.desde - 1, b.hasta);
    if (!elegidos.includes(b)) { nuevo.push(...texto); continue; }
    if (b.etiqueta === 'procedimiento') {
      const nombre = b.destino.split('/')[2];
      archivos.push({
        ruta: b.destino,
        contenido: `---\nname: ${nombre}\ndescription: >-\n  Procedimiento «${b.titulo}» que vivía en CLAUDE.md. Úsala cuando la tarea sea «${b.titulo}».\ndisable-model-invocation: true\n---\n\n${texto.join('\n').trim()}\n`,
      });
      nuevo.push(`- «${b.titulo}»: está en la skill /${nombre} (se carga solo cuando la llamas).`, '');
    } else if (b.etiqueta === 'zona') {
      archivos.push({ ruta: b.destino, contenido: `---\npaths:\n  - "${b.paths}"\n---\n\n${texto.join('\n').trim()}\n` });
      nuevo.push(`- Reglas de \`${b.paths.replace('/**', '/')}\`: en ${b.destino} (se cargan al tocar esa carpeta).`, '');
    } else if (b.etiqueta === 'arbol') {
      retirados.push(texto.join('\n'));
    } else {
      nuevo.push(...texto);
    }
  }
  return { nuevo: nuevo.join('\n'), archivos, retirados, elegidos: elegidos.map((b) => b.n) };
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'mover'], ['json', 'escribir', 'si', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  if (o.mover && !o.si && !o.escribir) salirUso('--mover va con --si (aplicar) o con --escribir (solo propuesta)');
  if (o.si && !o.mover) salirUso('--si necesita --mover con los números de bloque que aprobaste');
  let numeros = [];
  if (o.mover) {
    numeros = String(o.mover).split(',').map((x) => Number(x.trim()));
    if (numeros.some((x) => !Number.isInteger(x) || x < 1)) salirUso('--mover lleva números de bloque separados por coma, como 2,5');
  }
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  const r = medirArranque(raiz);
  const salida = (obj, codigo) => {
    if (o.json) process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
    else {
      const l = [`# Arranque de ${obj.proyecto ?? r.proyecto}`, ''];
      l.push(`Antes del primer mensaje: ${rangoEnTexto(r.total)}.`, '');
      for (const f of r.fuentes) l.push(`- ${f.tipo}: \`${f.ruta}\` · ${f.lineas ?? '-'} líneas · ${rangoEnTexto(f.estimado)}${f.avisos.length ? ` · ${f.avisos.join('; ')}` : ''}`);
      for (const m of r.mcp) l.push(`- MCP \`${m.nombre}\` (${m.tipo})${m.uso_aparente ? '' : ' · sin uso aparente en el proyecto'}`);
      if (r.claude_md) {
        l.push('', `## Bloques de CLAUDE.md (${r.claude_md.lineas} líneas hoy; ${r.claude_md.lineas_despues} si se mudan los propuestos)`, '');
        for (const b of r.claude_md.bloques) l.push(`${b.n}. «${b.titulo}» (líneas ${b.desde}-${b.hasta}) · ${b.etiqueta}${b.destino ? ` → ${b.destino}` : ''}${b.motivo ? ` · ${b.motivo}` : ''}`);
      }
      for (const a of r.avisos) l.push('', `Aviso: ${a}`);
      if (obj.mensaje) l.push('', obj.mensaje);
      l.push('', r.recomendacion);
      process.stdout.write(l.join('\n') + '\n');
    }
    process.exit(codigo);
  };

  if (!o.mover) salida(r, r.pasa_umbral ? 1 : 0);
  if (!r.claude_md) salida({ ...r, ok: false, mensaje: 'No hay CLAUDE.md en la raíz del proyecto: no hay nada que mudar.' }, 1);
  const claudeMd = fs.readFileSync(path.join(raiz, 'CLAUDE.md'), 'utf8');
  const malos = numeros.filter((n) => !r.claude_md.bloques.some((b) => b.n === n && ['procedimiento', 'zona', 'arbol'].includes(b.etiqueta)));
  if (malos.length) salida({ ...r, ok: false, mensaje: `No pasa: los bloques ${malos.join(', ')} no existen o no se mudan con el script (las lecciones se reescriben a mano).` }, 1);
  const plan = planMudanza(claudeMd, r.claude_md.bloques, numeros);
  const diff = diffLineas(claudeMd, plan.nuevo, 'CLAUDE.md');
  const sello = fechaHoraLocal();

  if (o.escribir && !o.si) {
    const dir = path.join(raiz, CARPETA, 'reportes', `${fechaLocal()}-arranque`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'CLAUDE.md.propuesto'), plan.nuevo);
    fs.writeFileSync(path.join(dir, 'diff.txt'), diff);
    for (const a of plan.archivos) {
      fs.mkdirSync(path.join(dir, 'destinos', path.dirname(a.ruta)), { recursive: true });
      fs.writeFileSync(path.join(dir, 'destinos', a.ruta), a.contenido);
    }
    salida({ ...r, propuesta: path.relative(raiz, dir), diff, mensaje: `Propuesta guardada en ${path.relative(raiz, dir)}/ (no se tocó nada más).` }, 0);
  }

  // --si: aplicar. En «estricto» no se escribe fuera de .token-architect/.
  const { perfil } = leerPerfil(raiz);
  if (perfil === 'estricto' && plan.archivos.length) {
    salida({ ...r, ok: false, perfil, diff, mensaje: 'No pasa: tu perfil «estricto» no deja que un script cree archivos fuera de .token-architect/. Corre con --escribir y copia tú los destinos, o cambia de perfil en empezar.' }, 1);
  }
  const choque = plan.archivos.find((a) => fs.existsSync(path.join(raiz, a.ruta)));
  if (choque) salida({ ...r, ok: false, diff, mensaje: `No pasa: ${choque.ruta} ya existe y no se pisa. Cambia el nombre del encabezado o muévelo a mano.` }, 1);
  const respaldo = path.join(raiz, CARPETA, 'respaldos', `${sello}-arranque`);
  fs.mkdirSync(respaldo, { recursive: true });
  fs.writeFileSync(path.join(respaldo, 'CLAUDE.md'), claudeMd);
  if (plan.retirados.length) fs.writeFileSync(path.join(respaldo, 'bloques-retirados.md'), plan.retirados.join('\n\n') + '\n');
  for (const a of plan.archivos) {
    fs.mkdirSync(path.dirname(path.join(raiz, a.ruta)), { recursive: true });
    fs.writeFileSync(path.join(raiz, a.ruta), a.contenido);
  }
  fs.writeFileSync(path.join(raiz, 'CLAUDE.md'), plan.nuevo);
  salida({ ...r, aplicado: true, perfil, respaldo: path.relative(raiz, respaldo), creados: plan.archivos.map((a) => a.ruta), diff, mensaje: `Listo: respaldo en ${path.relative(raiz, respaldo)}/; creados: ${plan.archivos.map((a) => a.ruta).join(', ') || 'ninguno'}.` }, 0);
}
