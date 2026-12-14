#!/usr/bin/env node
// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
//
// instalar.mjs — escribe en el proyecto de la persona la carpeta de su agente (.token-architect/), a partir de
// plantilla-agente/ y de las respuestas de la entrevista. Sin --si solo muestra el plan. Nunca pisa lo que ya hay en
// .token-architect/memoria/ ni en .token-architect/reportes/, nunca escribe dentro del plugin ni en tu carpeta
// personal, y nunca escribe a través de un enlace simbólico. En la raíz del proyecto solo agrega: el bloque de la
// regla del mapa (delimitado, sin tocar el resto del archivo; con tus reglas de la entrevista adentro, para que se
// carguen siempre), los subagentes, la guardia y settings.local.json combinado con el que ya tengas.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reglasPersona, textoReglasPersona, permisosDeReglas, MAX_REGLAS_PERSONA, TOPE_REGLA_PERSONA } from "../../regla-del-mapa/scripts/regla.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
// skills/empezar/scripts → raíz del plugin (tres carpetas arriba).
export const PLUGIN = path.resolve(AQUI, "..", "..", "..");

// La carpeta del agente. Todo lo suyo vive aquí; la raíz del proyecto casi no se toca (el proyecto ya existe y suele
// ser de un equipo).
export const CARPETA = ".token-architect";
// Carpetas de la persona: lo que ya existe ahí es suyo y no se pisa jamás. Solo se crean los archivos que faltan.
const INTOCABLES = [`${CARPETA}/memoria`, `${CARPETA}/reportes`];
// Se combinan línea a línea (se agregan las que faltan) en vez de pisarse: son listas que la persona suele ampliar.
const COMBINAR = new Set([".gitignore", "env.example"]);
// ESTADO.md es la libreta del proyecto: se crea si falta; si existe, solo se le agrega una línea en «Qué se hizo».
const ESTADO = `${CARPETA}/ESTADO.md`;
// Copias de lo que se pisa o se combina, por si quieres volver atrás.
export const RESPALDOS = `${CARPETA}/respaldos`;
// Un archivo de la plantilla que empieza con esta marca es un bloque: si el destino ya existe (tu CLAUDE.md, tu
// CLAUDE.local.md), solo se cambia lo que está entre las dos marcas, o se agrega al final; lo tuyo no se toca.
export const MARCA_INICIO = "<!-- token-architect:inicio -->";
export const MARCA_FIN = "<!-- token-architect:fin -->";
const IGNORAR = new Set([".DS_Store", "Thumbs.db"]);
// Un campo es «MAYÚSCULAS_CON_GUION_BAJO». Las comillas «así» en minúsculas son texto normal y no se tocan.
const CAMPO = /«([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9_]*)»/g;
// Valor seguro para usar como nombre de archivo o carpeta (un campo dentro de una ruta de la plantilla).
const NOMBRE_SEGURO = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
// Patrones de llaves reales. Son los prefijos públicos y documentados de cada proveedor; el largo mínimo evita
// confundir un texto corto como «sk-1» con una llave. Si alguno aparece en las respuestas, el instalador se niega:
// las llaves van en .env, nunca en respuestas.json ni en .mcp.json.
const SECRETOS = [
  /sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/, // Anthropic / OpenAI
  /(?:sk|rk)_live_[A-Za-z0-9]{16,}/, // Stripe
  /gh[pousr]_[A-Za-z0-9]{30,}/, // GitHub
  /xox[abprs]-[A-Za-z0-9-]{10,}/, // Slack
  /AKIA[0-9A-Z]{16}/, // AWS
  /AIza[0-9A-Za-z_-]{30,}/, // Google
  /EAA[A-Za-z0-9]{60,}/, // Meta (tokens de acceso de Graph)
  /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\./, // JWT
];
// Un valor de env/headers en .mcp.json debe traer al menos una referencia ${VARIABLE}.
const REFERENCIA = /\$\{[A-Z_][A-Z0-9_]*(?::-[^}]*)?\}/;
const TIPOS_MCP = new Set(["stdio", "http", "sse"]);

