#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// armar-mapa.mjs: escribe .token-architect/MAP.md, el mapa corto que Claude consulta antes de buscar: «Empieza por
// aquí» con zonas calientes y lo que no se abre, tabla tema → carpeta, entradas, qué buscador usar, estado del LSP y
// la lista NO ABRIR completa. Ordena archivos por cuántas veces los referencian otros. En monorepos deja un submapa
// por paquete. Nunca copia texto del proyecto: solo rutas, nombres de carpeta y conteos. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARPETA, encontrarRaiz, listarArchivos, limpiarTexto, tieneLlave, fechaLocal, leerArgs, salirUso, leerJson, noAbrirCompleto, interpretePython, lenguajeBuscadores } from './_base.mjs';
import { lenguajeDe, contarLenguajes, dominante, tipoDeProyecto, escalaDe, detectarPaquetes } from './_lenguajes.mjs';

// Tope del mapa: 8,000 caracteres. SessionStart inyecta entero lo que mide menos de 10,000; se deja 20 % de margen
// para la línea de traspaso y para que un proyecto que crece no lo empuje al archivo aparte.
export const TOPE = 8000;
// Lo imprescindible (zonas y NO ABRIR) va en los primeros 1,800 caracteres: si algún día se pasa del tope, la vista
// previa que entra es de 2,000, y así lo importante sigue adentro.
export const PRIMEROS = 1800;
// Cuántas filas de cada sección, antes de recortar por tope (criterio propio: una tabla de más de 25 temas ya no se
// lee de un vistazo; 10 archivos referenciados y 8 entradas bastan para orientarse).
const MAX_TEMAS = 25;
const MAX_RANKING = 10;
const MAX_ENTRADAS = 8;
// Zonas calientes: las 3 carpetas con más cambios en git en los últimos 30 días (un mes cubre el trabajo en curso sin
// arrastrar lo viejo). La persona puede fijar de 1 a 5 en la entrevista.
const ZONAS_AUTO = 3;
const ZONAS_MAX = 5;
const DIAS_GIT = 30;
// Para el ranking de referencias solo se leen archivos de hasta 300 KB y hasta 5,000 archivos: lo demás es generado o
// tarda más de lo que vale.
const RANKING_MAX_BYTES = 300 * 1024;
const RANKING_MAX_ARCHIVOS = 5000;
// Un tema necesita al menos 2 archivos en su carpeta para entrar a la tabla.
const TEMA_MIN_ARCHIVOS = 2;

const AYUDA = `armar-mapa.mjs: el mapa corto de tu proyecto para que Claude sepa qué vive dónde sin leer todo

Uso:
  node armar-mapa.mjs [--raiz .] [--tope ${TOPE}] [--zonas src/pagos,src/auth] [--escribir] [--json]

Lee, si existen, .token-architect/radiografia.json (lista NO ABRIR y escala), config.json (zonas, nombres de temas
y lo que elegiste no abrir), documentos.json (documentos personales), lsp.json (estado del LSP) y lo que haya en
buscar/ (qué buscadores existen y en qué lenguaje). Arma «Empieza por aquí» (zonas calientes y qué no abrir, en los primeros
${PRIMEROS.toLocaleString('en-US')} caracteres), tema → carpeta, entradas, qué buscador usar, LSP, archivos más referenciados y la lista
NO ABRIR completa. En monorepos agrega .token-architect/paquetes/<paquete>.md.

  --tope       caracteres máximos del mapa (por defecto ${TOPE.toLocaleString('en-US')}; nunca más de 10,000)
  --zonas      de 1 a ${ZONAS_MAX} carpetas donde trabajas casi siempre (si no, salen de git)
  --escribir   guarda MAP.md, mapa.json y los submapas en .token-architect/
  --json       salida en JSON

Salida: 0 = el mapa cabe · 1 = no cabe ni recortando (usa submapas) o falta algo · 2 = error de uso.`;

const humano = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.]+/g, ' ').toLowerCase().trim();

function leerSeguro(abs, max) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > max) return null;
    return fs.readFileSync(abs, 'utf8');
  } catch { return null; }
}

/** ¿La ruta casa con una entrada de NO ABRIR? Carpetas («x/») por prefijo, patrones («x/*.svg») por comodín, archivos
 *  exactos. */
