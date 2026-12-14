// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// _base.mjs: piezas comunes de los scripts de Token Architect (raíz del proyecto, archivos que nunca se abren,
// limpieza de llaves e invisibles, fechas locales). Hay una copia idéntica en cada skill que la usa y otra en
// scripts/ del plugin, para que cada skill funcione sola después de «exportar»; tests/base-copias.test.mjs revisa que
// todas las copias sean iguales byte a byte. Solo librería estándar.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const CARPETA = '.token-architect';

// Variable para apagar los hooks del plugin en una corrida (la usa la prueba antes/después en su condición «sin»).
export const VAR_APAGADO = 'TOKEN_ARCHITECT_APAGADO';
export const apagado = (env = process.env) => env[VAR_APAGADO] === '1';

/**
 * Sube desde «desde» hasta la primera carpeta que tenga .token-architect/ o .git (carpeta o archivo, como en un
 * worktree). Se toma del cwd y nunca de CLAUDE_PROJECT_DIR, que en un worktree apunta al checkout principal.
 * Si no encuentra ninguna, devuelve «desde» tal cual.
 */
export function encontrarRaiz(desde = process.cwd()) {
  let actual = path.resolve(desde);
  for (;;) {
    if (fs.existsSync(path.join(actual, CARPETA)) || fs.existsSync(path.join(actual, '.git'))) return actual;
    const padre = path.dirname(actual);
    if (padre === actual) return path.resolve(desde);
    actual = padre;
  }
}

/**
 * Si «raiz» es un worktree secundario (su .git es un archivo «gitdir: …/.git/worktrees/<nombre>»), devuelve la raíz
 * del checkout principal. Si no, devuelve null. No llama a git: solo lee ese archivo.
 */
export function raizPrincipal(raiz) {
  const punto = path.join(raiz, '.git');
  let st;
  try { st = fs.statSync(punto); } catch { return null; }
  if (!st.isFile()) return null;
  const linea = fs.readFileSync(punto, 'utf8').trim();
  const m = /^gitdir:\s*(.+)$/m.exec(linea);
  if (!m) return null;
  const gitdir = path.resolve(raiz, m[1].trim());
  const partes = gitdir.split(path.sep);
  const i = partes.lastIndexOf('worktrees');
  if (i < 1 || partes[i - 1] !== '.git') return null;
  return partes.slice(0, i - 1).join(path.sep) || path.sep;
}

// Rutas que ningún script abre, pase lo que pase: archivos de entorno (salvo los de ejemplo), llaves, certificados y
// credenciales. Las reglas deny de Read no frenan a un script, así que el filtro va en el código.
const RE_ENV = /(^|\/)\.env(rc)?(?!\.(example|sample|template)$)(\.[^/]*)?$/i;
const RE_SECRETO = /(^|\/)(id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|credentials\.json|\.npmrc|\.netrc|\.pypirc|\.git-credentials|[^/]*\.(pem|key|p12|pfx|keystore|jks))$/i;
const RE_CARPETA_SECRETA = /(^|\/)(\.ssh|\.aws|\.gnupg|secrets?)\//i;
export function esSecreto(rel) {
  const r = String(rel).replace(/\\/g, '/');
  return RE_ENV.test(r) || RE_SECRETO.test(r) || RE_CARPETA_SECRETA.test(r);
}

// Carpetas que el recorrido propio salta cuando no hay git: dependencias, compilados, cachés y la carpeta del agente.
export const CARPETAS_SALTAR = new Set([
  '.git', CARPETA, 'node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'coverage', '.next', '.nuxt',
  '.cache', '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache', '.gradle', '.idea',
]);

// Tope del recorrido propio: más allá de 50,000 archivos la carpeta no es un proyecto sino un disco entero, y seguir
// tardaría más de lo que un hook o una skill pueden esperar.
export const TOPE_RECORRIDO = 50000;

/**
 * Lista los archivos del proyecto como rutas relativas con «/». Con git usa «git ls-files» (respeta .gitignore e
 * incluye los nuevos sin ignorar); sin git, recorre saltando CARPETAS_SALTAR. Nunca devuelve secretos ni nada de
 * .token-architect/.
 */