// ───────────────────────── campos con formato fijo ─────────────────────────
// Si no cuadran, el instalador se niega en vez de dejarle el problema al revisor o a los scripts de las skills.
// Cada regla dice qué espera, en palabras, y cada tope lleva en un comentario por qué es ese número. «lista: true»
// quiere decir que el campo es una lista JSON; las demás son texto de un renglón.
const FALTA = /^\[FALTA[^\]]*\]$/;
const txt = (v) => String(v ?? "").trim();
const unoDe = (...opciones) => (v) => opciones.includes(txt(v));
// Una ruta del proyecto escrita como relativa: sin «..», sin empezar en «/», «~» ni letra de disco, sin comodines.
// Se revisa aquí la forma; que exista se revisa en planear(), que sí conoce la carpeta destino.
const RUTA_RELATIVA = (r) => {
  const t = String(r ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return t.length > 0 && t !== "." && !/^(?:\/|~|[A-Za-z]:)/.test(t) && !t.split("/").includes("..") && !/[*?\[\]{}]/.test(t);
};
export const FORMATOS = {
  PERFIL_PERMISOS: { ok: unoDe("estricto", "normal", "suelto"), espera: "«estricto», «normal» o «suelto»" },
  UBICACION_REGLA: { ok: unoDe("CLAUDE.local.md", ".claude/rules", "CLAUDE.md"), espera: "«CLAUDE.local.md», «.claude/rules» o «CLAUDE.md»" },
  // De 1 a 5 zonas: van en los primeros 1,800 caracteres del mapa (lo que se ve sin abrirlo entero). Cinco rutas con
  // su explicación ya llenan ese espacio; con más, «Empieza por aquí» deja de ser corto y Claude lo lee como lista.
  ZONAS_CALIENTES: {
    lista: true,
    ok: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 5 && v.every(RUTA_RELATIVA),
    espera: "una lista de 1 a 5 rutas relativas de tu proyecto (sin «..», sin rutas absolutas ni comodines)",
  },
  // De 10 a 240 caracteres: con menos de 10 no es una tarea que obligue a buscar; con más de 240 deja de ser una tarea
  // chica que se repite igual en cada corrida de la prueba antes/después.
  TAREA_DE_PRUEBA: { ok: (v) => txt(v).length >= 10 && txt(v).length <= 240, espera: "una tarea de solo lectura en una línea, de 10 a 240 caracteres" },
  LENGUAJE_BUSCADORES: { ok: unoDe("auto", "node", "python"), espera: "«auto», «node» o «python»" },
  // El monitor corre con todos tus permisos fuera del sandbox: en «estricto» no se enciende nunca.
  MONITOR: {
    ok: (v, d) => ["sí", "no"].includes(txt(v)) && !(txt(v) === "sí" && txt(d.PERFIL_PERMISOS) === "estricto"),
    espera: "«sí» o «no» (con el perfil «estricto», solo «no»)",
  },
  VERSIONAR_INDICE: { ok: unoDe("sí", "no"), espera: "«sí» o «no»" },
  // 260 caracteres: el largo máximo clásico de una ruta en Windows; una ruta de intérprete más larga es un error de
  // copia. «ninguno» si detectar-entorno no encontró Node ni Python que funcionen.
  INTERPRETE: { ok: (v) => txt(v).length > 0 && txt(v).length <= 260, espera: "la ruta o el nombre del intérprete (o «ninguno»), en un renglón de 260 caracteres o menos" },
  ESCALA: { ok: unoDe("chico", "mediano", "grande", "documentos"), espera: "«chico», «mediano», «grande» o «documentos» (lo calcula radiografia)" },
  TIPO_PROYECTO: { ok: unoDe("codigo", "documentos", "mixto"), espera: "«codigo», «documentos» o «mixto» (lo calcula radiografia)" },
  // NO ABRIR puede venir vacía (un proyecto limpio). Tope de 40: es lo que cabe en el mapa sin pasar de su tope de
  // 8,000 caracteres con todo lo demás; si radiografia encuentra más, agrupa por carpeta.
  // Las reglas que dictaste van dentro del bloque de la regla del mapa (se cargan en cada sesión): hasta 8 de 200
  // caracteres cada una (criterio propio; más ya es un manual, y el manual vive en .token-architect/CLAUDE.md).
  REGLAS: {
    lista: true,
    ok: (v) => Array.isArray(v) && v.length <= MAX_REGLAS_PERSONA && v.every((x) => typeof x === "string" && txt(x).length <= TOPE_REGLA_PERSONA),
    espera: `una lista (puede ir vacía) de hasta ${MAX_REGLAS_PERSONA} reglas de un renglón, de ${TOPE_REGLA_PERSONA} caracteres o menos cada una`,
  },
  NO_ABRIR: {
    lista: true,
    ok: (v) => Array.isArray(v) && v.length <= 40 && v.every((x) => txt(x).length > 0 && !txt(x).split("/").includes("..") && !/^(?:\/|~|[A-Za-z]:)/.test(txt(x))),
    espera: "una lista (puede ir vacía) de hasta 40 rutas o patrones relativos, sin «..» ni rutas absolutas",
  },
};
// Archivos de la plantilla que solo se instalan si se cumple una condición de las respuestas. Si no se cumple, el
// plan no los menciona y no se escriben (uno que ya exista de antes no se borra).
const regla = (d) => txt(d.UBICACION_REGLA);
export const SOLO_SI = {
  // La regla del mapa va en un solo lugar, el que eligió la persona.
  "CLAUDE.local.md": (d) => regla(d) === "CLAUDE.local.md",
  ".claude/rules/token-architect.md": (d) => regla(d) === ".claude/rules",
  "CLAUDE.md": (d) => regla(d) === "CLAUDE.md",
  // Con VERSIONAR_INDICE = «no», un .gitignore con «*» dentro de la carpeta la deja fuera de git sin tocar el tuyo.
  [`${CARPETA}/.gitignore`]: (d) => txt(d.VERSIONAR_INDICE) !== "sí",
};

// Permisos nativos que dependen del perfil y entran con la instalación (con el mismo «sí» del plan): borrar o mover un
// archivo suelto pregunta en «estricto» y «normal». Son los mismos que escribe regla-del-mapa, que además suma el deny
// de la lista NO ABRIR cuando ya existe el mapa.
export const ASK_POR_PERFIL = { estricto: ["Bash(rm:*)", "Bash(mv:*)"], normal: ["Bash(rm:*)", "Bash(mv:*)"], suelto: [] };

/**
 * Suma al settings.local.json de la plantilla los «ask» del perfil elegido y, si tus reglas nombran rutas que existen
 * («no toques `db/migraciones/` sin preguntarme»), sus ask o deny de Edit/Read (ver permisosDeReglas en regla.mjs).
 * No quita nada.
 */
export function permisosDelPerfil(texto, perfil, extra = { deny: [], ask: [] }) {
  const ask = [...(ASK_POR_PERFIL[txt(perfil)] ?? ASK_POR_PERFIL.estricto), ...(extra.ask ?? [])];
  const deny = extra.deny ?? [];
  if (!ask.length && !deny.length) return texto;
  const s = JSON.parse(texto);
  s.permissions = s.permissions && typeof s.permissions === "object" ? s.permissions : {};
  for (const [k, nuevas] of [["ask", ask], ["deny", deny]]) {
    if (!nuevas.length) continue;
    const previas = Array.isArray(s.permissions[k]) ? s.permissions[k] : [];
    s.permissions[k] = [...previas, ...nuevas.filter((x) => !previas.includes(x))];
  }
  return JSON.stringify(s, null, 2) + "\n";
}

/** Tus reglas de la entrevista, normalizadas como las lee regla-del-mapa. */
const reglasDe = (datos) => reglasPersona({ reglas: datos.REGLAS });

/**
 * Revisa los campos de las respuestas. Ningún texto puede traer saltos de línea ni «---»: varios caen en el
 * encabezado YAML de los subagentes o de las reglas, y ahí un «---» cerraría el encabezado y dejaría meter claves
 * nuevas (por ejemplo permissionMode). Una lista se escribe como lista JSON, un elemento por renglón.
 * Devuelve la lista de problemas en español (vacía si todo cuadra).
 */
export function revisarFormatos(datos) {
  const problemas = [];
  const roto = (s) => /[\r\n\u2028\u2029]/.test(s) || s.includes("---");
  for (const [campo, v] of Object.entries(datos)) {
    if (campo === "mcpServers" || v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (v.some((x) => (typeof x === "object" && x !== null) || roto(String(x)))) {
        problemas.push(`«${campo}»: cada elemento de la lista va en un solo renglón, sin saltos de línea ni «---»`);
      }
    } else if (typeof v === "string" && roto(v)) {
      problemas.push(`«${campo}» tiene que ir en un solo renglón, sin saltos de línea ni «---»`);
    }
  }
  for (const [campo, regla] of Object.entries(FORMATOS)) {
    const v = datos[campo];
    if (v === undefined || v === null) continue; // si falta, lo avisa la revisión de campos
    if (FALTA.test(String(v).trim()) && regla.faltaOk) continue;
    const forma = regla.lista ? Array.isArray(v) : !Array.isArray(v) && typeof v !== "object";
    if (!forma || !regla.ok(v, datos)) {
      problemas.push(`«${campo}» vale «${String(v).slice(0, 40)}»; se espera ${regla.espera}`);
    }
  }
  return problemas;
}

const AYUDA = `instalar.mjs — escribe la carpeta de tu agente en tu proyecto

Uso:
  node instalar.mjs --plantilla <dir> --destino <proyecto> --datos <respuestas.json>        muestra el plan (no escribe)
  node instalar.mjs --plantilla <dir> --destino <proyecto> --datos <respuestas.json> --si   escribe
  Opciones: --json (salida en JSON) · --help

Qué hace:
  - Copia cada archivo de --plantilla a --destino y rellena los campos «CAMPO» con los valores de --datos.
    Texto, número o sí/no se pegan tal cual; una lista se escribe como renglones «- …» (en un .json, como lista
    JSON). «FECHA» se llena sola con hoy.
  - Lo que ya existe en .token-architect/memoria/ y .token-architect/reportes/ no se toca nunca. Otros archivos
    distintos se pisan, pero antes se guarda una copia en .token-architect/respaldos/<fecha-hora>/.
  - Los archivos que empiezan con la marca <!-- token-architect:inicio --> (la regla del mapa en CLAUDE.local.md,
    CLAUDE.md o .claude/rules/) solo cambian lo que está entre las marcas; si no las hay, el bloque va al final.
  - Un .json que ya existe (por ejemplo tu .claude/settings.local.json) se combina: se suman listas y claves, y lo
    tuyo que no choca se queda.
  - .gitignore y env.example se combinan: solo se agregan los renglones que faltan.
  - .token-architect/ESTADO.md se crea si falta; si ya existe, solo se le agrega una línea en «## Qué se hizo».
  - Si --datos trae «mcpServers», escribe .mcp.json (cada servidor con "type" explícito y llaves como \${VAR}) y
    agrega esas variables vacías a env.example.

Se niega (salida 1) si: --destino es la carpeta del plugin o está dentro, es tu carpeta personal ($HOME), está en
~/.claude, hay un enlace simbólico en el camino, las respuestas traen algo que parece una llave, un campo
con formato fijo no cuadra (ver FORMATOS), una zona caliente no existe en el proyecto, un texto trae saltos de
línea o «---», o con --si falta algún campo.
Salida: 0 bien · 1 no pasa (se negó o faltan campos) · 2 error de uso.
`;

// ───────────────────────── utilidades de rutas ─────────────────────────

const real = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};