export function casa(rel, ruta) {
  const r = ruta.replace(/^\.\//, '');
  if (r.endsWith('/')) return rel.startsWith(r);
  if (r.includes('*')) return new RegExp('^' + r.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$').test(rel);
  return rel === r;
}
export const bloqueada = (rel, noAbrir) => noAbrir.some((n) => casa(rel, n.ruta));

const EXTS_JS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js', '/index.mjs'];

/** Cuántas veces referencian otros archivos a cada archivo (imports relativos de JS/TS, módulos de Python, enlaces y
 *  rutas mencionadas en markdown). */
export function rankear(raiz, archivos) {
  const existe = new Set(archivos);
  const cuenta = new Map();
  const sumar = (destino, origen) => {
    if (!destino || destino === origen || !existe.has(destino)) return;
    cuenta.set(destino, (cuenta.get(destino) ?? 0) + 1);
  };
  const resolverJs = (dir, esp) => {
    const base = path.posix.normalize(path.posix.join(dir, esp));
    for (const e of EXTS_JS) if (existe.has(base + e)) return base + e;
    return null;
  };
  const resolverPy = (dir, mod) => {
    const puntos = /^\.+/.exec(mod)?.[0].length ?? 0;
    const resto = mod.slice(puntos).replace(/\./g, '/');
    const bases = puntos ? [path.posix.join(dir, ...Array(Math.max(0, puntos - 1)).fill('..'), resto)] : [resto, `src/${resto}`];
    for (const b of bases) {
      for (const c of [`${b}.py`, `${b}/__init__.py`]) if (existe.has(path.posix.normalize(c))) return path.posix.normalize(c);
    }
    return null;
  };
  let leidos = 0;
  for (const rel of archivos) {
    if (leidos >= RANKING_MAX_ARCHIVOS) break;
    const lang = lenguajeDe(rel);
    const esMd = /\.mdx?$/i.test(rel);
    if (!lang && !esMd) continue;
    const t = leerSeguro(path.join(raiz, rel), RANKING_MAX_BYTES);
    if (t == null) continue;
    leidos++;
    const dir = path.posix.dirname(rel);
    if (lang === 'javascript' || lang === 'typescript') {
      for (const m of t.matchAll(/(?:from\s+|require\(\s*|import\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) sumar(resolverJs(dir, m[1]), rel);
    } else if (lang === 'python') {
      for (const m of t.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) sumar(resolverPy(dir, m[1] ?? m[2]), rel);
    } else if (esMd) {
      for (const m of t.matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)/g)) sumar(path.posix.normalize(path.posix.join(dir, m[1])), rel);
      for (const m of t.matchAll(/`((?:[\w.-]+\/)+[\w.-]+\.\w+)`/g)) sumar(m[1], rel);
    }
  }
  return [...cuenta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([ruta, referencias]) => ({ ruta, referencias }));
}

/** Carpetas con más cambios en git en los últimos DIAS_GIT días (hasta 2 niveles). */
export function zonasDeGit(raiz, noAbrir) {
  const r = spawnSync('git', ['log', `--since=${DIAS_GIT}.days.ago`, '--name-only', '--pretty=format:'], { cwd: raiz, encoding: 'utf8', timeout: 15000, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const cuenta = new Map();
  for (const l of r.stdout.split('\n')) {
    const rel = l.trim();
    if (!rel || !rel.includes('/') || bloqueada(rel, noAbrir) || rel.startsWith(`${CARPETA}/`)) continue;
    const partes = rel.split('/');
    const zona = partes.slice(0, Math.min(2, partes.length - 1)).join('/');
    cuenta.set(zona, (cuenta.get(zona) ?? 0) + 1);
  }
  return [...cuenta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([ruta, cambios]) => ({ ruta: `${ruta}/`, cambios }));
}

/** Nombres de tema que aprobó la persona (config.json → nombres_temas: {"src/pagos/": "cobros"}). Así un nombre en
 *  lenguaje llano no se pierde al volver a armar el mapa. */
function nombresTemas(cfg) {
  const n = cfg?.nombres_temas;
  if (!n || typeof n !== 'object' || Array.isArray(n)) return {};
  const r = {};
  for (const [ruta, nombre] of Object.entries(n)) {
    if (typeof nombre !== 'string' || !nombre.trim() || /[\n\r|`]/.test(nombre)) continue;
    r[`${ruta.replace(/^\.\//, '').replace(/\/+$/, '')}/`] = nombre.trim().slice(0, 60);
  }
  return r;
}

function temas(archivos, prefijo = '', nombres = {}) {
  const cuenta = new Map();
  for (const rel of archivos) {
    const sub = prefijo ? rel.slice(prefijo.length) : rel;
    const partes = sub.split('/');
    for (let d = 1; d <= Math.min(2, partes.length - 1); d++) {
      const dir = partes.slice(0, d).join('/');
      if (partes.slice(0, d).some((p) => p.startsWith('.'))) continue;
      cuenta.set(dir, (cuenta.get(dir) ?? 0) + 1);
    }
  }
  const filas = [...cuenta]
    .filter(([, n]) => n >= TEMA_MIN_ARCHIVOS)
    .map(([dir, n]) => ({ tema: nombres[`${prefijo}${dir}/`] ?? humano(dir.split('/').pop()), ruta: `${prefijo}${dir}/`, archivos: n, nivel: dir.split('/').length }));
  // Primero las de primer nivel con más archivos, luego las de segundo nivel.
  filas.sort((a, b) => a.nivel - b.nivel || b.archivos - a.archivos || a.ruta.localeCompare(b.ruta));
  return filas.slice(0, MAX_TEMAS).map(({ nivel, ...f }) => f);
}

function entradas(raiz, archivos, prefijo = '') {
  const res = [];
  const pkg = leerJson(path.join(raiz, prefijo, 'package.json'));
  for (const v of [pkg?.main, pkg?.module, typeof pkg?.bin === 'string' ? pkg.bin : null, ...(pkg?.bin && typeof pkg.bin === 'object' ? Object.values(pkg.bin) : [])]) {
    if (typeof v === 'string') {
      const rel = path.posix.normalize(path.posix.join(prefijo, v));
      if (archivos.includes(rel)) res.push(rel);
    }
  }
  const RE = /(^|\/)(index|main|app|server|cli|manage|__main__|lib|mod)\.(js|mjs|cjs|ts|tsx|jsx|py|go|rs|rb|php|java|kt|swift|cs)$/;
  for (const rel of archivos) {
    const sub = rel.slice(prefijo.length);
    if (sub.split('/').length <= 3 && RE.test(sub)) res.push(rel);
  }
  return [...new Set(res)].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).slice(0, MAX_ENTRADAS);
}

/** Cómo se llama a los buscadores. Decide con lo que hay en disco (buscar/ e indice/meta.json), no con la preferencia
 *  de config.json, que puede ser «auto»; si todavía no hay buscadores, anota la preferencia para el mapa.json. */
function comandoBuscador(raiz, cfg) {
  const enDisco = lenguajeBuscadores(raiz);
  const lang = enDisco ?? (cfg?.lenguaje_buscadores === 'python' ? 'python' : 'node');
  const dir = path.join(raiz, CARPETA, 'buscar');
  const ext = lang === 'python' ? 'py' : 'mjs';
  const existen = enDisco != null;
  const py = lang === 'python' ? interpretePython(raiz) : null;
  const llamar = (b) => (lang === 'python' ? `${py} -I ${CARPETA}/buscar/${b}.py` : `node ${CARPETA}/buscar/${b}.mjs`);
  return { lang, existen, simbolo: fs.existsSync(path.join(dir, `simbolo.${ext}`)), llamar };
}

/** Arma el texto del mapa por secciones y lo recorta por prioridad hasta caber en el tope. */
function componer({ titulo, encabezado, zonas, noAbrir, temasF, entradasF, ranking, buscador, lsp, paquetes, documentos = false, tope }) {
  const resumenNoAbrir = noAbrir.slice(0, 6).map((n) => `\`${n.ruta}\``).join(', ');
  const empieza = [
    '## Empieza por aquí',
    zonas.length ? `- Zonas donde más se trabaja: ${zonas.map((z) => `\`${z.ruta}\`${z.cambios != null ? ` (${z.cambios} cambios en ${DIAS_GIT} días)` : ''}`).join(', ')}.` : '- Zonas donde más se trabaja: [FALTA: sin historial de git; dilas en la entrevista].',
    `- No abrir enteros: ${resumenNoAbrir || 'nada marcado todavía'}${noAbrir.length > 6 ? ` y ${noAbrir.length - 6} más` : ''}; \`.env*\`, llaves y credenciales nunca. Lista completa al final.`,
    buscador.existen ? `- Antes de buscar a mano: \`${buscador.llamar('donde')} <tema>\` (da archivo:línea).` : '- Buscadores: todavía no se generan (skill crear-buscadores).',
  ];
  const sec = {
    temas: ['## Tema → dónde', '| Tema | Dónde | Archivos |', '|---|---|---|', ...temasF.map((t) => `| ${t.tema} | \`${t.ruta}\` | ${t.archivos} |`)],
    paquetes: paquetes.length ? ['## Paquetes (lee su submapa solo si la tarea cae ahí)', ...paquetes.map((p) => `- \`${p.ruta}/\` → \`${CARPETA}/paquetes/${p.nombre}.md\``)] : [],
    entradas: entradasF.length ? ['## Entradas', ...entradasF.map((e) => `- \`${e}\``)] : [],
    buscadores: ['## Qué buscador usar', buscador.existen
      ? `- «¿Dónde se maneja X?» → \`${buscador.llamar('donde')} X\``
      : '- «¿Dónde se maneja X?» → busca primero en «Tema → dónde».',
    buscador.simbolo ? `- «¿Dónde se define Y?» → herramienta LSP si está lista; si no, \`${buscador.llamar('simbolo')} Y\`` : '- «¿Dónde se define Y?» → herramienta LSP si está lista; si no, búsqueda de texto.',
    buscador.existen ? `- «¿Quién menciona Z?» → \`${buscador.llamar('texto')} Z\`` : '- «¿Quién menciona Z?» → búsqueda de texto acotada a la zona.'],
    lsp: lsp.length ? ['## LSP', `- ${lsp.map((l) => `${l.lenguaje}: ${l.estado}`).join(' · ')}`] : [],
    documentos: documentos ? ['## Documentos', `- PDF, Word y Excel descritos por estructura en \`${CARPETA}/documentos.md\`; los personales ya están en NO ABRIR.`] : [],
    ranking: ranking.length ? ['## Archivos más referenciados', ...ranking.map((r, i) => `${i + 1}. \`${r.ruta}\` (${r.referencias})`)] : [],
    noabrir: ['## NO ABRIR', ...noAbrir.map((n) => `- \`${n.ruta}\` · ${n.modo === 'por-rango' ? 'leer por rango' : 'no abrir'} (${n.motivo})`), '- `.env*`, llaves y credenciales · nunca (los scripts los saltan por código)'],
  };
  // Orden de recorte cuando no cabe: primero el ranking, luego entradas, luego filas de temas, luego el detalle de
  // NO ABRIR (el resumen de arriba se queda).
  const recortables = ['ranking', 'entradas', 'temas', 'noabrir'];
  const unir = () => [titulo, encabezado, '', ...empieza, '', ...['temas', 'paquetes', 'entradas', 'buscadores', 'lsp', 'documentos', 'ranking', 'noabrir'].flatMap((k) => (sec[k].length ? [...sec[k], ''] : []))].join('\n');
  let texto = unir();
  const recortes = [];
  for (const k of recortables) {
    const minimo = k === 'temas' ? 5 : k === 'noabrir' ? 1 : 0; // temas: encabezado, cabecera, separador y 2 filas
    while (texto.length > tope && sec[k].length > minimo) {
      sec[k].pop();
      if (sec[k].length === minimo && minimo === 0) sec[k] = [];
      recortes.push(k);
      texto = unir();
    }
  }
  const primeros = [titulo, encabezado, '', ...empieza].join('\n').length;
  return { texto, recortes: [...new Set(recortes)], cabe: texto.length <= tope, primeros };
}

/** Todo el mapa (raíz y submapas). No escribe. */
export function armarMapa(raiz, { tope = TOPE, zonasFijas = null } = {}) {
  const avisos = [];
  const archivos = listarArchivos(raiz);
  const radio = leerJson(path.join(raiz, CARPETA, 'radiografia.json'));
  const cfg = leerJson(path.join(raiz, CARPETA, 'config.json')) ?? {};
  const lspJ = leerJson(path.join(raiz, CARPETA, 'lsp.json'));
  if (!radio) avisos.push('No hay .token-architect/radiografia.json: la lista NO ABRIR solo trae lo que elegiste en config.json y los documentos personales. Corre la radiografía primero.');
  // NO ABRIR = radiografía + lo que elegiste en config.json + documentos personales de documentos.json.
  const noAbrir = noAbrirCompleto(raiz, Array.isArray(radio?.no_abrir) ? radio.no_abrir : []);
  const nombres = nombresTemas(cfg);
  const hayDocumentos = fs.existsSync(path.join(raiz, CARPETA, 'documentos.md'));
  const visibles = archivos.filter((a) => !bloqueada(a, noAbrir));
  const paquetes = detectarPaquetes(raiz, archivos);
  const lenguajes = contarLenguajes(visibles);
  const tipo = tipoDeProyecto(archivos);
  const escala = escalaDe(archivos.length, tipo, paquetes);

  // Zonas: las que fijó la persona (que existan) o las de git; sin git, las 3 carpetas con más archivos.
  let zonas = [];
  // config.json puede traer las zonas como lista o como texto separado por comas (así sale de la entrevista).
  const deConfig = Array.isArray(cfg.zonas_calientes) ? cfg.zonas_calientes
    : typeof cfg.zonas_calientes === 'string' && !cfg.zonas_calientes.startsWith('«') ? cfg.zonas_calientes.split(',').map((z) => z.trim()).filter(Boolean) : null;
  const fijas = zonasFijas ?? deConfig;
  if (fijas?.length) {
    for (const z of fijas.slice(0, ZONAS_MAX)) {
      const limpia = String(z).replace(/^\.\//, '').replace(/\/+$/, '');
      if (!limpia || limpia.includes('..') || path.isAbsolute(limpia) || !fs.existsSync(path.join(raiz, limpia))) avisos.push(`La zona «${limpia}» no existe en el proyecto; la salté.`);
      else zonas.push({ ruta: `${limpia}/`, cambios: null });
    }
  }
  if (!zonas.length) {
    zonas = (zonasDeGit(raiz, noAbrir) ?? []).slice(0, ZONAS_AUTO);
    if (!zonas.length) zonas = temas(visibles, '', nombres).slice(0, ZONAS_AUTO).map((t) => ({ ruta: t.ruta, cambios: null }));
  }

  const buscador = comandoBuscador(raiz, cfg);
  const lsp = Array.isArray(lspJ?.lenguajes) ? lspJ.lenguajes.map((l) => ({ lenguaje: l.lenguaje, estado: l.estado })) : [];
  const ranking = rankear(raiz, visibles).slice(0, MAX_RANKING);
  const titulo = `# Mapa de ${path.basename(raiz)}`;
  const encabezado = `Generado por Token Architect el ${fechaLocal()} · ${archivos.length.toLocaleString('en-US')} archivos · escala ${escala} · tipo ${tipo}${dominante(lenguajes) ? ` · lenguaje ${dominante(lenguajes)}` : ''}. Se regenera con la skill mapa-del-proyecto; los nombres de tema van en config.json (nombres_temas).`;
  const raizMapa = componer({ titulo, encabezado, zonas, noAbrir, temasF: temas(visibles, '', nombres), entradasF: entradas(raiz, visibles), ranking, buscador, lsp, paquetes, documentos: hayDocumentos, tope });

  const submapas = paquetes.map((p) => {
    const dentro = visibles.filter((a) => a.startsWith(`${p.ruta}/`));
    const m = componer({
      titulo: `# Submapa de ${p.ruta}/`,
      encabezado: `Paquete de ${path.basename(raiz)} · ${dentro.length} archivos. Léelo solo si la tarea cae en \`${p.ruta}/\`.`,
      zonas: zonas.filter((z) => z.ruta.startsWith(`${p.ruta}/`)),
      noAbrir: noAbrir.filter((n) => n.ruta.startsWith(`${p.ruta}/`)),
      temasF: temas(dentro, `${p.ruta}/`, nombres),
      entradasF: entradas(raiz, dentro, `${p.ruta}/`),
      ranking: ranking.filter((r) => r.ruta.startsWith(`${p.ruta}/`)),
      buscador, lsp: [], paquetes: [], tope,
    });
    return { nombre: p.nombre, ruta: p.ruta, ...m };
  });

  // Nada con forma de llave ni invisibles: rutas y nombres de carpeta pasan por el mismo filtro.
  const limpio = (t) => limpiarTexto(t);
  const mapa = {
    version: 1,
    fecha: fechaLocal(),
    escala,
    tipo_proyecto: tipo,
    lenguaje_buscadores: buscador.lang,
    zonas,
    temas: temas(visibles, '', nombres),
    entradas: entradas(raiz, visibles),
    ranking,
    no_abrir: noAbrir,
    paquetes: paquetes.map((p) => ({ ...p, submapa: `${CARPETA}/paquetes/${p.nombre}.md` })),
  };
  const texto = limpio(raizMapa.texto);
  const ok = raizMapa.cabe && raizMapa.primeros <= PRIMEROS && submapas.every((s) => s.cabe);
  if (!raizMapa.cabe) avisos.push(`El mapa no cabe en ${tope.toLocaleString('en-US')} caracteres ni recortando: hace falta un submapa por carpeta grande.`);
  if (raizMapa.primeros > PRIMEROS) avisos.push(`Las zonas y lo que no se abre ocupan ${raizMapa.primeros} caracteres; deben caber en ${PRIMEROS}. Usa menos zonas o rutas más cortas.`);
  if (tieneLlave(raizMapa.texto)) avisos.push('Una ruta tenía forma de llave y se tapó en el mapa.');
  return {
    ok,
    caracteres: texto.length,
    primeros: raizMapa.primeros,
    recortes: raizMapa.recortes,
    texto,
    submapas: submapas.map((s) => ({ nombre: s.nombre, ruta: s.ruta, caracteres: s.texto.length, cabe: s.cabe, texto: limpio(s.texto) })),
    mapa: JSON.parse(limpio(JSON.stringify(mapa))),
    avisos,
  };
}

const esPrincipal = (() => {
  try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (esPrincipal) {
  const o = leerArgs(process.argv.slice(2), ['raiz', 'tope', 'zonas'], ['json', 'escribir', 'help', 'h']);
  if (o.help || o.h) { process.stdout.write(AYUDA + '\n'); process.exit(0); }
  if (o._.length) salirUso(`no esperaba «${o._[0]}»`);
  const tope = o.tope == null ? TOPE : Number(o.tope);
  if (!Number.isInteger(tope) || tope < PRIMEROS || tope > 10000) salirUso(`--tope va de ${PRIMEROS} a 10000 (entero, sin comas)`);
  const zonas = o.zonas ? String(o.zonas).split(',').map((z) => z.trim()).filter(Boolean) : null;
  if (zonas && (zonas.length > ZONAS_MAX || zonas.some((z) => /[\n\r]|^-{3}|\.\./.test(z) || path.isAbsolute(z)))) salirUso(`--zonas lleva de 1 a ${ZONAS_MAX} rutas relativas, sin «..»`);
  const base = o.raiz ? path.resolve(o.raiz) : process.cwd();
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) salirUso(`no existe la carpeta ${base}`);
  const raiz = o.raiz ? base : encontrarRaiz(base);
  const r = armarMapa(raiz, { tope, zonasFijas: zonas });
  if (o.escribir && r.ok) {
    const dir = path.join(raiz, CARPETA);
    fs.mkdirSync(path.join(dir, 'paquetes'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'MAP.md'), r.texto);
    fs.writeFileSync(path.join(dir, 'mapa.json'), JSON.stringify(r.mapa, null, 2) + '\n');
    for (const s of r.submapas) fs.writeFileSync(path.join(dir, 'paquetes', `${s.nombre}.md`), s.texto);
  }
  if (o.json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else {
    process.stdout.write(r.texto);
    process.stdout.write(`\n---\n${r.caracteres.toLocaleString('en-US')} caracteres (tope ${tope.toLocaleString('en-US')}); zonas y NO ABRIR en los primeros ${r.primeros}.${r.recortes.length ? ` Recortado: ${r.recortes.join(', ')}.` : ''}${r.submapas.length ? ` Submapas: ${r.submapas.map((s) => s.nombre).join(', ')}.` : ''}\n`);
    for (const a of r.avisos) process.stdout.write(`Aviso: ${a}\n`);
    if (o.escribir && !r.ok) process.stdout.write('No se escribió nada porque el mapa no pasa.\n');
  }
  process.exit(r.ok ? 0 : 1);
}
