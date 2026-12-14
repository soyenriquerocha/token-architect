// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// instalar.mjs: plan sin --si, rellena campos, no pisa .token-architect/memoria/ ni reportes/, respalda lo que pisa,
// pone la regla como bloque delimitado, combina JSON y listas, anota ESTADO.md, se niega en el plugin, en $HOME y con
// llaves, revisa cada campo con formato fijo y escribe .mcp.json solo con ${VAR}.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { rellenar, rellenarJson, anotarEstado, lineasQueFaltan, buscarSecretos, revisarMcp, planear, revisarFormatos, combinarJson, ponerBloque, SOLO_SI, permisosDelPerfil, MARCA_INICIO, MARCA_FIN } from "../skills/empezar/scripts/instalar.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(RAIZ, "skills", "empezar", "scripts", "instalar.mjs");
const PLANTILLA_REAL = path.join(RAIZ, "plantilla-agente");

const temporal = (p = "inst-") => fs.mkdtempSync(path.join(os.tmpdir(), p));
const escribir = (base, rel, texto) => {
  const r = path.join(base, rel);
  fs.mkdirSync(path.dirname(r), { recursive: true });
  fs.writeFileSync(r, texto);
};
const leer = (base, rel) => fs.readFileSync(path.join(base, rel), "utf8");
const existe = (base, rel) => fs.existsSync(path.join(base, rel));

function correr(args, env = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
  return { codigo: r.status, stdout: r.stdout, stderr: r.stderr };
}

/** Plantilla chica de prueba. */
function plantillaChica() {
  const p = temporal("plantilla-");
  escribir(p, "NOTAS.md", "# Agente de «NOMBRE»\nTrato: «TRATO»\nReglas:\n«REGLAS»\nHoy: «FECHA»\nCita «normal» sin tocar.\n@memoria/voz.md\n");
  escribir(p, ".token-architect/memoria/voz.md", "Voz de «NOMBRE»\n");
  escribir(p, ".token-architect/memoria/bitacora.md", "# Bitácora\n");
  escribir(p, ".token-architect/reportes/.gitkeep", "");
  escribir(p, ".claude/agents/«AYUDANTE».md", "---\nname: «AYUDANTE»\n---\n");
  escribir(p, ".gitignore", "# llaves\n.env\n.env.*\n.DS_Store\n");
  escribir(p, "env.example", "# Llaves\n");
  escribir(p, ".token-architect/ESTADO.md", "# Estado\nEstado: listo «FECHA».\n\n## Qué se hizo\n\n## Qué sigue\n");
  return p;
}
const DATOS = { NOMBRE: "Ana", TRATO: "tú", REGLAS: ["Cerrar con pregunta", "Sin promesas"], AYUDANTE: "estratega" };
function datosEn(dir, datos = DATOS) {
  const f = path.join(dir, "respuestas.json");
  fs.writeFileSync(f, JSON.stringify(datos));
  return f;
}