/** Ruta real aunque todavía no exista (resuelve el padre más cercano que sí existe). */
export function realDeDestino(p) {
  const abs = path.resolve(p);
  if (fs.existsSync(abs)) return real(abs);
  const padre = path.dirname(abs);
  return padre === abs ? abs : path.join(realDeDestino(padre), path.basename(abs));
}

export function dentroDe(hijo, padre) {
  const rel = path.relative(padre, hijo);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

const esEnlace = (p) => {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

// Fecha local, no UTC: en LATAM, de noche la fecha UTC ya es la de mañana y quedaría mal en ESTADO.md y la bitácora.
const dos = (n) => String(n).padStart(2, "0");
const hoyISO = (f = new Date()) => `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
// Carpetas del sistema: escribir ahí rompe la computadora o pide permisos de administrador. Se comparan con la ruta
// real (en macOS /etc es /private/etc). No incluye /var ni /private enteros: ahí vive la carpeta temporal.
const SISTEMA = ["/etc", "/private/etc", "/usr", "/bin", "/sbin", "/System", "/Library", "/Applications", "/opt", "/dev", "/proc", "/sys", "/boot", "C:\\Windows", "C:\\Program Files"];
const sello = () => {
  const f = new Date();
  return `${hoyISO(f).replace(/-/g, "")}-${dos(f.getHours())}${dos(f.getMinutes())}${dos(f.getSeconds())}`;
};

/** ¿Por qué no se puede instalar aquí? Devuelve el motivo en español, o null si se puede. */
export function motivoParaNegarse(destino, { plugin = PLUGIN, plantilla, home = os.homedir() } = {}) {
  const d = realDeDestino(destino);
  const casa = real(home);
  if (dentroDe(d, real(plugin))) {
    return `No instalo dentro de la carpeta del plugin (${plugin}): ahí se borraría en cada actualización. Abre la carpeta de tu proyecto y repite.`;
  }
  if (plantilla && dentroDe(d, real(plantilla))) return "No instalo dentro de la plantilla misma.";
  if (d === casa) return `No instalo en tu carpeta personal (${home}): crea una carpeta para tu proyecto y repite ahí.`;
  if (d === path.parse(d).root) return "No instalo en la raíz del disco: crea una carpeta para tu proyecto.";
  if (d !== casa && dentroDe(casa, d)) return `No instalo en ${d}: contiene tu carpeta personal. Usa la carpeta de tu proyecto.`;
  if (SISTEMA.some((x) => dentroDe(d, x))) return `No instalo en una carpeta del sistema (${d}). Usa la carpeta de tu proyecto.`;
  if (dentroDe(d, path.join(casa, ".claude"))) return "No instalo en ~/.claude: lo tuyo vive en la carpeta de tu proyecto.";
  if (fs.existsSync(d) && !fs.statSync(d).isDirectory()) return `${destino} es un archivo, no una carpeta.`;
  return null;
}

// ───────────────────────── rellenar campos ─────────────────────────

/** Convierte un valor de respuestas.json en texto. Devuelve undefined si falta. */
export function formatear(valor) {
  if (valor === null || valor === undefined) return undefined;
  if (Array.isArray(valor)) return valor.map((x) => `- ${String(x)}`).join("\n");
  if (typeof valor === "object") throw usoMal("un campo debe ser texto, número, sí/no o lista; no un objeto");
  return String(valor);
}

/** Campos «X» que aparecen en un texto. */
export function camposEn(texto) {
  return [...new Set([...texto.matchAll(CAMPO)].map((m) => m[1]))];
}

/** Rellena los «CAMPO» de un texto. Los que no tienen valor se dejan como están y se devuelven en `faltan`. */
export function rellenar(texto, datos) {
  const faltan = new Set();
  const salida = texto.replace(CAMPO, (todo, nombre) => {
    const v = formatear(datos[nombre]);
    if (v === undefined) {
      faltan.add(nombre);
      return todo;
    }
    return v;
  });
  return { texto: salida, faltan: [...faltan] };
}

/**
 * Rellena un .json de la plantilla. Un campo que ocupa todo el valor («"«CAMPO»"») toma el valor JSON tal cual (una
 * lista queda como lista JSON); un campo dentro de un texto más largo se escapa como texto. Así nunca sale un JSON roto
 * por unas comillas o un salto en la respuesta.
 */
export function rellenarJson(texto, datos) {
  const faltan = new Set();
  let salida = texto.replace(/"«([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9_]*)»"/g, (todo, nombre) => {
    const v = datos[nombre];
    if (v === undefined || v === null) {
      faltan.add(nombre);
      return todo;
    }
    if (typeof v === "object" && !Array.isArray(v)) throw usoMal(`«${nombre}» debe ser texto, número, sí/no o lista; no un objeto`);
    return JSON.stringify(v);
  });
  salida = salida.replace(CAMPO, (todo, nombre) => {
    const v = formatear(datos[nombre]);
    if (v === undefined) {
      faltan.add(nombre);
      return todo;
    }
    return JSON.stringify(v).slice(1, -1);
  });
  return { texto: salida, faltan: [...faltan] };
}

const esObjeto = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

/**
 * Junta un JSON que ya existe con el de la plantilla: las listas se suman sin repetir, los objetos se juntan clave por
 * clave y, si las dos traen un valor simple distinto, gana la plantilla (son valores de la entrevista o de seguridad).
 * Lo tuyo que la plantilla no menciona se queda como está.
 */
export function combinarJson(previo, nuevo) {
  if (Array.isArray(previo) && Array.isArray(nuevo)) {
    const ya = new Set(previo.map((x) => JSON.stringify(x)));
    return [...previo, ...nuevo.filter((x) => !ya.has(JSON.stringify(x)))];
  }
  if (esObjeto(previo) && esObjeto(nuevo)) {
    const r = { ...previo };
    for (const [k, v] of Object.entries(nuevo)) r[k] = k in previo ? combinarJson(previo[k], v) : v;
    return r;
  }
  return nuevo;
}

/** Quita el bloque de Token Architect de un texto (con la línea en blanco que lo separaba). Sin las dos marcas, igual. */
export function quitarBloque(actual) {
  const i = actual.indexOf(MARCA_INICIO);
  const f = actual.indexOf(MARCA_FIN);
  if (i < 0 || f < i) return actual;
  return actual.slice(0, i).replace(/\n{2,}$/, "\n") + actual.slice(f + MARCA_FIN.length).replace(/^\n/, "");
}

/** ¿El texto de la plantilla es un bloque delimitado (empieza con la marca de inicio)? */
export const esBloque = (texto) => texto.trimStart().startsWith(MARCA_INICIO);

/**
 * Pone el bloque de la plantilla en un archivo que ya existe: reemplaza lo que haya entre las marcas o, si no las
 * hay, lo agrega al final con una línea en blanco. Lo de afuera de las marcas no se toca.
 */
export function ponerBloque(actual, plantilla) {
  const i0 = plantilla.indexOf(MARCA_INICIO);
  const f0 = plantilla.indexOf(MARCA_FIN);
  const bloque = plantilla.slice(i0, f0 + MARCA_FIN.length);
  const i = actual.indexOf(MARCA_INICIO);
  const f = actual.indexOf(MARCA_FIN);
  if (i < 0 && f < 0) return `${actual.replace(/\s*$/, "")}${actual.trim() ? "\n\n" : ""}${bloque}\n`;
  if (i < 0 || f < i) throw noPasa(`Encontré una sola de las marcas de Token Architect (o al revés). Arréglalo a mano: deja «${MARCA_INICIO}» y «${MARCA_FIN}» juntas, o bórralas las dos.`);
  return `${actual.slice(0, i)}${bloque}${actual.slice(f + MARCA_FIN.length)}`;
}

/** Avisos sobre un settings que ya traía algo riesgoso. No se borra (es tuyo), pero se dice en el plan. */
export function avisosDeSettings(json) {
  const avisos = [];
  const p = (esObjeto(json) && esObjeto(json.permissions)) ? json.permissions : {};
  if (["bypassPermissions", "dontAsk"].includes(p.defaultMode)) avisos.push(`tu settings ya traía "defaultMode": "${p.defaultMode}": Claude no te preguntará nada; te recomiendo quitarlo`);
  if (esObjeto(json) && json.disableAllHooks === true) avisos.push(`tu settings ya traía "disableAllHooks": true: la guardia no correría; te recomiendo quitarlo`);
  const amplios = (p.allow || []).filter((x) => /^(?:Bash|Write|Edit|Read|WebFetch)(?:\(\*\))?$|^mcp__\*?$/.test(String(x)));
  if (amplios.length) avisos.push(`tu settings ya permitía todo en ${amplios.join(", ")}: te recomiendo quitarlo`);
  return avisos;
}

function usoMal(msg) {
  return Object.assign(new Error(msg), { codigo: 2 });
}
function noPasa(msg) {
  return Object.assign(new Error(msg), { codigo: 1 });
}

/** Rutas del objeto (a.b.c) cuyos textos parecen llaves reales. */
export function buscarSecretos(obj, ruta = "") {
  const hallazgos = [];
  if (typeof obj === "string") {
    if (SECRETOS.some((re) => re.test(obj))) hallazgos.push(ruta || "(raíz)");
  } else if (Array.isArray(obj)) {
    obj.forEach((x, i) => hallazgos.push(...buscarSecretos(x, `${ruta}[${i}]`)));
  } else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) hallazgos.push(...buscarSecretos(v, ruta ? `${ruta}.${k}` : k));
  }
  return hallazgos;
}

/** Revisa los servidores MCP: tipo explícito y llaves solo como ${VAR}. Devuelve { problemas, variables }. */
export function revisarMcp(servidores) {
  const problemas = [];
  const variables = new Map(); // VAR → servidor
  if (!servidores || typeof servidores !== "object" || Array.isArray(servidores)) {
    return { problemas: ["mcpServers debe ser un objeto { nombre: { type, … } }"], variables };
  }
  for (const [nombre, s] of Object.entries(servidores)) {
    if (!s || typeof s !== "object") {
      problemas.push(`${nombre}: debe ser un objeto`);
      continue;
    }
    if (!TIPOS_MCP.has(s.type)) problemas.push(`${nombre}: falta "type" explícito (stdio, http o sse)`);
    if (s.type === "stdio" && !s.command) problemas.push(`${nombre}: un servidor stdio necesita "command"`);
    if ((s.type === "http" || s.type === "sse") && !/^https:\/\//.test(s.url || "")) {
      problemas.push(`${nombre}: un servidor ${s.type} necesita "url" con https://`);
    }
    for (const grupo of ["env", "headers"]) {
      for (const [k, v] of Object.entries(s[grupo] || {})) {
        if (typeof v !== "string" || !REFERENCIA.test(v)) {
          problemas.push(`${nombre}.${grupo}.${k}: escribe la llave como \${VARIABLE}, nunca el valor`);
        }
      }
    }
    for (const m of JSON.stringify(s).matchAll(/\$\{([A-Z_][A-Z0-9_]*)/g)) if (!variables.has(m[1])) variables.set(m[1], nombre);
  }
  return { problemas, variables };
}

