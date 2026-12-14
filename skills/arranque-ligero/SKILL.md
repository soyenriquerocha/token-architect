---
name: arranque-ligero
description: >-
  ES: Mide y pone a dieta lo que Claude paga antes de tu primer mensaje (CLAUDE.md con sus @imports, CLAUDE.local.md,
  MEMORY.md, reglas sin paths:, descripciones de skills) y propone a dónde se muda cada bloque del CLAUDE.md; aplica
  solo con tu «sí» y con respaldo. Úsala cuando digan «mi CLAUDE.md ya es un libro», «¿por qué arranco con la ventana
  medio llena?», «adelgaza mi CLAUDE.md», aunque no digan «arranque». No es para fugas del resto del proyecto (skill
  radiografia). EN: Trims what loads before your first message. Use when «my CLAUDE.md is huge».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
disable-model-invocation: true
allowed-tools: Read Glob Grep Agent Bash(node "${CLAUDE_SKILL_DIR}/scripts/arranque.mjs" *)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# arranque-ligero

Todo lo que se carga al abrir Claude se paga en **cada** sesión y en cada turno, antes de que la persona escriba
nada. Mides cuánto es, de dónde viene y qué se puede mudar a un lugar que solo se carga cuando hace falta. Esta skill
solo corre cuando la llaman (`/token-architect:arranque-ligero`), porque cambia archivos que gobiernan a Claude.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/permisos.json` y `.token-architect/memoria/aprendizajes.md`. Sin
   permisos, perfil «estricto»: el script no crea archivos fuera de `.token-architect/` y tú solo propones. Ofrece
   `empezar` en una línea.
2. **Nada se aplica sin «sí».** Primero el reporte y el diff; la mudanza solo con un «sí» explícito en el mismo turno
   y con los números de bloque aprobados. El `CLAUDE.md` del proyecto se comparte por git: dilo antes de tocarlo.
3. **Se respalda antes.** El script guarda el `CLAUDE.md` original y los bloques retirados en
   `.token-architect/respaldos/<fecha-hora>-arranque/`. Nunca pisa un archivo destino que ya existe.
4. **No reescribes prosa de la persona.** Los bloques se mudan tal cual. Las lecciones largas se proponen en viñetas
   cortas y las escribe la persona (o tú, mostrando el texto y esperando su «sí»).
5. **Los @imports no ahorran.** Lo importado se carga junto con el archivo que lo importa. Lo que sí ahorra:
   `.claude/rules/` con `paths:`, CLAUDE.md de subcarpetas y skills.
6. **De `.mcp.json` solo nombre y tipo.** Nunca lees ni repites `env`, `headers` ni llaves.
7. **Cifras estimadas.** El número real lo da `/usage` (que además ya recomienda recortar un CLAUDE.md pesado) y
   `/context`. Para una auditoría general de calidad del CLAUDE.md, recomienda el plugin `claude-md-management` de
   Anthropic en vez de repetirlo.
8. **Cierre:** diff listo para copiar + recibo + «¿lo apruebas?». Con «sí», una línea en
   `.token-architect/memoria/bitacora.md` (líneas antes y después, bloques mudados).

## Pasos

1. **Mide.** `node "${CLAUDE_SKILL_DIR}/scripts/arranque.mjs" --raiz . --json`. Sale 1 si algo pasa un umbral (200
   líneas por CLAUDE.md, 40,000 caracteres por archivo, MEMORY.md recortado, MCP sin uso aparente): no es un error.
   **Listo cuando** tienes `fuentes`, `total`, `mcp` y los `bloques` del CLAUDE.md.
2. **Explica qué se paga.** Una línea por fuente con su rango estimado, de la más pesada a la más ligera. Marca:
   imports que no ahorran, reglas sin `paths:` que se cargan siempre, skills que podrían ir con
   `disable-model-invocation`, MCP sin uso aparente (se apagan con `/mcp`; cada uno suma al arranque: con la búsqueda de herramientas
   diferida solo pesan los nombres, y sin ella, las definiciones completas en cada turno) y hooks que inyectan texto
   en cada mensaje (como `UserPromptSubmit`): si lo hacen, revisa que ese texto sea corto. Detalle en
   [references/que-se-carga.md](references/que-se-carga.md). **Listo cuando** la persona sabe qué fuente pesa más.
3. **Propón la mudanza.** Muestra los bloques con su etiqueta: `procedimiento` → skill nueva; `zona` → regla con
   `paths:`; `arbol` → fuera (Claude ve las carpetas solo); `lecciones` → reescribir en viñetas de menos de 15
   palabras; `queda` → se queda. Lo que debe quedar en el CLAUDE.md es lo que Claude no deduce del código: comandos
   exactos, decisiones, convenciones. Guarda la propuesta con
   `node "${CLAUDE_SKILL_DIR}/scripts/arranque.mjs" --raiz . --mover <bloques> --escribir` y muestra el diff (`diff`).
   **Listo cuando** hay un diff con líneas antes y después.
4. **Revisión independiente.** Despacha al subagente `podador` con el CLAUDE.md actual y la propuesta: que no se
   pierda ninguna regla al mudarla, sin invisibles, bajo el tope. Si no puedes despacharlo, haz su revisión con su
   misma lista y dilo. **Listo cuando** el podador dio PASA (o corregiste lo que marcó).
5. **Aplica con «sí».** Solo con el «sí» y los números aprobados:
   `node "${CLAUDE_SKILL_DIR}/scripts/arranque.mjs" --raiz . --si --mover <bloques>`. En perfil «estricto» el script
   se niega a crear archivos fuera de `.token-architect/`: copia tú los destinos desde la propuesta, mostrando cada
   uno. Al final, recibo (respaldo, archivos creados, líneas antes y después) y ofrece correr de nuevo el paso 1 para
   ver el nuevo total. **Listo cuando** el CLAUDE.md quedó más corto y el respaldo existe.

## Cuándo leer más

- [references/que-se-carga.md](references/que-se-carga.md): cada fuente que se paga al arrancar, sus umbrales
  oficiales y a dónde se muda cada tipo de bloque.

## Qué NO hace

- No busca fugas en el resto del proyecto (`radiografia`).
- No escribe la regla del mapa (`regla-del-mapa`).
- No apaga MCP ni plugins por ti: dice cuáles y cómo.
- No reescribe tus textos ni pisa archivos que ya existen.
