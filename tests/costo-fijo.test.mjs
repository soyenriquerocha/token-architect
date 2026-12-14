// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
// SPDX-License-Identifier: MIT
// Costo fijo del plugin sin depender de la CLI ni de una sesión: suma lo que Claude Code carga en cada sesión por cada
// skill y subagente (name, description y when_to_use del frontmatter) y falla si pasa de un tope declarado. Un plugin
// para ahorrar tokens que pesa mucho en cada sesión sería incoherente (plano §4.5).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Tope propio del total, en caracteres. El 2026-12-14 la suma daba 11,192 caracteres con 15 skills y 4 subagentes; el
// margen deja crecer un poco las descripciones y avisa si alguna se infla. Si agregas una skill, sube el tope a
// conciencia y dilo en el CHANGELOG.
export const TOPE_TOTAL = 14000;
// Claude Code corta description + when_to_use de cada skill a 1,536 caracteres (docs de skills, frontmatter
// reference): lo que pase de ahí no se ve y solo estorba.
export const TOPE_SKILL = 1536;

/** Lee un campo de texto del frontmatter: en línea, entre comillas o en bloque (>- o |). Devuelve "" si no está. */
export function campo(texto, nombre) {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return "";
  const lineas = m[1].split(/\r?\n/);
  let i = lineas.findIndex((l) => l.startsWith(`${nombre}:`));
  if (i < 0) return "";
  let valor = lineas[i].slice(nombre.length + 1).trim();
  if (/^[>|][-+]?$/.test(valor)) {
    const partes = [];
    for (i++; i < lineas.length && /^(\s+\S|\s*$)/.test(lineas[i]); i++) partes.push(lineas[i].trim());
    return partes.join(" ").trim();
  }
  return valor.replace(/^(["'])(.*)\1$/, "$2");
}

function componentes() {
  const salida = [];
  const skills = path.join(RAIZ, "skills");
  for (const d of fs.readdirSync(skills).sort()) {
    const f = path.join(skills, d, "SKILL.md");
    if (fs.existsSync(f)) salida.push({ tipo: "skill", ruta: path.relative(RAIZ, f), texto: fs.readFileSync(f, "utf8") });
  }
  const agentes = path.join(RAIZ, "agents");
  for (const a of fs.existsSync(agentes) ? fs.readdirSync(agentes).filter((n) => n.endsWith(".md")).sort() : []) {
    const f = path.join(agentes, a);
    salida.push({ tipo: "agente", ruta: path.relative(RAIZ, f), texto: fs.readFileSync(f, "utf8") });
  }
  return salida.map((c) => {
    const descripcion = campo(c.texto, "description");
    const cuando = campo(c.texto, "when_to_use");
    return { ...c, nombre: campo(c.texto, "name"), descripcion, cuando, largo: campo(c.texto, "name").length + descripcion.length + cuando.length };
  });
}

test("campo lee descripciones en línea, entre comillas y en bloque", () => {
  assert.equal(campo("---\nname: a\ndescription: hola\n---\n", "description"), "hola");
  assert.equal(campo('---\ndescription: "hola, tú"\n---\n', "description"), "hola, tú");
  assert.equal(campo("---\ndescription: >-\n  uno\n  dos\nlicense: MIT\n---\n", "description"), "uno dos");
  assert.equal(campo("---\nname: a\n---\n", "description"), "");
  assert.equal(campo("sin frontmatter", "description"), "");
});

test("cada skill y subagente tiene descripción y ninguna skill pasa del corte de Claude Code", () => {
  const cs = componentes();
  assert.ok(cs.length > 0, "no encontré skills ni subagentes");
  for (const c of cs) {
    assert.ok(c.descripcion.length > 0, `${c.ruta}: sin description`);
    if (c.tipo === "skill") {
      const visible = c.descripcion.length + c.cuando.length;
      assert.ok(visible <= TOPE_SKILL, `${c.ruta}: description + when_to_use suman ${visible} caracteres (tope ${TOPE_SKILL})`);
    }
  }
});

test(`el costo fijo (name + description + when_to_use de skills y subagentes) no pasa de ${TOPE_TOTAL} caracteres`, () => {
  const cs = componentes();
  const total = cs.reduce((s, c) => s + c.largo, 0);
  const mayores = [...cs].sort((a, b) => b.largo - a.largo).slice(0, 3).map((c) => `${c.ruta} (${c.largo})`).join(", ");
  assert.ok(total <= TOPE_TOTAL, `el costo fijo suma ${total} caracteres (tope ${TOPE_TOTAL}). Las más largas: ${mayores}. Acorta descripciones.`);
});