// ───────────────────────── plantilla → plan ─────────────────────────

function archivosDe(dir, base = "") {
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORAR.has(e.name) || e.isSymbolicLink()) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) salida.push(...archivosDe(path.join(dir, e.name), rel));
    else if (e.isFile()) salida.push(rel);
  }
  return salida.sort();
}

const esBinario = (buf) => buf.subarray(0, 8000).includes(0);

/** Ruta de destino de un archivo de la plantilla: rellena los campos del nombre y comprueba que sea seguro. */
function rutaDestino(rel, datos, faltan) {
  const partes = rel.split("/").map((parte) => {
    const r = rellenar(parte, datos);
    r.faltan.forEach((f) => faltan.add(f));
    for (const nombre of camposEn(parte)) {
      const v = formatear(datos[nombre]);
      if (v !== undefined && (!NOMBRE_SEGURO.test(v) || v === "." || v === "..")) {
        throw noPasa(`El campo «${nombre}» se usa en un nombre de archivo y «${v}» no sirve: solo letras, números, punto, guion y guion bajo.`);
      }
    }
    return r.texto;
  });
  return partes.join("/");
}

const esIntocable = (rel) => INTOCABLES.some((c) => rel === c || rel.startsWith(`${c}/`));

/** Bloques «comentarios + renglón» de un archivo de lista; clave para comparar (env: lo de antes del =). */
function bloques(texto, archivo) {
  const clave = (l) => (archivo === "env.example" ? l.split("=")[0].trim() : l.trim());
  const res = [];
  let comentarios = [];
  for (const linea of texto.split(/\r?\n/)) {
    const t = linea.trim();
    if (!t) {
      comentarios = [];
      continue;
    }
    if (t.startsWith("#")) {
      comentarios.push(linea);
      continue;
    }
    res.push({ clave: clave(linea), lineas: [...comentarios, linea] });
    comentarios = [];
  }
  return res;
}