export function listarArchivos(raiz) {
  let lista = null;
  if (fs.existsSync(path.join(raiz, '.git'))) {
    const r = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], {
      cwd: raiz, encoding: 'utf8', timeout: 15000, maxBuffer: 256 * 1024 * 1024,
    });
    if (r.status === 0) lista = r.stdout.split('\0').filter(Boolean);
  }
  if (!lista) {
    lista = [];
    const pila = [''];
    while (pila.length && lista.length < TOPE_RECORRIDO) {
      const rel = pila.pop();
      let entradas;
      try { entradas = fs.readdirSync(path.join(raiz, rel), { withFileTypes: true }); } catch { continue; }
      for (const e of entradas) {
        const hijo = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) { if (!CARPETAS_SALTAR.has(e.name)) pila.push(hijo); }
        else if (e.isFile()) lista.push(hijo);
      }
    }
  }
  return lista
    .map((r) => r.replace(/\\/g, '/'))
    .filter((r) => !r.startsWith(`${CARPETA}/`) && !esSecreto(r))
    .sort();
}

// Formas de llave o token conocidas. Lo que tenga esta forma nunca se escribe en el mapa, el índice ni un reporte.
export const RE_LLAVE = /sk-ant-[\w-]{20,}|sk-(?:proj-)?[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abpr]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
// Caracteres invisibles (ancho cero y marcas de dirección): la forma conocida de esconder órdenes en un archivo de
// instrucciones.
export const RE_INVISIBLES = /[​-‏‪-‮⁠-⁤﻿]/g;

export const tieneLlave = (s) => new RegExp(RE_LLAVE.source).test(String(s));
export const tieneInvisibles = (s) => new RegExp(RE_INVISIBLES.source).test(String(s));

/** Quita invisibles y tapa cualquier cosa con forma de llave. */
export function limpiarTexto(s) {
  return String(s ?? '').replace(RE_INVISIBLES, '').replace(RE_LLAVE, '[llave oculta]');
}

const dos = (n) => String(n).padStart(2, '0');
/** Fecha local AAAA-MM-DD (no UTC: en la tarde de México, UTC ya es mañana). */
export function fechaLocal(d = new Date()) {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}
/** Fecha y hora local para nombres de archivo: AAAA-MM-DD-HHMMSS. */
export function fechaHoraLocal(d = new Date()) {
  return `${fechaLocal(d)}-${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}`;
}

