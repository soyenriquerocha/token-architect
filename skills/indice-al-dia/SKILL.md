---
name: indice-al-dia
description: >-
  ES: Activa, revisa y explica el motor de fondo de Token Architect: mantiene el índice al día solo (cada archivo que
  Claude edita se reindexa y, si lo enciendes, un monitor cuida lo que cambia fuera de Claude) y le pasa el mapa a
  Claude al abrir la sesión; el mapa se regenera con mapa-del-proyecto. Todo local. Úsala cuando digan «que el mapa se
  actualice solo», «¿el índice está al día?», «¿qué corre en el fondo?», «Claude busca funciones que ya borré», aunque
  no digan «índice». No es para armar el índice la primera vez (skill crear-buscadores). EN: Checks the background
  engine that keeps the index current. Use when «is the index fresh?».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
allowed-tools: Read Glob Grep Bash(node "${CLAUDE_SKILL_DIR}/scripts/estado.mjs" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs" *) Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/inyectar-mapa.mjs" *)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# indice-al-dia

Un índice que se queda viejo es peor que no tener índice: Claude razona con funciones que ya no existen. Esta skill
cuida el motor que lo evita. No tiene interfaz ni servidor: son tres piezas que corren solas dentro de Claude Code y
dejan todo en texto dentro de `.token-architect/`. Tú revisas que estén vivas, explicas qué hacen y arreglas lo que se
atoró.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/permisos.json` (perfil y monitor), `.token-architect/config.json` y
   `.token-architect/memoria/aprendizajes.md`. Sin `permisos.json` trabajas en perfil «estricto»; sin `config.json`
   el motor no actúa en este proyecto y ofreces `empezar` en una línea.
2. **El motor vive en el plugin, no en los settings de la persona.** Los hooks (avisos automáticos que Claude Code
   corre en ciertos momentos) están en el `hooks.json` del plugin. Nunca escribes hooks en `.claude/settings.json`:
   lo correría cualquiera que clone el repo.
3. **Cero modelo, cero red.** Reindexar es leer rutas, tamaños, fechas y nombres de funciones con código. Nunca lanzas
   `claude -p` para «reindexar con IA», ni en bucle ni programado.
4. **Lo que se inyecta es corto y estable.** El mapa entra al arrancar como hechos, hasta 8,000 caracteres, sin
   llaves ni caracteres invisibles. No cambia a media sesión, así la caché del inicio de la conversación sirve.
5. **El monitor es opcional.** Solo corre si la persona lo encendió en `empezar` (monitor = «sí»), nunca en
   «estricto», y calla salvo cuando cambian muchos archivos de golpe: todo lo que imprime le cuesta tokens a Claude.
   Encenderlo o apagarlo es cambiar `permisos.json`: muestras el cambio y esperas su «sí».
6. **Nunca borras.** Un candado colgado se reemplaza solo a los 60 s; no hace falta borrar nada a mano.
7. **Nunca inventas números.** Lo que dices del estado sale del JSON de `estado.mjs`. Si falta algo, `[FALTA: …]`.
8. **Cierre:** reporte corto listo para copiar + recibo + «¿lo apruebas?» si propusiste un cambio. Con «sí», una línea
   en `.token-architect/memoria/bitacora.md`.

## Pasos

1. **Revisa el estado.** `node "${CLAUDE_SKILL_DIR}/scripts/estado.mjs" --raiz . --json`. Dice si Token Architect está
   activo, qué hooks registra el plugin, cuándo fue el último reindexado, cuántos archivos cambiaron después, si hay
   cola o candado colgado, cuánto mide el mapa y si hay traspaso. Sale 0 si todo está al día y 1 si algo no. **Listo
   cuando** tienes el JSON.
2. **Explica en llano.** Tres renglones: qué pasa al abrir la sesión, qué pasa al editar, qué pasa con lo que cambia
   fuera de Claude (monitor encendido o no). Usa la tabla de [references/motor.md](references/motor.md). **Listo
   cuando** la persona sabe qué corre solo y qué no.
3. **Pon al día lo que se atrasó.** Si `viejos` > 0, hay cola o el último reindexado se cortó:
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs" --todo --raiz . --json`. Solo relee lo que cambió por fecha de
   modificación y se corta solo a los 20 s; si queda cola, lo dices y lo corres otra vez. Si dice que no hay índice,
   pasa a la skill `crear-buscadores`: este script mantiene el índice, no lo arma desde cero. **Listo cuando**
   `estado.mjs` sale con 0.
4. **Revisa lo que ve Claude al arrancar.** `node "${CLAUDE_PLUGIN_ROOT}/scripts/inyectar-mapa.mjs" --raiz . --vista`
   muestra el texto exacto y cuántos caracteres usa. Si el mapa no cabe, propón submapas con `mapa-del-proyecto`.
   **Listo cuando** el texto cabe en 8,000 caracteres.
5. **Si falta algún hook** (`avisoPlugin` en el JSON), dilo tal cual y da el bloque de
   [references/motor.md](references/motor.md) para quien mantiene el plugin; tú no editas el plugin instalado. Sin el
   plugin (skills exportadas), el motor de fondo no corre: la persona reindexa a mano con el paso 3.
   **Listo cuando** la persona sabe qué falta y quién lo arregla.
6. **Monitor (solo si lo pide).** Explica qué hace y su costo, muestra el cambio en `permisos.json` y espera «sí». En
   «estricto» no se ofrece. **Listo cuando** `permisos.json` dice lo que la persona eligió.

**Salidas:** el reporte en el chat. El motor escribe solo en `.token-architect/indice/` (`archivos.tsv`,
`simbolos.tsv`, `meta.json`, `estado.json`, `pendientes.txt`) y en `.token-architect/.candado` mientras trabaja.

## Cuándo leer más

- [references/motor.md](references/motor.md): las tres piezas, qué evento las dispara, qué escriben, worktrees,
  cómo apagarlo en una corrida y el bloque de `hooks.json` que espera la skill.

## Qué NO hace

- No arma el índice ni los buscadores la primera vez (eso es `crear-buscadores`) ni escribe el mapa (`mapa-del-proyecto`).
- No usa un modelo para resumir ni reindexar, ni manda nada fuera de tu máquina.
- No agrega hooks a tus settings ni crea hooks WorktreeCreate o WorktreeRemove.
- No vigila todo el árbol de carpetas: solo lo que Claude edita, unos pocos manifiestos y, con el monitor, lo que git ve
  cambiado.
- No borra nada.