/** Lo que hay que agregar a un archivo de lista existente para que tenga todos los renglones de la plantilla. */
export function lineasQueFaltan(existente, nuevo, archivo) {
  const ya = new Set(bloques(existente, archivo).map((b) => b.clave));
  return bloques(nuevo, archivo)
    .filter((b) => !ya.has(b.clave))
    .flatMap((b) => b.lineas);
}

/**
 * Calcula qué haría la instalación. No escribe nada.
 * Devuelve: archivos (rel, accion, contenido), faltan (campos sin valor), enlaces (simbólicos en el camino), mcp.
 */
export function planear({ plantilla, destino, datos, hoy = hoyISO() }) {
  // REGLAS_BLOQUE no se pregunta: sale de REGLAS y va dentro del bloque de la regla del mapa (vacío si no hay).
  const reglas = reglasDe(datos);
  const valores = { FECHA: hoy, ...datos, REGLAS_BLOQUE: textoReglasPersona(reglas) };
  const secretos = buscarSecretos(datos);
  if (secretos.length) {
    throw noPasa(`Las respuestas traen algo que parece una llave (${secretos.join(", ")}). Las llaves van en .env, nunca en respuestas.json. Bórrala de ahí y cámbiala en su servicio.`);
  }
  const formatos = revisarFormatos(datos);
  if (formatos.length) {
    throw noPasa(`Hay respuestas con un formato que no sirve:\n  - ${formatos.join("\n  - ")}\nCorrígelas en respuestas.json y repite. No escribí nada.`);
  }
  // Las zonas calientes tienen que existir en el proyecto: van arriba del mapa y en el prompt del explorador.
  if (Array.isArray(datos.ZONAS_CALIENTES)) {
    const noEstan = datos.ZONAS_CALIENTES.filter((z) => !fs.existsSync(path.join(destino, ...txt(z).replace(/\\/g, "/").replace(/\/+$/, "").split("/"))));
    if (noEstan.length) throw noPasa(`Estas zonas calientes no existen en el proyecto: ${noEstan.join(", ")}. Corrígelas en respuestas.json y repite. No escribí nada.`);
  }
  const faltan = new Set();
  const archivos = [];
  const avisos = [];
  let mcpVars = [];
  let mcp = null;

  if (datos.mcpServers !== undefined) {
    const { problemas, variables } = revisarMcp(datos.mcpServers);
    if (problemas.length) throw noPasa(`.mcp.json no pasa:\n  - ${problemas.join("\n  - ")}`);
    mcp = { servidores: Object.keys(datos.mcpServers), variables: [...variables.keys()] };
    mcpVars = [...variables];
  }

  for (const rel of archivosDe(plantilla)) {
    if (SOLO_SI[rel] && !SOLO_SI[rel](datos)) continue;
    const bruto = fs.readFileSync(path.join(plantilla, rel));
    const relDestino = rutaDestino(rel, valores, faltan);
    let contenido = bruto;
    if (!esBinario(bruto)) {
      const esJson = rel.endsWith(".json");
      // Sin reglas, la línea «REGLAS_BLOQUE» se quita entera para no dejar un renglón vacío dentro del bloque.
      const fuente = valores.REGLAS_BLOQUE ? bruto.toString("utf8") : bruto.toString("utf8").replace(/^«REGLAS_BLOQUE»\r?\n/m, "");
      const r = (esJson ? rellenarJson : rellenar)(fuente, valores);
      r.faltan.forEach((f) => faltan.add(f));
      let texto = r.texto;
      if (esJson && !r.faltan.length) {
        try {
          JSON.parse(texto);
        } catch {
          throw noPasa(`${relDestino} no queda como JSON válido con estas respuestas. Es un error de la plantilla del plugin: avísalo.`);
        }
      }
      if (relDestino === ".claude/settings.local.json" && !r.faltan.length) texto = permisosDelPerfil(texto, datos.PERFIL_PERMISOS, permisosDeReglas(destino, reglas));
      if (path.posix.basename(relDestino) === "env.example" && mcpVars.length) {
        // Solo las variables que la plantilla no trae ya: una variable repetida en .env deja mandando a la segunda,
        // vacía, y el conector falla aunque llenes la primera.
        const yaEstan = new Set([...texto.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]));
        const extra = mcpVars.filter(([v]) => !yaEstan.has(v)).map(([v, sv]) => `# Para el conector ${sv}. Ver la guía de conectores.\n${v}=`).join("\n");
        if (extra) texto = `${texto.replace(/\s*$/, "")}\n\n${extra}\n`;
      }
      contenido = Buffer.from(texto, "utf8");
    }
    const a = decidir(destino, relDestino, contenido);
    if (a.avisos) avisos.push(...a.avisos);
    archivos.push(a);
  }

  if (mcp) {
    const ruta = path.join(destino, ".mcp.json");
    let previo = {};
    if (fs.existsSync(ruta)) {
      try {
        previo = JSON.parse(fs.readFileSync(ruta, "utf8"));
      } catch {
        throw noPasa(".mcp.json ya existe y no es JSON válido: arréglalo o muévelo y repite.");
      }
    }
    const junto = { ...previo, mcpServers: { ...(previo.mcpServers || {}), ...datos.mcpServers } };
    archivos.push(decidir(destino, ".mcp.json", Buffer.from(JSON.stringify(junto, null, 2) + "\n")));
  }

  // La regla del mapa vive en un solo lugar. Si en una instalación anterior quedó en otro de los tres archivos, de ahí
  // sale solo el bloque de Token Architect (lo demás del archivo se queda, con copia en respaldos/): dos bloques a la
  // vez se cargan dos veces y el revisor lo cuenta como error.
  for (const rel of ["CLAUDE.local.md", ".claude/rules/token-architect.md", "CLAUDE.md"]) {
    if (!SOLO_SI[rel] || SOLO_SI[rel](datos)) continue;
    const ruta = path.join(destino, ...rel.split("/"));
    if (!fs.existsSync(ruta) || esEnlace(ruta)) continue;
    const actual = fs.readFileSync(ruta, "utf8");
    const sinBloque = quitarBloque(actual);
    if (sinBloque !== actual) archivos.push({ rel, accion: "quitar-bloque", contenido: Buffer.from(sinBloque, "utf8") });
  }

  if (!archivos.some((a) => a.rel === ESTADO)) {
    const texto = `# Estado\nEstado: agente instalado el ${hoy}.\n\n## Qué se hizo\n\n## Qué sigue\n\n## Decisiones\n`;
    archivos.push(decidir(destino, ESTADO, Buffer.from(texto)));
  }

  const enlaces = enlacesEnElCamino(destino, archivos.map((a) => a.rel));
  return { archivos, faltan: [...faltan].sort(), enlaces, mcp, hoy, avisos };
}