/** Lee un JSON; devuelve null si no existe, está roto o no es un objeto. */
export function leerJson(ruta) {
  try {
    const v = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/**
 * La lista NO ABRIR completa, de las tres fuentes que la alimentan: la radiografía (o la lista que pases en «base»),
 * lo que elegiste en config.json (no_abrir: lista de rutas o de {ruta, modo}, o texto separado por comas) y los
 * documentos que carpeta-de-documentos marcó como personales en documentos.json. Cada entrada sale como
 * {ruta, modo, motivo}; sin rutas repetidas (manda la primera), sin «..» y sin rutas absolutas.
 */
export function noAbrirCompleto(raiz, base = null) {
  const dir = path.join(raiz, CARPETA);
  const lista = [];
  const vistas = new Set();
  const sumar = (n, motivo) => {
    const e = typeof n === 'string' ? { ruta: n } : n;
    if (!e || typeof e !== 'object' || typeof e.ruta !== 'string') return;
    const ruta = e.ruta.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!ruta || ruta === '.' || ruta === './' || ruta.split('/').includes('..') || /^(?:\/|~|[A-Za-z]:)/.test(ruta) || vistas.has(ruta)) return;
    vistas.add(ruta);
    lista.push({ ...e, ruta, modo: e.modo ?? 'nunca', motivo: e.motivo ?? motivo });
  };
  const radio = base ?? leerJson(path.join(dir, 'radiografia.json'))?.no_abrir;
  for (const n of Array.isArray(radio) ? radio : []) sumar(n, 'radiografía');
  const cfg = leerJson(path.join(dir, 'config.json'));
  const deConfig = Array.isArray(cfg?.no_abrir) ? cfg.no_abrir
    : typeof cfg?.no_abrir === 'string' && !cfg.no_abrir.startsWith('«') ? cfg.no_abrir.split(',') : [];
  for (const n of deConfig) sumar(n, 'lo elegiste tú');
  const docs = leerJson(path.join(dir, 'documentos.json'));
  for (const f of Array.isArray(docs?.fichas) ? docs.fichas : []) {
    if (f && f.personal === true) sumar({ ruta: f.ruta, modo: 'nunca' }, 'parece tener datos personales (carpeta-de-documentos)');
  }
  return lista;
}

/**
 * Con qué se llama a los buscadores .py. Solo vale un Python: primero el que detectar-entorno probó y quedó en
 * indice/meta.json (interprete), luego el «interprete» de config.json si su nombre es python… o py, y si no, py en
 * Windows y python3 en lo demás. Nunca devuelve «node» ni una ruta absoluta (va en la regla y en el mapa).
 */
export function interpretePython(raiz, plataforma = process.platform) {
  const esPython = (s) => /^(?:python[\d.]*|py)(?: -3)?$/i.test(s);
  const meta = leerJson(path.join(raiz, CARPETA, 'indice', 'meta.json'));
  if (typeof meta?.interprete === 'string' && esPython(meta.interprete.trim())) return meta.interprete.trim();
  const cfg = leerJson(path.join(raiz, CARPETA, 'config.json'));
  const i = typeof cfg?.interprete === 'string' ? cfg.interprete.trim() : '';
  if (i && !/\s-/.test(i)) {
    const nombre = i.replace(/\\/g, '/').split('/').pop().replace(/\.exe$/i, '');
    if (esPython(nombre)) return nombre;
  }
  return plataforma === 'win32' ? 'py' : 'python3';
}

/**
 * Qué buscadores hay de verdad en .token-architect/buscar/: «python» si está donde.py (y meta.json no dice node, o no
 * hay donde.mjs), «node» si está donde.mjs, o null si todavía no se generan. No mira la preferencia de config.json
 * (que puede ser «auto»): manda lo que hay en disco.
 */
export function lenguajeBuscadores(raiz) {
  const dir = path.join(raiz, CARPETA, 'buscar');
  const py = fs.existsSync(path.join(dir, 'donde.py'));
  const js = fs.existsSync(path.join(dir, 'donde.mjs'));
  if (py && js) return leerJson(path.join(raiz, CARPETA, 'indice', 'meta.json'))?.lenguaje === 'python' ? 'python' : 'node';
  return py ? 'python' : js ? 'node' : null;
}

export const PERFILES = ['estricto', 'normal', 'suelto'];
/** Perfil elegido en «empezar». Sin permisos.json (o con un valor raro) se trabaja en «estricto». */
export function leerPerfil(raiz) {
  const p = leerJson(path.join(raiz, CARPETA, 'permisos.json'));
  const perfil = p && PERFILES.includes(p.perfil) ? p.perfil : 'estricto';
  const monitor = perfil !== 'estricto' && p && (p.monitor === 'sí' || p.monitor === true);
  return { perfil, monitor: Boolean(monitor), instalado: Boolean(p) };
}

/** ¿Está activo Token Architect en este proyecto? (lo marca .token-architect/config.json, que deja «empezar»). */
export const activo = (raiz) => fs.existsSync(path.join(raiz, CARPETA, 'config.json'));

/** Ruta relativa con «/», o null si «abs» cae fuera de «raiz». */
export function relativa(raiz, abs) {
  const dentro = (base, ruta) => {
    const r = path.relative(base, ruta);
    return !r || r.startsWith('..') || path.isAbsolute(r) ? null : r.split(path.sep).join('/');
  };
  const destino = path.resolve(raiz, abs);
  const directa = dentro(raiz, destino);
  if (directa) return directa;
  // En macOS /tmp y /var son enlaces a /private/…: se compara también con las rutas reales.
  const real = (r) => {
    try { return fs.realpathSync(r); } catch {
      try { return path.join(fs.realpathSync(path.dirname(r)), path.basename(r)); } catch { return r; }
    }
  };
  return dentro(real(raiz), real(destino));
}

/** Mensaje de error de uso: va a stderr y sale con 2. */
export function salirUso(msg) {
  process.stderr.write(`Error: ${msg}\nPrueba con --help.\n`);
  process.exit(2);
}

/** Lee «--opcion valor» y banderas sueltas. «conValor» lista las opciones que esperan valor. */
export function leerArgs(argv, conValor, banderas) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { o['--'] = argv.slice(i + 1); break; }
    if (a.startsWith('--')) {
      const [nombre, enLinea] = a.slice(2).split(/=(.*)/s);
      if (conValor.includes(nombre)) {
        const v = enLinea ?? argv[++i];
        if (v === undefined || (enLinea === undefined && v.startsWith('--'))) salirUso(`--${nombre} necesita un valor`);
        o[nombre] = v;
      } else if (banderas.includes(nombre)) {
        o[nombre] = true;
      } else {
        salirUso(`opción desconocida: ${a}`);
      }
    } else {
      o._.push(a);
    }
  }
  return o;
}
