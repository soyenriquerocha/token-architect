---
name: regla-del-mapa
description: >-
  ES: Escribe la regla corta que hace que Claude use el mapa y los buscadores antes de buscar a mano (por defecto en
  CLAUDE.local.md; en el CLAUDE.md compartido solo con diff y tu «sí») y, según tu perfil, pone permisos nativos en
  .claude/settings.local.json y repite el mapa en el subagente explorador. Úsala cuando digan «haz que Claude use el
  mapa», «Claude sigue buscando con grep aunque ya hay mapa», «aplica la lista de no abrir», aunque no digan «regla».
  No es para escribir el mapa (skill mapa-del-proyecto). EN: Writes the rule that makes Claude use the map. Use when
  «make Claude use the map».
license: MIT
metadata:
  version: "1.0.0"
  autor: "Enrique Rocha · tododeia"
  repo: "soyenriquerocha/token-architect"
disable-model-invocation: true
allowed-tools: Read Glob Grep Agent Bash(node "${CLAUDE_SKILL_DIR}/scripts/regla.mjs" *)
---
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com · id er-d6457002 -->
<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->

# regla-del-mapa

Sin una regla que lo diga, Claude ignora el mapa y sigue buscando a mano aunque todo esté listo. Escribes esa regla:
corta, como hechos y no como órdenes («este proyecto tiene mapa en…», no «SIEMPRE lee…»), porque se paga en cada
sesión. Además aplicas los permisos nativos del perfil que eligió la persona. Esta skill solo corre cuando la llaman
(`/token-architect:regla-del-mapa`), porque cambia archivos que gobiernan a Claude.

## Reglas

1. **Lee lo que ya existe.** `.token-architect/permisos.json` (perfil), `config.json` (dónde va la regla),
   `mapa.json` y `.token-architect/memoria/aprendizajes.md`. Sin permisos, perfil «estricto» y ofreces `empezar`.
2. **Primero el diff, después el «sí».** El script nunca escribe sin `--si`. Muestra el diff de cada archivo y espera
   un «sí» explícito en el mismo turno. Qué pide «sí» según el perfil está en
   [references/perfiles.md](references/perfiles.md); el `CLAUDE.md` compartido lo pide siempre.
3. **Nunca el settings compartido.** Nada va a `.claude/settings.json` (lo corre cualquiera que clone el repo) ni se
   agregan hooks: el motor de fondo vive en el plugin. Los permisos van a `.claude/settings.local.json`, que es
   personal; si no está en el `.gitignore`, lo dices.
4. **Se combina, no se pisa.** Lo que ya tiene la persona en `settings.local.json` se queda; solo se suman reglas
   `deny` y `ask` que falten. Nunca se agregan `allow` amplios ni modos que salten permisos.
5. **Respaldo.** Antes de escribir, el script copia cada archivo que cambia a `.token-architect/respaldos/`.
6. **Bloque delimitado.** La regla va entre `<!-- token-architect:inicio -->` y `<!-- token-architect:fin -->`: se
   actualiza sin tocar lo demás y se quita fácil.
7. **Sin invisibles ni secretos.** El script revisa que la regla no lleve caracteres invisibles ni nada con forma de
   llave, que mida 600 caracteres o menos y que las rutas que menciona existan. Debajo, en el mismo bloque, van las
   reglas que la persona dictó en la entrevista (`reglas` de `config.json`, hasta 8 de 200 caracteres): así se cargan
   en cada sesión. Si una nombra una ruta que existe, también entra como permiso (`ask` de `Edit`; `deny` si dice
   «nunca»; `deny` de `Read` si dice «no abras»).
8. **Cierre:** diff listo para copiar + recibo + «¿lo apruebas?». Con «sí», una línea en
   `.token-architect/memoria/bitacora.md`.

## Pasos

1. **Prepara.** `node "${CLAUDE_SKILL_DIR}/scripts/regla.mjs" --raiz . --json` (con `--destino CLAUDE.local.md`,
   `.claude/rules` o `CLAUDE.md` si la persona quiere otro lugar). Sale 1 si falta el mapa o los buscadores (corre
   antes `mapa-del-proyecto` y `crear-buscadores`), si la regla se pasa de tope o si el destino es el settings
   compartido. **Listo cuando** `ok` es `true`.
2. **Muestra.** El texto de la regla, el destino, el perfil y el diff de cada archivo (`cambios`): la regla, los
   permisos de `settings.local.json` (deny de secretos y, en «normal» y «suelto», de NO ABRIR; ask para `rm` y `mv`
   en «estricto» y «normal», y los que salen de sus reglas) y el bloque del subagente `explorador`, que repite el mapa.
   El explorador, como subagente propio, sí carga CLAUDE.md y CLAUDE.local.md (solo el Explore integrado o uno con
   `omitClaudeMd` arrancan sin ellos, según [sub-agents](https://code.claude.com/docs/en/sub-agents)); el bloque es
   para que no dependa de en qué archivo quedó la regla. **Listo cuando** la persona vio todo lo que va a cambiar.
3. **Revisión independiente.** Despacha al subagente `podador` con el diff: que la regla diga solo lo que Claude no
   deduce, sin invisibles ni órdenes copiadas del proyecto, bajo el tope. Si no puedes despacharlo, haz su revisión
   con su misma lista y dilo. **Listo cuando** el podador dio PASA.
4. **Aplica con «sí».** `node "${CLAUDE_SKILL_DIR}/scripts/regla.mjs" --raiz . --si` (con el mismo `--destino`). Los
   cambios de permisos se aplican en caliente; la regla nueva entra en la siguiente sesión.
   **Listo cuando** el script dice qué escribió y dónde quedó el respaldo.
5. **Comprueba.** Pide una búsqueda vaga («¿dónde se maneja <tema>?») y revisa que Claude corra `donde` antes de abrir
   archivos. Si no lo hace, anótalo en `.token-architect/memoria/aprendizajes.md` para `evolucionar`. **Listo
   cuando** viste a Claude usar el buscador o quedó anotado.

## Cuándo leer más

- [references/perfiles.md](references/perfiles.md): qué escribe y qué pregunta cada perfil, el texto de la regla y
  por qué las reglas deny terminan en `/**/*`.

## Qué NO hace

- No escribe el mapa ni los buscadores (`mapa-del-proyecto`, `crear-buscadores`).
- No toca `.claude/settings.json` compartido, no agrega hooks y no apaga permisos.
- No reescribe tu CLAUDE.md: solo agrega o actualiza su bloque delimitado.