function decidir(destino, rel, contenido) {
  const ruta = path.join(destino, ...rel.split("/"));
  const existe = fs.existsSync(ruta);
  const base = path.posix.basename(rel);
  if (rel === ESTADO) return { rel, accion: existe ? "anotar" : "crear", contenido };
  if (!existe) return { rel, accion: "crear", contenido };
  const actual = fs.readFileSync(ruta);
  if (actual.equals(contenido)) return { rel, accion: "igual" };
  if (esIntocable(rel)) return { rel, accion: "conservar" };
  const nuevo = contenido.toString("utf8");
  if (!esBinario(contenido) && esBloque(nuevo)) {
    const junto = Buffer.from(ponerBloque(actual.toString("utf8"), nuevo), "utf8");
    return junto.equals(actual) ? { rel, accion: "igual" } : { rel, accion: "bloque", contenido: junto };
  }
  if (base.endsWith(".json") && !camposEn(nuevo).length) {
    let previo;
    try {
      previo = JSON.parse(actual.toString("utf8"));
    } catch {
      throw noPasa(`${rel} ya existe y no es JSON válido: arréglalo o muévelo y repite. No escribí nada.`);
    }
    const junto = combinarJson(previo, JSON.parse(nuevo));
    const texto = Buffer.from(JSON.stringify(junto, null, 2) + "\n", "utf8");
    const avisos = /settings(\.local)?\.json$/.test(base) ? avisosDeSettings(junto).map((x) => `${rel}: ${x}`) : [];
    return texto.equals(actual) ? { rel, accion: "igual", avisos } : { rel, accion: "combinar-json", contenido: texto, avisos };
  }
  if (COMBINAR.has(base)) {
    const faltan = lineasQueFaltan(actual.toString("utf8"), contenido.toString("utf8"), base);
    return faltan.length ? { rel, accion: "combinar", lineas: faltan } : { rel, accion: "igual" };
  }
  return { rel, accion: "pisar", contenido };
}

