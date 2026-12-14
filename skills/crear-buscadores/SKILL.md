---
name: crear-buscadores
description: >-
  ES: Detecta qué intérprete corre en tu máquina y el lenguaje del proyecto, y genera en .token-architect/buscar/
  buscadores a la medida que Claude corre en vez de leer todo: donde (tema a rutas), texto (frase exacta) y simbolo
  (definiciones, solo sin LSP). Python para proyectos Python, Node para el resto. Respetan NO ABRIR y funcionan sin el
  plugin. Úsala cuando digan «crea buscadores para este proyecto», «quiero que Claude corra sus propios scripts para
  encontrar cosas», «Claude tarda mucho buscando», aunque no digan «buscador». No es para el mapa (skill
  mapa-del-proyecto) ni el LSP (skill revisar-lsp). EN: Generates project-specific search scripts. Use when «build
  search tools».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
allowed-tools: Read Glob Grep Agent Bash(node "${CLAUDE_SKILL_DIR}/scripts/detectar-entorno.mjs" *) Bash(node "${CLAUDE_SKILL_DIR}/scripts/generar-buscadores.mjs" *) Bash(node .token-architect/buscar/*) Bash(python3 -I .token-architect/buscar/*) Bash(py -I .token-architect/buscar/*)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# crear-buscadores

El corazón de Token Architect: en vez de que Claude abra archivo tras archivo para encontrar algo, corre un script
que hace la búsqueda en la máquina y le devuelve solo la respuesta corta (archivo:línea y una pista). Generas esos
scripts a la medida del proyecto, en el lenguaje que de verdad corre ahí, y dejas el índice listo.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/permisos.json`, `.token-architect/memoria/aprendizajes.md`,
   `mapa.json`, `radiografia.json` y `lsp.json`. Sin permisos, perfil «estricto»: igual se escribe, porque todo va
   dentro de `.token-architect/`. Ofrece `empezar` en una línea si no hay agente.
2. **Solo escribe en `.token-architect/`.** `buscar/` (los buscadores) e `indice/` (rutas, temas, NO ABRIR y
   símbolos). En todos los perfiles.
3. **Detecta antes de generar.** Que un nombre exista en el PATH no significa que corra: en macOS `/usr/bin/python3`
   puede abrir el instalador de Apple y en Windows `python3` puede abrir la tienda. El script lo prueba ejecutando
   código. Si no corre ningún intérprete, lo dices y no dejas buscadores rotos. Instalar Node o Python es un efecto:
   solo propones el comando y esperas «sí».
4. **Lo generado no abre red ni instala nada.** Solo librería estándar. Usa `rg` si está en el PATH del script (el
   que trae Claude Code no llega ahí) y Universal Ctags si ya está instalado; si no, su respaldo propio.
5. **Respuestas cortas.** Hasta 8 resultados de máximo 160 caracteres: unas 1,300 letras por consulta. Un buscador
   que devuelve bloques grandes puede bajar las llamadas y aun así subir el costo.
6. **Nunca abren secretos** (`.env`, llaves, credenciales) y respetan NO ABRIR por código, porque una regla deny de
   Read no frena a un script.
7. **No reinventes el LSP.** El buscador `simbolo` solo se genera en proyectos de 300 archivos o más y para lenguajes
   sin LSP listo (corre antes `revisar-lsp`). El 300 es un criterio propio de Token Architect, no un dato medido:
   lo más cercano que se encontró es una fuente externa que dice que por debajo de unos 500 archivos un grafo puede
   costar más de lo que ahorra. Se ajusta con
   `antes-y-despues`.
8. **Uso sin contenido.** Cada consulta deja en `.token-architect/uso.jsonl` fecha, buscador y número de resultados;
   nunca lo que se buscó. Consultas sin resultado son temas que le faltan al mapa (`evolucionar` las cuenta).
9. **Cierre:** lista de buscadores con su comando + recibo + «¿lo apruebas?». Con «sí», una línea en
   `.token-architect/memoria/bitacora.md`.

## Pasos

1. **Detecta el entorno.** `node "${CLAUDE_SKILL_DIR}/scripts/detectar-entorno.mjs" --raiz . --json`. Di en una línea
   qué corre (Node, Python y su versión, rg, Universal Ctags, git) y en qué lenguaje recomienda generar y por qué
   (proyecto Python → Python; JS o TS → Node; los dos → el que más pesa; documentos u otro lenguaje → Node). Si sale
   1, no hay intérprete: explica cómo instalar uno y espera «sí». **Listo cuando** hay lenguaje elegido.
2. **Revisa el LSP si hay código tipado.** Si el proyecto tiene 300 archivos o más y no existe
   `.token-architect/lsp.json`, corre primero `revisar-lsp` para no generar un índice de símbolos que sobra.
   **Listo cuando** existe `lsp.json` o el proyecto es chico.
3. **Muestra el plan.** `node "${CLAUDE_SKILL_DIR}/scripts/generar-buscadores.mjs" --raiz . --json` (sin escribir):
   qué buscadores, en qué lenguaje, si habrá índice de símbolos y para qué lenguajes. Si la persona quiere otro
   lenguaje, `--lenguaje node|python`. **Listo cuando** la persona vio el plan.
4. **Genera y prueba.** `node "${CLAUDE_SKILL_DIR}/scripts/generar-buscadores.mjs" --raiz . --escribir --json`. El
   script corre una consulta de humo con cada buscador y sale 1 si alguno falla; en ese caso muestra el error y no lo
   des por listo. Proyectos grandes: despacha al subagente `cartografo` para que esto corra en su ventana.
   **Listo cuando** `humo` dice `ok` en cada buscador.
5. **Demuestra.** Corre `donde` con un tema real del proyecto (por ejemplo la primera zona del mapa) y enseña cuántos
   archivos devolvió contra cuántos tiene la carpeta. Si el mapa ya existía, vuelve a correr `mapa-del-proyecto` para
   que diga qué buscador usar. Ofrece `regla-del-mapa`: sin esa regla, Claude no sabe que los buscadores existen.
   **Listo cuando** la persona vio una búsqueda resuelta con archivo:línea.

**Salidas:** `.token-architect/buscar/{donde,texto[,simbolo]}.{mjs|py}` y
`.token-architect/indice/{archivos.tsv,temas.tsv,no-abrir.txt,simbolos.tsv,meta.json}`. Formato en
[references/buscadores.md](references/buscadores.md).

## Cuándo leer más

- [references/buscadores.md](references/buscadores.md): qué hace cada buscador, cómo puntúa `donde`, el formato del
  índice, cómo se detecta el intérprete en cada sistema y cómo se llaman desde Claude.

## Qué NO hace

- No escribe el mapa (`mapa-del-proyecto`) ni la regla en tu CLAUDE.md (`regla-del-mapa`).
- No instala Node, Python, rg, ctags ni servidores LSP.
- No usa búsqueda semántica ni embeddings: es léxica y estructural, y todo queda en tu máquina.
- No mantiene el índice al día por su cuenta: eso lo hace el motor de fondo (`indice-al-dia`).