test("--help sale con 0 y explica; argumentos raros o faltantes salen con 2", () => {
  const h = correr(["--help"]);
  assert.equal(h.codigo, 0);
  assert.match(h.stdout, /--plantilla/);
  assert.match(h.stdout, /memoria\//);
  assert.equal(correr(["--inventado"]).codigo, 2);
  assert.equal(correr(["--plantilla", "x"]).codigo, 2);
  const d = temporal();
  assert.equal(correr(["--plantilla", "/no/existe", "--destino", d, "--datos", datosEn(d)]).codigo, 2);
  const roto = path.join(d, "roto.json");
  fs.writeFileSync(roto, "{ no es json");
  assert.equal(correr(["--plantilla", plantillaChica(), "--destino", d, "--datos", roto]).codigo, 2);
});

test("sin --si no escribe nada y muestra el plan", () => {
  const p = plantillaChica();
  const d = temporal();
  const datos = datosEn(temporal());
  const r = correr(["--plantilla", p, "--destino", d, "--datos", datos]);
  assert.equal(r.codigo, 0, r.stderr);
  assert.match(r.stdout, /no escribí nada/);
  assert.match(r.stdout, /NOTAS\.md/);
  assert.match(r.stdout, /\.claude\/agents\/estratega\.md/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test("con --si rellena los campos (texto, lista, FECHA, nombre de archivo) y anota ESTADO.md", () => {
  const p = plantillaChica();
  const d = temporal();
  const r = correr(["--plantilla", p, "--destino", d, "--datos", datosEn(temporal()), "--si", "--json"]);
  assert.equal(r.codigo, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.ok, true);
  assert.equal(j.escrito, true);
  const claude = leer(d, "NOTAS.md");
  assert.match(claude, /# Agente de Ana/);
  assert.match(claude, /Trato: tú/);
  assert.match(claude, /- Cerrar con pregunta\n- Sin promesas/);
  assert.match(claude, /Hoy: \d{4}-\d{2}-\d{2}/);
  assert.match(claude, /Cita «normal» sin tocar/, "las comillas en minúsculas no son campos");
  assert.ok(existe(d, ".claude/agents/estratega.md"));
  assert.match(leer(d, ".claude/agents/estratega.md"), /name: estratega/);
  assert.ok(existe(d, ".token-architect/reportes/.gitkeep"));
  const estado = leer(d, ".token-architect/ESTADO.md");
  assert.match(estado, /## Qué se hizo\n- \d{4}-\d{2}-\d{2} · Instalé el agente/);
  assert.match(estado, /## Qué sigue/);
});

test("nunca pisa .token-architect/memoria/ ni reportes/; lo demás lo pisa con copia en respaldos/; combina .gitignore", () => {
  const p = plantillaChica();
  escribir(p, ".token-architect/reportes/plantilla.md", "de la plantilla\n");
  const d = temporal();
  escribir(d, ".token-architect/memoria/voz.md", "MI VOZ, NO LA TOQUES\n");
  escribir(d, ".token-architect/reportes/plantilla.md", "mi pieza\n");
  escribir(d, "NOTAS.md", "mis notas viejas\n");
  escribir(d, ".gitignore", "node_modules/\n.env\n");
  const datos = datosEn(temporal());
  const plan = correr(["--plantilla", p, "--destino", d, "--datos", datos, "--json"]);
  const j = JSON.parse(plan.stdout);
  const accion = (rel) => j.archivos.find((a) => a.rel === rel).accion;
  assert.equal(accion(".token-architect/memoria/voz.md"), "conservar");
  assert.equal(accion(".token-architect/reportes/plantilla.md"), "conservar");
  assert.equal(accion(".token-architect/memoria/bitacora.md"), "crear", "lo que falta en memoria/ sí se crea");
  assert.equal(accion("NOTAS.md"), "pisar");
  assert.equal(accion(".gitignore"), "combinar");

  const r = correr(["--plantilla", p, "--destino", d, "--datos", datos, "--si"]);
  assert.equal(r.codigo, 0, r.stderr);
  assert.equal(leer(d, ".token-architect/memoria/voz.md"), "MI VOZ, NO LA TOQUES\n");
  assert.equal(leer(d, ".token-architect/reportes/plantilla.md"), "mi pieza\n");
  assert.match(leer(d, "NOTAS.md"), /Agente de Ana/);
  const respaldos = fs.readdirSync(path.join(d, ".token-architect", "respaldos"));
  assert.equal(respaldos.length, 1);
  assert.equal(leer(d, `.token-architect/respaldos/${respaldos[0]}/NOTAS.md`), "mis notas viejas\n");
  const gi = leer(d, ".gitignore");
  assert.match(gi, /^node_modules\/\n\.env\n/);
  assert.equal(gi.match(/^\.env$/gm).length, 1, "no duplica .env");
  assert.match(gi, /^\.env\.\*$/m);
  assert.match(gi, /^\.DS_Store$/m);

  // Segunda corrida: todo igual, nada que pisar, ESTADO.md recibe otra línea (no se pisa).
  const otra = JSON.parse(correr(["--plantilla", p, "--destino", d, "--datos", datos, "--si", "--json"]).stdout);
  assert.equal(otra.pisar, 0);
  assert.equal(otra.crear, 0);
  assert.equal(leer(d, ".token-architect/ESTADO.md").match(/Instalé el agente/g).length, 2);
});

test("ESTADO.md existente: conserva lo que tiene y agrega la línea al final de «Qué se hizo»", () => {
  const p = plantillaChica();
  const d = temporal();
  escribir(d, ".token-architect/ESTADO.md", "# Estado\nEstado: a medias\n\n## Qué se hizo\n- 2026-01-01 · algo mío\n\n## Decisiones\n- usar tú\n");
  assert.equal(correr(["--plantilla", p, "--destino", d, "--datos", datosEn(temporal()), "--si"]).codigo, 0);
  const e = leer(d, ".token-architect/ESTADO.md");
  assert.match(e, /Estado: a medias/);
  assert.match(e, /- 2026-01-01 · algo mío\n- \d{4}-\d{2}-\d{2} · Instalé el agente/);
  assert.match(e, /## Decisiones\n- usar tú/);
});

test("faltan campos: el plan sale con 1 y los nombra; con --si no escribe nada", () => {
  const p = plantillaChica();
  const d = temporal();
  const datos = datosEn(temporal(), { NOMBRE: "Ana" });
  const plan = correr(["--plantilla", p, "--destino", d, "--datos", datos]);
  assert.equal(plan.codigo, 1);
  assert.match(plan.stdout, /Faltan campos: «AYUDANTE», «REGLAS», «TRATO»/);
  const si = correr(["--plantilla", p, "--destino", d, "--datos", datos, "--si"]);
  assert.equal(si.codigo, 1);
  assert.match(si.stderr, /No escribí nada/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test("se niega en la carpeta del plugin, dentro de ella, en $HOME y en ~/.claude", () => {
  const p = plantillaChica();
  const datos = datosEn(temporal());
  for (const destino of [RAIZ, path.join(RAIZ, "algo")]) {
    const r = correr(["--plantilla", p, "--destino", destino, "--datos", datos, "--si"]);
    assert.equal(r.codigo, 1, destino);
    assert.match(r.stderr, /plugin/);
  }
  assert.ok(!fs.existsSync(path.join(RAIZ, "algo")));
  const casa = temporal("casa-");
  const enCasa = correr(["--plantilla", p, "--destino", casa, "--datos", datos, "--si"], { HOME: casa });
  assert.equal(enCasa.codigo, 1);
  assert.match(enCasa.stderr, /carpeta personal/);
  assert.deepEqual(fs.readdirSync(casa), []);
  const enClaude = correr(["--plantilla", p, "--destino", path.join(casa, ".claude", "x"), "--datos", datos, "--si"], { HOME: casa });
  assert.equal(enClaude.codigo, 1);
  assert.match(enClaude.stderr, /~\/\.claude/);
  // Una subcarpeta de $HOME sí se puede.
  assert.equal(correr(["--plantilla", p, "--destino", path.join(casa, "proyecto"), "--datos", datos, "--si"], { HOME: casa }).codigo, 0);
});

test("se niega en carpetas del sistema y en las que contienen $HOME (también llamando a instalar() directo)", async () => {
  const p = plantillaChica();
  const datos = datosEn(temporal());
  const casa = temporal("casa-");
  const padre = path.dirname(casa);
  const r = correr(["--plantilla", p, "--destino", padre, "--datos", datos, "--si"], { HOME: casa });
  assert.equal(r.codigo, 1);
  assert.match(r.stderr, /contiene tu carpeta personal/);
  assert.ok(!fs.existsSync(path.join(padre, "NOTAS.md")));
  const sis = correr(["--plantilla", p, "--destino", "/usr/local/agente-prueba", "--datos", datos, "--si"]);
  assert.equal(sis.codigo, 1);
  assert.match(sis.stderr, /sistema/);
  const { instalar } = await import("../skills/empezar/scripts/instalar.mjs");
  assert.throws(() => instalar({ plantilla: p, destino: RAIZ, datos: JSON.parse(fs.readFileSync(datos, "utf8")) }), /plugin/);
});

test("se niega si las respuestas traen algo que parece una llave", () => {
  const d = temporal();
  const datos = datosEn(temporal(), { ...DATOS, NOMBRE: "Ana sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUVWXYZ012345" });
  const r = correr(["--plantilla", plantillaChica(), "--destino", d, "--datos", datos]);
  assert.equal(r.codigo, 1);
  assert.match(r.stderr, /parece una llave \(NOMBRE\)/);
  assert.deepEqual(buscarSecretos({ a: ["ghp_" + "a".repeat(36)] }), ["a[0]"]);
  assert.deepEqual(buscarSecretos({ a: "sk-1 corto", b: "${MI_LLAVE}" }), []);
});

test("mcpServers: escribe .mcp.json con ${VAR} y agrega las variables a env.example; rechaza llaves escritas y type ausente", () => {
  const p = plantillaChica();
  const d = temporal();
  const mcp = {
    metricas: { type: "http", url: "https://mcp.ejemplo.com/mcp", headers: { Authorization: "Bearer ${EJEMPLO_API_KEY}" } },
    local: { type: "stdio", command: "npx", args: ["-y", "paquete"], env: { OTRO_TOKEN: "${OTRO_TOKEN}" } },
  };
  const r = correr(["--plantilla", p, "--destino", d, "--datos", datosEn(temporal(), { ...DATOS, mcpServers: mcp }), "--si"]);
  assert.equal(r.codigo, 0, r.stderr);
  const escrito = JSON.parse(leer(d, ".mcp.json"));
  assert.equal(escrito.mcpServers.metricas.type, "http");
  assert.equal(escrito.mcpServers.local.env.OTRO_TOKEN, "${OTRO_TOKEN}");
  const env = leer(d, "env.example");
  assert.match(env, /^EJEMPLO_API_KEY=$/m);
  assert.match(env, /^OTRO_TOKEN=$/m);

  const literal = { x: { type: "http", url: "https://a.com/mcp", headers: { Authorization: "Bearer abc123" } } };
  const r2 = correr(["--plantilla", p, "--destino", temporal(), "--datos", datosEn(temporal(), { ...DATOS, mcpServers: literal })]);
  assert.equal(r2.codigo, 1);
  assert.match(r2.stderr, /x\.headers\.Authorization: escribe la llave como \$\{VARIABLE\}/);
  assert.deepEqual(revisarMcp({ y: { command: "npx" } }).problemas, ['y: falta "type" explícito (stdio, http o sse)']);
  assert.match(revisarMcp({ z: { type: "http", url: "http://inseguro" } }).problemas[0], /https/);
});

test(".mcp.json existente: junta servidores sin perder los que ya estaban", () => {
  const p = plantillaChica();
  const d = temporal();
  escribir(d, ".mcp.json", JSON.stringify({ mcpServers: { viejo: { type: "stdio", command: "x" } } }));
  const mcp = { nuevo: { type: "http", url: "https://a.com/mcp" } };
  assert.equal(correr(["--plantilla", p, "--destino", d, "--datos", datosEn(temporal(), { ...DATOS, mcpServers: mcp }), "--si"]).codigo, 0);
  const j = JSON.parse(leer(d, ".mcp.json"));
  assert.deepEqual(Object.keys(j.mcpServers).sort(), ["nuevo", "viejo"]);
});

test("no escribe a través de enlaces simbólicos ni acepta valores peligrosos en nombres de archivo", () => {
  const p = plantillaChica();
  const d = temporal();
  const afuera = temporal("afuera-");
  fs.symlinkSync(afuera, path.join(d, ".token-architect"));
  const r = correr(["--plantilla", p, "--destino", d, "--datos", datosEn(temporal()), "--si"]);
  assert.equal(r.codigo, 1);
  assert.match(r.stderr, /enlaces simbólicos/);
  assert.deepEqual(fs.readdirSync(afuera), []);

  const malo = correr(["--plantilla", p, "--destino", temporal(), "--datos", datosEn(temporal(), { ...DATOS, AYUDANTE: "../../fuera" })]);
  assert.equal(malo.codigo, 1);
  assert.match(malo.stderr, /nombre de archivo/);
});

test("funciones: rellenar, anotarEstado y lineasQueFaltan", () => {
  assert.deepEqual(rellenar("«A» y «B» y «sí»", { A: 1 }), { texto: "1 y «B» y «sí»", faltan: ["B"] });
  assert.equal(rellenar("«L»", { L: ["x", "y"] }).texto, "- x\n- y");
  assert.equal(rellenar("«V»", { V: "" }).texto, "", "el texto vacío es un valor");
  assert.equal(anotarEstado("# E\n", "- hoy"), "# E\n\n## Qué se hizo\n- hoy\n");
  assert.equal(anotarEstado("## Qué se hizo\n\n## Qué sigue\n", "- hoy"), "## Qué se hizo\n- hoy\n\n## Qué sigue\n");
  assert.deepEqual(lineasQueFaltan("A=\n", "# para b\nB=\nA=1\n", "env.example"), ["# para b", "B="]);
});

/** El ejemplo de references/plantilla-agente.md, con zonas que existen en el proyecto de prueba. */
function ejemploEntrevista() {
  const texto = fs.readFileSync(path.join(RAIZ, "skills", "empezar", "references", "plantilla-agente.md"), "utf8");
  const m = /```json\n([\s\S]*?)\n```/.exec(texto);
  return JSON.parse(m[1]);
}
function proyectoCon(zonas) {
  const d = temporal("proyecto-");
  for (const z of zonas) fs.mkdirSync(path.join(d, z), { recursive: true });
  return d;
}

test("la plantilla real del núcleo instala completa: CLAUDE.md < 200 líneas, imports que existen, settings sin bypass", () => {
  const plantilla = PLANTILLA_REAL;
  const campos = new Set();
  const recorrer = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = path.join(dir, e.name);
      for (const m of e.name.matchAll(/«([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9_]*)»/g)) campos.add(m[1]);
      if (e.isDirectory()) recorrer(r);
      else for (const m of fs.readFileSync(r, "utf8").matchAll(/«([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9_]*)»/g)) campos.add(m[1]);
    }
  };
  recorrer(plantilla);
  // Cada campo de la plantilla está documentado en la tabla de la entrevista. Los del repo (los que se rellenan al
  // especializar) ya no deben aparecer.
  const tabla = fs.readFileSync(path.join(RAIZ, "skills", "empezar", "references", "entrevista.md"), "utf8");
  for (const c of campos) assert.match(tabla, new RegExp("\\| `" + c + "` \\|"), `campo ${c} falta en la tabla de entrevista.md`);
  for (const c of ["DOMINIO", "SLUG", "ESPECIALISTA", "NOMBRE_BONITO"]) assert.ok(!campos.has(c), `«${c}» sin especializar`);

  // El ejemplo de la referencia trae todos los campos de la plantilla (menos FECHA, que pone el instalador).
  const datos = ejemploEntrevista();
  for (const c of campos) if (!["FECHA", "REGLAS_BLOQUE"].includes(c)) assert.ok(c in datos, `el ejemplo de plantilla-agente.md no trae ${c}`);
  const d = proyectoCon([...datos.ZONAS_CALIENTES, "db/migraciones"]);
  const r = correr(["--plantilla", plantilla, "--destino", d, "--datos", datosEn(temporal(), datos), "--si", "--json"]);
  assert.equal(r.codigo, 0, r.stdout + r.stderr);

  const manual = leer(d, ".token-architect/CLAUDE.md");
  assert.ok(manual.split("\n").length < 200, "CLAUDE.md < 200 líneas");
  for (const rel of [".token-architect/CLAUDE.md", "CLAUDE.local.md", ".claude/agents/explorador.md", ".claude/agents/podador.md", ".claude/rules/trabajo.md", ".token-architect/ESTADO.md", ".token-architect/mediciones/tarea.md"]) {
    assert.doesNotMatch(leer(d, rel), /«[A-Z_]{2,}»/, rel);
  }
  for (const m of manual.matchAll(/^@(\S+)$/gm)) assert.ok(existe(d, `.token-architect/${m[1]}`), `el import @${m[1]} existe`);
  assert.doesNotMatch(manual, /^@memoria\/bitacora\.md$/m, "la bitácora no se importa");
  // Una fila por skill de dominio en «Qué usar y cuándo».
  const skills = fs.readdirSync(path.join(RAIZ, "skills")).filter((n) => !["empezar", "exportar", "evolucionar"].includes(n));
  for (const sk of skills) assert.match(manual, new RegExp("skill `" + sk + "`"), `falta la fila de ${sk}`);
  for (const f of ["voz", "metas", "bitacora", "aprendizajes"]) assert.ok(existe(d, `.token-architect/memoria/${f}.md`), f);

  // La regla del mapa: solo en el lugar elegido, delimitada y de 600 caracteres o menos.
  const regla = leer(d, "CLAUDE.local.md");
  assert.ok(regla.startsWith(MARCA_INICIO) && regla.trim().endsWith(MARCA_FIN));
  const adentro = regla.slice(MARCA_INICIO.length, regla.indexOf(MARCA_FIN)).trim();
  // Las reglas de la persona van dentro del mismo bloque (se cargan siempre), debajo de la regla del mapa, con su
  // propio tope; la regla del mapa sola sigue en 600 caracteres o menos.
  const [delMapa, deLaPersona] = adentro.split("Reglas que dictaste en la entrevista");
  assert.ok(delMapa.trim().length <= 600, `la regla mide ${delMapa.trim().length}`);
  for (const r of datos.REGLAS) assert.ok(deLaPersona.includes(`- ${r}`), r);
  assert.ok(!existe(d, ".claude/rules/token-architect-reglas.md"), "las reglas ya no van en un archivo aparte");
  assert.match(adentro, /Perfil de permisos: normal/);
  assert.ok(!existe(d, "CLAUDE.md"), "no toca CLAUDE.md si la regla va en CLAUDE.local.md");
  assert.ok(!existe(d, ".claude/rules/token-architect.md"));

  // settings.local.json: guardia registrada, sin bypass ni allow amplios, .env negado; nada en settings.json.
  assert.ok(!existe(d, ".claude/settings.json"), "no escribe el settings compartido");
  const settings = JSON.parse(leer(d, ".claude/settings.local.json"));
  const s = JSON.stringify(settings);
  assert.doesNotMatch(s, /bypassPermissions|dontAsk|disableAllHooks/);
  assert.equal(settings.permissions.disableBypassPermissionsMode, "disable");
  assert.ok(!(settings.permissions.allow || []).some((x) => /^(Bash|Write|Edit|Read)(\(\*\))?$/.test(x)), "sin allow amplios");
  assert.ok(settings.permissions.deny.includes("Read(./.env)"));
  assert.match(s, /\.claude\/hooks\/guardia\.mjs/);
  // El perfil «normal» se refleja en los permisos nativos: borrar o mover un archivo suelto pregunta.
  for (const a of ["Bash(rm:*)", "Bash(mv:*)"]) assert.ok(settings.permissions.ask.includes(a), a);
  assert.ok(settings.permissions.ask.includes("Bash(git push*)"), "conserva el ask de la plantilla");
  // «No tocar nada de db/migraciones/ sin preguntarme» nombra una carpeta que existe: editar ahí pregunta.
  assert.ok(settings.permissions.ask.includes("Edit(./db/migraciones/**)"), JSON.stringify(settings.permissions.ask));

  // JSON de la carpeta con tipos correctos.
  const config = JSON.parse(leer(d, ".token-architect/config.json"));
  assert.deepEqual(config.zonas_calientes, datos.ZONAS_CALIENTES);
  assert.deepEqual(config.no_abrir, datos.NO_ABRIR);
  assert.deepEqual(config.reglas, datos.REGLAS, "regla-del-mapa las lee de aquí para no perderlas al rehacer el bloque");
  assert.equal(config.escala, "mediano");
  const permisos = JSON.parse(leer(d, ".token-architect/permisos.json"));
  assert.equal(permisos.perfil, "normal");
  assert.equal(permisos.monitor, "no");

  assert.match(leer(d, ".claude/rules/trabajo.md"), /^---\npaths:\n\s+- "\.token-architect\/\*\*"/);
  const agentes = fs.readdirSync(path.join(d, ".claude", "agents")).filter((n) => n.endsWith(".md"));
  assert.deepEqual(agentes.sort(), ["explorador.md", "podador.md"]);
  for (const a of agentes) assert.match(leer(d, `.claude/agents/${a}`), /memory: project/, a);
  const explorador = leer(d, ".claude/agents/explorador.md");
  assert.match(explorador, /\.token-architect\/MAP\.md/);
  assert.match(explorador, /- src\/pedidos/);
  assert.match(explorador, /- logs\/servidor\.log/);
  assert.doesNotMatch(explorador.split("---")[1], /Write|Edit/, "el explorador no escribe");
  const gi = leer(d, ".gitignore");
  for (const l of [".env", ".claude/settings.local.json", "CLAUDE.local.md", ".claude/hooks/guardia.mjs", ".claude/hooks/guardia-reglas.json"]) assert.match(gi, new RegExp("^" + l.replace(/\./g, "\\.") + "$", "m"), l);
  assert.equal(leer(d, ".token-architect/.gitignore").trim().split("\n").pop(), "*", "VERSIONAR_INDICE = no deja la carpeta fuera de git");
  assert.match(leer(d, ".token-architect/mediciones/tarea.md"), /costo de envío/);
  assert.ok(existe(d, ".token-architect/reportes/.gitkeep"));
  assert.match(leer(d, ".token-architect/ESTADO.md"), /## Qué se hizo\n- \d{4}-\d{2}-\d{2} · Instalé/);
  assert.ok(!existe(d, "ESTADO.md") && !existe(d, "memoria"), "la raíz no recibe la carpeta del agente");
});

test("UBICACION_REGLA elige un solo archivo de la regla y VERSIONAR_INDICE = sí no instala el .gitignore interno", () => {
  const datos = ejemploEntrevista();
  const rels = (extra) => {
    const d = proyectoCon(datos.ZONAS_CALIENTES);
    return planear({ plantilla: PLANTILLA_REAL, destino: d, datos: { ...datos, ...extra } }).archivos.map((a) => a.rel);
  };
  const enReglas = rels({ UBICACION_REGLA: ".claude/rules" });
  assert.ok(enReglas.includes(".claude/rules/token-architect.md"));
  assert.ok(!enReglas.includes("CLAUDE.local.md") && !enReglas.includes("CLAUDE.md"));
  const enClaude = rels({ UBICACION_REGLA: "CLAUDE.md" });
  assert.ok(enClaude.includes("CLAUDE.md") && !enClaude.includes("CLAUDE.local.md"));
  assert.ok(!rels({ VERSIONAR_INDICE: "sí" }).includes(".token-architect/.gitignore"));
  assert.equal(Object.keys(SOLO_SI).length, 4);
  assert.ok(!rels({}).includes(".claude/rules/token-architect-reglas.md"), "las reglas van dentro del bloque");
});

test("REGLAS: dentro del bloque si hay; sin reglas, el bloque no deja un renglón vacío ni el campo sin rellenar", () => {
  const datos = ejemploEntrevista();
  const bloque = (extra) => {
    const d = proyectoCon(datos.ZONAS_CALIENTES);
    const a = planear({ plantilla: PLANTILLA_REAL, destino: d, datos: { ...datos, ...extra } }).archivos.find((x) => x.rel === "CLAUDE.local.md");
    return a.contenido.toString("utf8");
  };
  const con = bloque({});
  assert.match(con, /Reglas que dictaste en la entrevista[^\n]*\n- No tocar nada de db\/migraciones\/ sin preguntarme\.\n<!-- token-architect:fin -->/);
  const sin = bloque({ REGLAS: [] });
  assert.doesNotMatch(sin, /«REGLAS_BLOQUE»|Reglas que dictaste|\n\n<!-- token-architect:fin -->/);
  assert.match(sin, /Manual: `\.token-architect\/CLAUDE\.md`\.\n<!-- token-architect:fin -->/);
  // Más de 8 reglas o una de más de 200 caracteres no pasan.
  assert.ok(revisarFormatos({ REGLAS: Array(9).fill("una regla") }).some((p) => /REGLAS/.test(p)));
  assert.ok(revisarFormatos({ REGLAS: ["x".repeat(201)] }).some((p) => /REGLAS/.test(p)));
  assert.deepEqual(revisarFormatos({ REGLAS: [] }), []);
});

test("la regla en un CLAUDE.md que ya existe: solo cambia el bloque, lo demás queda y hay copia", () => {
  const datos = { ...ejemploEntrevista(), UBICACION_REGLA: "CLAUDE.md" };
  const d = proyectoCon(datos.ZONAS_CALIENTES);
  escribir(d, "CLAUDE.md", "# Mi equipo\nUsamos pnpm.\n");
  const f = datosEn(temporal(), datos);
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", f, "--si"]).codigo, 0);
  const uno = leer(d, "CLAUDE.md");
  assert.ok(uno.startsWith("# Mi equipo\nUsamos pnpm.\n\n" + MARCA_INICIO), uno);
  const respaldos = fs.readdirSync(path.join(d, ".token-architect", "respaldos"));
  assert.equal(leer(d, `.token-architect/respaldos/${respaldos[0]}/CLAUDE.md`), "# Mi equipo\nUsamos pnpm.\n");
  // Segunda corrida con otro perfil: el bloque se reemplaza, no se duplica.
  fs.writeFileSync(f, JSON.stringify({ ...datos, PERFIL_PERMISOS: "estricto" }));
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", f, "--si"]).codigo, 0);
  const dos = leer(d, "CLAUDE.md");
  assert.equal(dos.split(MARCA_INICIO).length, 2, "un solo bloque");
  assert.match(dos, /Perfil de permisos: estricto/);
  assert.match(dos, /^# Mi equipo\nUsamos pnpm\./);
});

test("settings.local.json que ya existe: se combina, conserva lo tuyo y avisa lo riesgoso", () => {
  const datos = ejemploEntrevista();
  const d = proyectoCon(datos.ZONAS_CALIENTES);
  escribir(d, ".claude/settings.local.json", JSON.stringify({ permissions: { allow: ["Bash(npm test)", "Bash(*)"], deny: ["Read(./secretos/**)"] }, model: "sonnet" }));
  const r = correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", datosEn(temporal(), datos), "--json"]);
  assert.equal(r.codigo, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.archivos.find((a) => a.rel === ".claude/settings.local.json").accion, "combinar-json");
  assert.ok(j.avisos.some((x) => /Bash\(\*\)/.test(x)), "avisa el allow amplio");
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", datosEn(temporal(), datos), "--si"]).codigo, 0);
  const s = JSON.parse(leer(d, ".claude/settings.local.json"));
  assert.equal(s.model, "sonnet");
  assert.ok(s.permissions.allow.includes("Bash(npm test)"));
  assert.ok(s.permissions.deny.includes("Read(./secretos/**)") && s.permissions.deny.includes("Read(./.env)"));
  assert.ok(s.hooks.PreToolUse.length >= 1);
  // Otra corrida no duplica el hook de la guardia.
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", datosEn(temporal(), datos), "--si"]).codigo, 0);
  assert.equal(JSON.parse(leer(d, ".claude/settings.local.json")).hooks.PreToolUse.length, s.hooks.PreToolUse.length);
});

test("zonas calientes que no existen: se niega sin escribir nada", () => {
  const datos = ejemploEntrevista();
  const d = temporal();
  const r = correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", datosEn(temporal(), datos), "--si"]);
  assert.equal(r.codigo, 1);
  assert.match(r.stderr, /zonas calientes no existen en el proyecto: src\/pedidos/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test("FORMATOS: cada campo nuevo acepta lo que debe y niega lo demás", () => {
  const base = ejemploEntrevista();
  const ok = (extra) => revisarFormatos({ ...base, ...extra }).length === 0;
  assert.ok(ok({}), "el ejemplo de la entrevista pasa");
  for (const v of ["estricto", "normal", "suelto"]) assert.ok(ok({ PERFIL_PERMISOS: v }), v);
  for (const v of ["Normal", "relajado", ""]) assert.ok(!ok({ PERFIL_PERMISOS: v }), v);
  for (const v of ["CLAUDE.local.md", ".claude/rules", "CLAUDE.md"]) assert.ok(ok({ UBICACION_REGLA: v }), v);
  for (const v of ["AGENTS.md", ".claude/settings.json", "claude.md"]) assert.ok(!ok({ UBICACION_REGLA: v }), v);
  assert.ok(ok({ ZONAS_CALIENTES: ["src"] }));
  assert.ok(ok({ ZONAS_CALIENTES: ["a", "b", "c", "d", "e"] }));
  for (const v of [[], ["a", "b", "c", "d", "e", "f"], ["../fuera"], ["/etc"], ["~/x"], ["C:/x"], ["src/*"], ["."], ["src\n---"], "src"]) {
    assert.ok(!ok({ ZONAS_CALIENTES: v }), JSON.stringify(v));
  }
  assert.ok(ok({ TAREA_DE_PRUEBA: "x".repeat(10) }) && ok({ TAREA_DE_PRUEBA: "x".repeat(240) }));
  for (const v of ["corta", "x".repeat(241), "dos\nrenglones de tarea", ["lista"]]) assert.ok(!ok({ TAREA_DE_PRUEBA: v }), String(v));
  for (const v of ["auto", "node", "python"]) assert.ok(ok({ LENGUAJE_BUSCADORES: v }), v);
  for (const v of ["go", "Python", "bash"]) assert.ok(!ok({ LENGUAJE_BUSCADORES: v }), v);
  assert.ok(ok({ MONITOR: "sí", PERFIL_PERMISOS: "normal" }) && ok({ MONITOR: "no", PERFIL_PERMISOS: "estricto" }));
  assert.ok(!ok({ MONITOR: "sí", PERFIL_PERMISOS: "estricto" }), "con estricto el monitor no se enciende");
  assert.ok(!ok({ MONITOR: "si" }) && !ok({ MONITOR: "true" }));
  assert.ok(ok({ VERSIONAR_INDICE: "sí" }) && ok({ VERSIONAR_INDICE: "no" }) && !ok({ VERSIONAR_INDICE: "yes" }));
  assert.ok(ok({ INTERPRETE: "/usr/bin/python3" }) && ok({ INTERPRETE: "ninguno" }));
  assert.ok(!ok({ INTERPRETE: "" }) && !ok({ INTERPRETE: "x".repeat(261) }) && !ok({ INTERPRETE: "node\nrm -rf" }));
  for (const v of ["chico", "mediano", "grande", "documentos"]) assert.ok(ok({ ESCALA: v }), v);
  assert.ok(!ok({ ESCALA: "enorme" }));
  for (const v of ["codigo", "documentos", "mixto"]) assert.ok(ok({ TIPO_PROYECTO: v }), v);
  assert.ok(!ok({ TIPO_PROYECTO: "código" }));
  assert.ok(ok({ NO_ABRIR: [] }) && ok({ NO_ABRIR: ["dist/", "docs/manual.pdf (por rango)"] }));
  assert.ok(!ok({ NO_ABRIR: ["../x"] }) && !ok({ NO_ABRIR: ["/var/log"] }) && !ok({ NO_ABRIR: Array(41).fill("a") }) && !ok({ NO_ABRIR: "dist/" }));
});

test("rellenarJson, combinarJson y ponerBloque", () => {
  const r = rellenarJson('{"a": "«L»", "b": "hola «N»", "c": "«F»"}', { L: ["x", "y"], N: 'Ana "la" \\ dev' });
  assert.deepEqual(r.faltan, ["F"]);
  const j = JSON.parse(r.texto.replace('"«F»"', '"f"'));
  assert.deepEqual(j.a, ["x", "y"]);
  assert.equal(j.b, 'hola Ana "la" \\ dev');
  assert.deepEqual(combinarJson({ a: [1, 2], b: { c: 1, d: 2 }, e: "mío" }, { a: [2, 3], b: { c: 9 }, f: true }), { a: [1, 2, 3], b: { c: 9, d: 2 }, e: "mío", f: true });
  const bloque = `${MARCA_INICIO}\nnuevo\n${MARCA_FIN}\n`;
  assert.equal(ponerBloque("", bloque), `${MARCA_INICIO}\nnuevo\n${MARCA_FIN}\n`);
  assert.equal(ponerBloque("mío\n", bloque), `mío\n\n${MARCA_INICIO}\nnuevo\n${MARCA_FIN}\n`);
  assert.equal(ponerBloque(`a\n${MARCA_INICIO}\nviejo\n${MARCA_FIN}\nb\n`, bloque), `a\n${MARCA_INICIO}\nnuevo\n${MARCA_FIN}\nb\n`);
  assert.throws(() => ponerBloque(`a\n${MARCA_INICIO}\nsin fin\n`, bloque), /una sola de las marcas/);
});

test("planear() es puro: no crea la carpeta destino", () => {
  const d = path.join(temporal(), "nueva");
  const plan = planear({ plantilla: plantillaChica(), destino: d, datos: DATOS, hoy: "2026-12-12" });
  assert.equal(plan.faltan.length, 0);
  assert.ok(!fs.existsSync(d));
});

test("revisarFormatos niega saltos de línea y «---» en las respuestas", () => {
  assert.deepEqual(revisarFormatos({ NOMBRE: "Ana", LISTA: ["uno", "dos"] }), []);
  assert.equal(revisarFormatos({ NOMBRE: "Ana\npermissionMode: bypassPermissions" }).length, 1);
  assert.equal(revisarFormatos({ NOMBRE: "a --- b" }).length, 1);
  assert.equal(revisarFormatos({ LISTA: ["ok", "mal\nrenglón"] }).length, 1);
});

test("permisosDelPerfil: estricto y normal suman rm y mv a ask sin repetir; suelto no toca nada", () => {
  const base = JSON.stringify({ permissions: { ask: ["Bash(git push*)", "Bash(rm:*)"] } });
  for (const perfil of ["estricto", "normal"]) {
    const ask = JSON.parse(permisosDelPerfil(base, perfil)).permissions.ask;
    assert.deepEqual(ask, ["Bash(git push*)", "Bash(rm:*)", "Bash(mv:*)"], perfil);
  }
  assert.equal(permisosDelPerfil(base, "suelto"), base);
  // Sin perfil válido se toma el más cuidadoso.
  assert.ok(JSON.parse(permisosDelPerfil("{}", "")).permissions.ask.includes("Bash(mv:*)"));
});

test("revisión final: si cambias UBICACION_REGLA, el bloque sale del archivo anterior (con copia) y la regla queda en uno solo", () => {
  const datos = { ...ejemploEntrevista(), UBICACION_REGLA: "CLAUDE.md" };
  const d = proyectoCon(datos.ZONAS_CALIENTES);
  escribir(d, "CLAUDE.md", "# Mi equipo\nUsamos pnpm.\n");
  const f = datosEn(temporal(), datos);
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", f, "--si"]).codigo, 0);
  assert.ok(leer(d, "CLAUDE.md").includes(MARCA_INICIO));
  fs.writeFileSync(f, JSON.stringify({ ...datos, UBICACION_REGLA: ".claude/rules" }));
  const plan = correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", f]);
  assert.match(plan.stdout, /quitar el bloque[^\n]*CLAUDE\.md/);
  assert.equal(correr(["--plantilla", PLANTILLA_REAL, "--destino", d, "--datos", f, "--si"]).codigo, 0);
  assert.equal(leer(d, "CLAUDE.md"), "# Mi equipo\nUsamos pnpm.\n");
  assert.ok(leer(d, ".claude/rules/token-architect.md").includes(MARCA_INICIO));
  const conBloque = ["CLAUDE.md", "CLAUDE.local.md", ".claude/rules/token-architect.md"].filter((r) => fs.existsSync(path.join(d, r)) && leer(d, r).includes(MARCA_INICIO));
  assert.deepEqual(conBloque, [".claude/rules/token-architect.md"]);
});