/** Enlaces simbólicos por los que se escribiría (la carpeta destino, una intermedia o el archivo mismo). */
export function enlacesEnElCamino(destino, rels) {
  const vistos = new Set();
  const enlaces = [];
  const revisar = (p) => {
    if (vistos.has(p)) return;
    vistos.add(p);
    if (esEnlace(p)) enlaces.push(p);
  };
  revisar(path.resolve(destino));
  for (const rel of [...rels, RESPALDOS]) {
    const partes = rel.split("/");
    for (let i = 1; i <= partes.length; i++) revisar(path.join(path.resolve(destino), ...partes.slice(0, i)));
  }
  return enlaces;
}

// ───────────────────────── escribir ─────────────────────────

/** Agrega la línea de instalación en «## Qué se hizo» de ESTADO.md (o crea la sección si no está). */
export function anotarEstado(texto, linea) {
  const lineas = texto.replace(/\s*$/, "").split("\n");
  const i = lineas.findIndex((l) => /^##\s+Qu[ée] se hizo/i.test(l));
  if (i < 0) return `${lineas.join("\n")}\n\n## Qué se hizo\n${linea}\n`;
  // Si la sección ya tiene renglones «- …», la línea va al final de ellos; si está vacía, justo debajo del título.
  let j = i + 1;
  while (j < lineas.length && lineas[j].trim() === "") j++;
  if (j < lineas.length && lineas[j].startsWith("- ")) {
    while (j < lineas.length && lineas[j].startsWith("- ")) j++;
    lineas.splice(j, 0, linea);
  } else lineas.splice(i + 1, 0, linea);
  return lineas.join("\n") + "\n";
}

export function resumen(plan) {
  const cuenta = (a) => plan.archivos.filter((x) => x.accion === a).length;
  return {
    crear: cuenta("crear"),
    pisar: cuenta("pisar") + cuenta("bloque") + cuenta("combinar-json") + cuenta("quitar-bloque"),
    combinar: cuenta("combinar"),
    conservar: cuenta("conservar"),
    igual: cuenta("igual"),
  };
}

export function instalar({ plantilla, destino, datos, hoy }) {
  // La misma negativa que la línea de comandos, por si alguien llama a esta función directo.
  const motivo = motivoParaNegarse(destino, { plantilla });
  if (motivo) throw noPasa(motivo);
  const plan = planear({ plantilla, destino, datos, hoy });
  if (plan.enlaces.length) throw noPasa(`No escribo a través de enlaces simbólicos: ${plan.enlaces.join(", ")}`);
  if (plan.faltan.length) {
    throw noPasa(`Faltan campos en las respuestas: ${plan.faltan.map((f) => `«${f}»`).join(", ")}. No escribí nada.`);
  }
  const dest = path.resolve(destino);
  const respaldo = path.join(dest, ...RESPALDOS.split("/"), sello());
  fs.mkdirSync(dest, { recursive: true });
  for (const a of plan.archivos) {
    const ruta = path.join(dest, ...a.rel.split("/"));
    if (a.accion === "crear" && a.rel !== ESTADO) {
      fs.mkdirSync(path.dirname(ruta), { recursive: true });
      fs.writeFileSync(ruta, a.contenido);
    } else if (["pisar", "bloque", "combinar-json", "quitar-bloque"].includes(a.accion)) {
      const copia = path.join(respaldo, ...a.rel.split("/"));
      fs.mkdirSync(path.dirname(copia), { recursive: true });
      fs.copyFileSync(ruta, copia);
      fs.writeFileSync(ruta, a.contenido);
    } else if (a.accion === "combinar") {
      const actual = fs.readFileSync(ruta, "utf8");
      const sep = actual.endsWith("\n") ? "" : "\n";
      fs.writeFileSync(ruta, `${actual}${sep}\n# Agregado por el instalador del agente (${plan.hoy})\n${a.lineas.join("\n")}\n`);
    }
  }
  const r = resumen(plan);
  // Se cuenta igual que el plan («crear (N)»): ESTADO.md va aparte porque es donde se escribe esta línea.
  const nuevos = plan.archivos.filter((x) => x.accion === "crear" && x.rel !== ESTADO).length;
  const linea = `- ${plan.hoy} · Instalé el agente con instalar.mjs: ${nuevos} archivos nuevos, ${r.pisar} actualizados (copia en ${RESPALDOS}/), ${r.conservar} tuyos sin tocar.`;
  const estado = path.join(dest, ESTADO);
  const a = plan.archivos.find((x) => x.rel === ESTADO);
  const base = a.accion === "anotar" ? fs.readFileSync(estado, "utf8") : a.contenido.toString("utf8");
  fs.writeFileSync(estado, anotarEstado(base, linea));
  return { ...plan, respaldo: r.pisar ? respaldo : null };
}

// ───────────────────────── línea de comandos ─────────────────────────

function leerArgs(argv) {
  const conValor = new Set(["--plantilla", "--destino", "--datos"]);
  const banderas = new Set(["--si", "--json", "--help", "-h"]);
  const op = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (conValor.has(a)) {
      const v = argv[i + 1];
      if (!v || v.startsWith("--")) throw usoMal(`Falta el valor de ${a}.`);
      op[a.slice(2)] = v;
      i++;
    } else if (banderas.has(a)) op[a.replace(/^-+/, "")] = true;
    else throw usoMal(`No conozco «${a}». Mira: node instalar.mjs --help`);
  }
  return op;
}

