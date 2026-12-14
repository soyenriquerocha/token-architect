---
name: revisar-lsp
description: >-
  ES: Revisa, lenguaje por lenguaje, si tu proyecto puede usar la herramienta LSP de Claude Code (ir directo a la
  definición y las referencias) en vez de leer archivos enteros: si hay plugin oficial y si su binario está en el
  PATH. Si falta, da el comando exacto y espera tu «sí». Úsala cuando digan «¿cómo hago que Claude vaya directo a la
  definición?», «Claude lee diez archivos para encontrar una función», «activa el LSP», aunque no digan «LSP». No es
  para generar buscadores (skill crear-buscadores). EN: Checks which languages can use Claude Code's LSP tool. Use
  when «go to definition».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
allowed-tools: Read Glob Grep Bash(node "${CLAUDE_SKILL_DIR}/scripts/revisar-lsp.mjs" *)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# revisar-lsp

Claude Code ya trae una herramienta LSP (el servidor de lenguaje que usan los editores para «ir a la definición»).
Una sola llamada reemplaza un grep y la lectura de varios archivos candidatos, pero se queda apagada hasta que hay un
plugin de inteligencia de código para el lenguaje y su binario instalado. Esto es lo que **no** conviene reinventar:
revisas qué falta y dejas el buscador propio solo para lo que el LSP no ve.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/permisos.json` y `.token-architect/memoria/aprendizajes.md`. Sin
   ellos funcionas igual (es solo lectura) y ofreces `empezar` en una línea.
2. **Instalar algo global es un efecto.** El script no instala nada. Si falta un binario, muestras el comando exacto
   y esperas un «sí» explícito; la guardia también lo pregunta. Lo mismo para instalar un plugin. Solo TypeScript
   trae su comando en la documentación oficial; para los demás lo sacas del README del plugin y lo citas.
3. **Si el binario está, no repitas el aviso.** Claude Code ya recomienda el plugin la primera vez que Claude edita un
   archivo de ese lenguaje (y deja de hacerlo tras varios rechazos). Tu aporte es el caso contrario: cuando falta el
   binario, ese aviso nunca aparece.
4. **No tocas `~/.claude.json`.** Si la persona rechazó la recomendación y la quiere de vuelta, le explicas cómo
   instalar el plugin desde `/plugin`, nada más.
5. **No inventas nombres.** Donde la tabla no tiene el nombre exacto del plugin o del binario, dices «plugin oficial
   de <lenguaje>» y mandas a la pestaña Errors de `/plugin`, que dice qué binario falta.
6. **Sin plugin oficial, buscador propio.** A lo mucho dejas un `.lsp.json` de ejemplo en
   `.token-architect/sugerencias/`, como idea; no se registra ni se instala.
7. **Cierre:** tabla por lenguaje + recibo + «¿lo apruebas?». Con «sí», una línea en
   `.token-architect/memoria/bitacora.md`.

## Pasos

1. **Revisa.** `node "${CLAUDE_SKILL_DIR}/scripts/revisar-lsp.mjs" --raiz . --escribir --json`. Sale 1 si falta algún
   binario (no es un error). **Listo cuando** existe `.token-architect/lsp.json`.
2. **Explica por lenguaje.** Una línea por fila: `listo` (el binario está; Claude Code ofrecerá el plugin), `falta el
   binario` (con el comando), `revisar en /plugin` o `sin plugin oficial: buscador propio`. Tabla completa en
   [references/lenguajes.md](references/lenguajes.md). **Listo cuando** la persona sabe qué lenguaje queda cubierto.
3. **Propón lo que falta.** Para cada binario que falta: el comando, qué cambia en su máquina (se instala global y se
   baja de internet) y que después hay que instalar el plugin desde `/plugin` y reiniciar la sesión. Espera «sí»
   antes de correr nada. **Listo cuando** la persona aprobó o descartó cada instalación.
4. **Avisa a los buscadores.** Los lenguajes `listo` quedan fuera del índice de símbolos. Si ya existían buscadores,
   ofrece correr de nuevo `crear-buscadores` para quitar lo que sobra. Recuerda que la herramienta LSP no arranca en
   sesiones en la nube: ahí el buscador propio sigue sirviendo. **Listo cuando** `lsp.json` está escrito y la
   persona sabe el siguiente paso.

**Salidas:** `.token-architect/lsp.json` (lo leen el mapa y los buscadores) y, si aplica,
`.token-architect/sugerencias/lsp.json.ejemplo`.

## Cuándo leer más

- [references/lenguajes.md](references/lenguajes.md): lenguajes con plugin oficial, binario y comando, y ejemplos de
  `.lsp.json` para lenguajes sin plugin oficial.

## Qué NO hace

- No instala binarios ni plugins: propone y espera tu «sí».
- No declara servidores LSP propios en el plugin (duplicaría los oficiales).
- No genera buscadores (`crear-buscadores`) ni toca `~/.claude.json`.
