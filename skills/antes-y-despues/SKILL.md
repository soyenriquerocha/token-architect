---
name: antes-y-despues
description: >-
  ES: Mide en tu proyecto si Token Architect ahorra de verdad: la misma tarea de solo lectura sin y con el sistema, 3
  corridas por variante con comandos «claude -p» que tú apruebas (gastan tokens), y compara los transcripts locales:
  mediana y peor caso de tokens y costo. Si la diferencia no es clara, lo dice. Úsala cuando digan «¿de verdad ahorra
  o es puro cuento?», «mide cuánto gasta Claude con y sin el mapa», «¿cuántos tokens me ahorro?», aunque no digan
  «medir». No es para ver qué leyó Claude en sesiones normales (skill rastro-de-lecturas). EN: Measured before/after
  test, 3 runs each. Use when «does it really save tokens?».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
allowed-tools: Read Glob Grep Bash(node "${CLAUDE_SKILL_DIR}/scripts/plan-de-prueba.mjs" *) Bash(node "${CLAUDE_SKILL_DIR}/scripts/comparar-corridas.mjs" *)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# antes-y-despues

Cualquiera puede prometer «x veces menos tokens». Esta skill es la que deja decir un número sin inventarlo: la misma
tarea, en el mismo proyecto, sin y con el sistema, varias veces, medida con los registros que Claude Code ya guarda en
la máquina. El resultado puede ser «ahorra», «gasta más» o «no es clara»; las tres son respuestas válidas. Se dispara
con palabras normales («mide con y sin el mapa») o con `/token-architect:antes-y-despues`, pero nada se gasta solo:
cada corrida `claude -p` gasta tokens de la persona y la guardia le pide su «sí» una por una.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/mediciones/tarea.md` (la tarea de prueba que se eligió en `empezar`),
   mediciones anteriores, `.token-architect/permisos.json` y `.token-architect/memoria/aprendizajes.md`. Sin tarea, la
   pides; sin `empezar`, lo ofreces en una línea.
2. **Cada corrida es un gasto: una por una.** Le das a la persona cada comando `claude -p` por separado; ella lo corre
   o lo aprueba. Nunca en bucle, nunca en segundo plano, nunca programado. La guardia pide aprobación para cada
   `claude -p` y niega los que van en un bucle.
3. **Solo lectura.** Cada corrida arranca en modo plan (`--permission-mode plan`) y la tarea es de las que buscan y
   explican, no de las que cambian código.
4. **Misma tarea, mismas condiciones.** La variante «sin» corre en una copia de trabajo limpia (un worktree de git,
   donde no existen `.token-architect/` ni `CLAUDE.local.md`) y con los hooks del plugin apagados; la variante «con», en
   el proyecto normal. El script avisa si la regla del mapa está en un archivo versionado y viajaría al worktree.
5. **Mínimo 3 corridas por variante.** Con menos, una corrida rara mueve la mediana. El script sale 1 si falta alguna
   o si las tareas no coinciden.
6. **Nada de contenido.** De los transcripts solo se leen campos de uso y nombres de herramienta; nada de lo que se
   dijo o se leyó sale al reporte.
7. **Una sola escala.** El veredicto («clara» o «no es clara») sale del script; no lo reinterpretas. Menos llamadas
   no es menos costo: si pasa, se dice.
8. **Solo esto se cita.** La única cifra de ahorro que la persona puede usar (en su README, en un post) es la de
   `.token-architect/mediciones/<fecha>.md`, con su tarea y su fecha. Nunca la generalizas a otros proyectos.
9. **Cierre:** el reporte listo para copiar + recibo + «¿lo apruebas?». Con «sí», una línea en
   `.token-architect/memoria/bitacora.md` y, si es la primera medición, el punto de partida en
   `.token-architect/memoria/metas.md` en lugar del `[FALTA: …]`.

## Pasos

1. **Arma el plan.** `node "${CLAUDE_SKILL_DIR}/scripts/plan-de-prueba.mjs" --raiz . --escribir` (con
   `--tarea "…"` si no hay `tarea.md`; con `--lsp` si el proyecto usa un plugin de inteligencia de código y la persona
   quiere separar lo que aporta). Sale 1 si la tarea no cumple el formato (una línea, de 10 a 240 caracteres). **Listo
   cuando** el plan está en `.token-architect/mediciones/plan-<fecha>.md`.
2. **Explica el costo antes de empezar.** Cuántas corridas son (6, o 9 con `--lsp`), que cada una gasta tokens de su
   plan o de su llave y que se aprueban una por una. Si usa suscripción, recomienda hacerlo pocas veces y a mano; con
   llave de API, el costo sale en su consola. **Listo cuando** la persona dijo «sí» a correr la prueba.
3. **Prepara la copia limpia.** El paso `preparar` del plan (`git worktree add …`) crea una carpeta junto al proyecto:
   es un efecto, así que lo muestras y esperas «sí». Si el script avisó que la regla viaja al worktree, ayúdale a
   quitarla ahí. **Listo cuando** existe el worktree.
4. **Corre una por una.** Muestra cada comando del plan (`sin-1`, `sin-2`, …, `con-3`) y espera a que la persona lo
   corra o lo apruebe. Cada uno guarda su resultado en `.token-architect/mediciones/corridas/<fecha>/`. **Listo
   cuando** están todos los archivos.
5. **Compara.** El comando `comparar` del plan:
   `node "${CLAUDE_SKILL_DIR}/scripts/comparar-corridas.mjs" --raiz . --sin a,b,c --con d,e,f --escribir`. Encuentra el
   transcript de cada corrida, suma el uso una vez por respuesta, cuenta herramientas y búsquedas, y guarda el reporte
   solo si la comparación es válida. **Listo cuando** sale con 0 o explicaste por qué no.
6. **Entrega.** La tabla (mediana / peor caso), la lectura del script tal cual y qué significa para su proyecto en dos
   líneas. Si quiere verificarlo por su cuenta, `ccusage` con `--offline` lee los mismos registros. Recuérdale quitar
   el worktree con el paso `limpiar` (lo hace ella). **Listo cuando** la persona tiene el reporte y sabe qué puede
   citar y qué no.

**Salidas:** `.token-architect/mediciones/plan-<fecha>.md`, `.token-architect/mediciones/corridas/<fecha>/*.json` y
`.token-architect/mediciones/<fecha>.md`.

## Cuándo leer más

- [references/metodo.md](references/metodo.md): por qué este diseño, qué mide cada columna, cómo leer «no es clara»,
  cómo hacerlo sin git y en Windows, y qué no se puede concluir.

## Qué NO hace

- No corre `claude -p` por su cuenta, ni en bucle, ni en segundo plano.
- No usa la API de conteo de tokens (mandaría tu texto a Anthropic): mide con tus registros locales.
- No promete el mismo resultado en otro proyecto, con otra tarea o con otro modelo.
- No edita código: la tarea de prueba es de solo lectura.
- No borra el worktree: eso lo hace la persona con el comando del plan.