function lista(rels, tope = 25) {
  return rels.length > tope ? `${rels.slice(0, tope).join(", ")} … y ${rels.length - tope} más` : rels.join(", ");
}

function textoPlan(plan, destino, escrito) {
  const de = (acc) => plan.archivos.filter((a) => a.accion === acc).map((a) => a.rel);
  const estado = plan.archivos.find((a) => a.rel === ESTADO);
  const l = [escrito ? `Listo. Escribí en ${destino}:` : `Esto haría en ${destino} (no escribí nada; repite con --si):`];
  const crear = de("crear").filter((r) => r !== ESTADO);
  if (crear.length) l.push(`  ${escrito ? "creé" : "crear"} (${crear.length}): ${lista(crear)}`);
  if (de("pisar").length) l.push(`  ${escrito ? "actualicé" : "pisar"} (${de("pisar").length}, con copia en ${RESPALDOS}/): ${lista(de("pisar"))}`);
  if (de("bloque").length) l.push(`  ${escrito ? "puse" : "poner"} el bloque de Token Architect (lo demás del archivo no se toca; copia en ${RESPALDOS}/): ${lista(de("bloque"))}`);
  if (de("quitar-bloque").length) l.push(`  ${escrito ? "quité" : "quitar"} el bloque de Token Architect de su lugar anterior (la regla va en un solo archivo; lo demás no se toca; copia en ${RESPALDOS}/): ${lista(de("quitar-bloque"))}`);
  if (de("combinar-json").length) l.push(`  ${escrito ? "combiné" : "combinar"} con tu JSON (lo tuyo se queda; copia en ${RESPALDOS}/): ${lista(de("combinar-json"))}`);
  for (const a of plan.archivos.filter((x) => x.accion === "combinar")) {
    l.push(`  ${escrito ? "agregué a" : "agregar a"} ${a.rel}: ${a.lineas.filter((x) => !x.trim().startsWith("#")).join(", ")}`);
  }
  if (de("conservar").length) l.push(`  no toco (son tuyos): ${lista(de("conservar"))}`);
  if (de("igual").length) l.push(`  ya iguales: ${de("igual").length}`);
  l.push(`  ${ESTADO}: ${estado.accion === "anotar" ? (escrito ? "agregué una línea en «Qué se hizo»" : "agregar una línea en «Qué se hizo»") : (escrito ? "creado" : "crear")}`);
  if (plan.mcp) l.push(`  .mcp.json: conectores ${plan.mcp.servidores.join(", ")} · llaves en .env: ${plan.mcp.variables.join(", ") || "ninguna"}`);
  for (const x of plan.avisos || []) l.push(`  Ojo: ${x}`);
  if (plan.faltan.length) l.push(`Faltan campos: ${plan.faltan.map((f) => `«${f}»`).join(", ")}. Agrégalos a las respuestas y repite.`);
  return l.join("\n") + "\n";
}

function principal() {
  const op = leerArgs(process.argv.slice(2));
  if (op.help || op.h) {
    process.stdout.write(AYUDA);
    return 0;
  }
  for (const k of ["plantilla", "destino", "datos"]) if (!op[k]) throw usoMal(`Falta --${k}. Mira: node instalar.mjs --help`);
  const plantilla = path.resolve(op.plantilla);
  if (!fs.existsSync(plantilla) || !fs.statSync(plantilla).isDirectory()) throw usoMal(`No encuentro la plantilla: ${plantilla}`);
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(path.resolve(op.datos), "utf8"));
  } catch (e) {
    throw usoMal(`No pude leer las respuestas (${op.datos}): ${e.code === "ENOENT" ? "no existe" : "no es JSON válido"}.`);
  }
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) throw usoMal("Las respuestas deben ser un objeto JSON { \"CAMPO\": \"valor\" }.");
  const destino = path.resolve(op.destino);
  const motivo = motivoParaNegarse(destino, { plantilla });
  if (motivo) throw noPasa(motivo);

  const plan = op.si ? instalar({ plantilla, destino, datos }) : planear({ plantilla, destino, datos });
  if (!op.si && plan.enlaces.length) throw noPasa(`No escribo a través de enlaces simbólicos: ${plan.enlaces.join(", ")}`);
  const ok = plan.faltan.length === 0;
  if (op.json) {
    const archivos = plan.archivos.map(({ rel, accion, lineas }) => (lineas ? { rel, accion, lineas } : { rel, accion }));
    process.stdout.write(JSON.stringify({ ok, escrito: !!op.si, destino, ...resumen(plan), archivos, faltan: plan.faltan, avisos: plan.avisos || [], mcp: plan.mcp, respaldo: plan.respaldo || null }, null, 2) + "\n");
  } else process.stdout.write(textoPlan(plan, destino, !!op.si));
  return ok ? 0 : 1;
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  const json = process.argv.includes("--json");
  try {
    process.exitCode = principal();
  } catch (e) {
    const codigo = e.codigo ?? 1;
    if (json) process.stdout.write(JSON.stringify({ ok: false, error: e.message }, null, 2) + "\n");
    else process.stderr.write(`${e.message}\n`);
    process.exitCode = codigo;
  }
}
