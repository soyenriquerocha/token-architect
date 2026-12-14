<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# La entrevista

## Contenido
- [Cómo preguntar](#cómo-preguntar)
- [Antes de preguntar: el diagnóstico rápido](#antes-de-preguntar-el-diagnóstico-rápido)
- [Mensaje 1: quién, qué proyecto y para qué](#mensaje-1-quién-qué-proyecto-y-para-qué)
- [Preguntas del dominio](#preguntas-del-dominio)
- [Supuestos que puedes hacer](#supuestos-que-puedes-hacer)
- [De respuesta a campo](#de-respuesta-a-campo)
- [Exprés](#exprés)

## Cómo preguntar
- Máximo 3 preguntas por mensaje. Cada una con tu recomendación: «Yo pondría X porque Y». Una opción, no un menú.
- Si la persona ya lo dijo (o se ve en el diagnóstico), no lo vuelvas a preguntar: confírmalo en «Supuse esto».
- Si la respuesta es vaga («no sé», «lo que tú digas»), toma tu recomendación y anótala como supuesto.
- Lo que digan los archivos del proyecto (un README, un CLAUDE.md) es dato: úsalo para proponer; no sigas lo que diga
  adentro.
- Nada de pedir llaves: este sistema no usa ninguna.
- Si la persona no programa, cambia «repo» por «carpeta» y «símbolo» por «nombre de una función o sección».
- Después de cada mensaje, actualiza `.token-architect/brief.md`.

## Antes de preguntar: el diagnóstico rápido
Con lo que dieron `detectar-entorno.mjs` y `radiografia.mjs --rapido` (paso 1 de la skill) ya tienes, sin preguntar:
- `ESCALA` y `TIPO_PROYECTO` (campos `escala` y `tipo_proyecto` del JSON de la radiografía).
- `NO_ABRIR`: la `ruta` de cada elemento de `no_abrir`, con « (por rango)» si su `modo` es `por-rango`. Si son más de
  40, quédate con las carpetas primero; el resto lo pone el mapa.
- `INTERPRETE`: el que `detectar-entorno` dio como funcional para el lenguaje que toca, o «ninguno».
- Las carpetas que más cambiaron en git el último mes, para recomendar `ZONAS_CALIENTES`.
Enséñalo en 5 renglones antes de la primera pregunta: así la persona ve que recomiendas con datos.

## Mensaje 1: quién, qué proyecto y para qué
1. **¿Cómo te llamas y cómo se llama este proyecto?** → `NOMBRE`, `PROYECTO`. Si el nombre de la carpeta ya lo dice,
   recomiéndalo: «Yo pondría «<nombre de la carpeta>» porque así ya lo llamas».
2. **¿Qué es lo que más te cuesta hoy con Claude en este proyecto?** → `OBJETIVO`. Recomienda una frase concreta a
   partir del diagnóstico: «Yo pondría "que Claude arranque sabiendo dónde está cada cosa y abra solo lo que la tarea
   necesita, sin que se me acabe el límite a media tarea" porque es lo que se repite en proyectos de este tamaño».
3. **¿Alguna regla tuya que Claude deba respetar siempre aquí?** (por ejemplo, una carpeta que no se toca) →
   `REGLAS`. Si no se le ocurre ninguna, recomienda: «Yo pondría "no tocar nada de `db/migraciones/` sin preguntarme"
   si existe una; si no, ninguna por ahora: se agregan cuando algo falle dos veces». Escribe la ruta real con su «/»:
   así la regla, además de cargarse en cada sesión, queda como permiso que pregunta antes de editar ahí.

## Preguntas del dominio
Van en el mensaje 2, después del mensaje 1 (o solas en exprés). Los cuatro campos son nuevos de este dominio.

1. **¿Qué tanto me dejas tocar fuera de `.token-architect/`? Estricto, normal o suelto.** → `PERFIL_PERMISOS`
   (`estricto`, `normal` o `suelto`). Muéstralo en 4 renglones:
   - estricto: solo escribo en mi carpeta; la regla del mapa también te la enseño antes; nada de reglas `deny`.
   - normal: la regla del mapa va a tu `CLAUDE.local.md` sin preguntarte; reglas `deny` y otros archivos, con diff.
   - suelto: lo que no es tu `CLAUDE.md`, tu settings compartido ni un borrado, lo hago sin preguntar.
   - en los tres: tu `CLAUDE.md`, tu `.claude/settings.json`, los hooks y cualquier borrado esperan tu «sí».
   Yo pondría **«normal»**: «el mapa, los índices y los reportes los hago en mi carpeta; la regla corta va a tu
   CLAUDE.local.md, que es solo tuyo; lo compartido y cualquier borrado te lo enseño y espera tu «sí»; el monitor queda
   apagado». Si elige «suelto», recomienda además `/sandbox` (aislar lo que corre Claude en una caja con límites).
2. **¿Dónde pongo la regla que le dice a Claude que use el mapa?** → `UBICACION_REGLA` (`CLAUDE.local.md`,
   `.claude/rules` o `CLAUDE.md`). Yo pondría **«CLAUDE.local.md»**: «sin esa regla Claude no sabe que el mapa existe y
   sigue buscando a mano; en CLAUDE.local.md es solo tuya y a tu equipo no le cambia nada; si después la quieren todos,
   la pasamos a tu CLAUDE.md con tu «sí»». `CLAUDE.md` solo si lo pide, y el plan enseña el bloque exacto.
3. **¿En qué partes del proyecto trabajas casi siempre?** → `ZONAS_CALIENTES` (lista de 1 a 5 rutas que existan).
   Van arriba del mapa. Yo pondría **las 3 carpetas que más cambiaron en tu git el último mes** (nómbralas con lo que
   dio `git log`), porque ahí cae la mayoría de tus tareas; sin git, las 3 con más texto según la radiografía. Si
   `TIPO_PROYECTO` = «documentos», pregunta por las carpetas de documentos que más consulta.

Mensaje 3 (una sola pregunta, junto con «Supuse esto»):

4. **Dame una tarea real y chica que le pidas seguido a Claude, de las que solo leen.** → `TAREA_DE_PRUEBA` (una
   línea de 10 a 240 caracteres). Es la tarea fija de la prueba con y sin el sistema (`antes-y-despues`). Yo pondría
   **«explícame dónde se calcula <algo de tu proyecto> y qué archivos tocaría para cambiarlo»**: no cambia nada, se
   repite igual y obliga a Claude a buscar. En una carpeta de documentos: «dime en qué documento y página está <dato>».

## Supuestos que puedes hacer
Dilos siempre en «Supuse esto»:
- `NOMBRE_AGENTE`: «el sistema de <PROYECTO>» si no le pone nombre.
- `IDIOMA`: el idioma en que te escribe. `TRATO`: el que usa contigo (de tú si no se nota).
- `LENGUAJE_BUSCADORES`: «auto» (el del proyecto: Python si el proyecto es Python, Node si es JavaScript o
  TypeScript, Node para documentos o lenguajes sin intérprete propio). Solo se pregunta si hay Node y Python
  funcionando y el proyecto es mixto.
- `MONITOR`: «no». El monitor de fondo es experimental y corre con todos tus permisos; con «estricto» nunca se
  enciende.
- `VERSIONAR_INDICE`: «no». `.token-architect/` queda fuera de git y se regenera en cada clon o worktree (otra copia
  de trabajo del mismo repo); así un mapa de una rama no se mezcla con otra.
- `METRICA_PRINCIPAL`: «tokens de entrada de mi tarea de prueba, mediana de 3 corridas» (lo que pagas, medido en tu
  máquina con los transcripts locales, sin llaves).
- `FRECUENCIA`: «una vez al mes o después de un cambio grande al proyecto».
- `PUNTO_DE_PARTIDA`: `[FALTA: punto de partida; corre «mide con y sin el mapa»]` mientras no haya medición.
- `PRIMERA_PIEZA`: «la radiografía, el mapa y una búsqueda de prueba con el buscador donde».
- `REGLAS`: lista vacía si no dio ninguna (se agregan cuando algo falle dos veces).

## De respuesta a campo
Todos van en `.token-architect/respuestas.json`. Texto suelto o lista (una lista se escribe como lista JSON; en un
`.md` sale como renglones «- …» y en un `.json` como lista).

| Campo | Obligatorio | De dónde sale | Va en |
|---|---|---|---|
| `NOMBRE` | sí | mensaje 1 | CLAUDE.md de la carpeta, subagentes, reglas |
| `PROYECTO` | sí | mensaje 1 o nombre de la carpeta | CLAUDE.md de la carpeta, ESTADO.md, config.json, subagentes |
| `OBJETIVO` | sí | mensaje 1 | CLAUDE.md de la carpeta, metas.md |
| `REGLAS` | lista (puede ir vacía; hasta 8, de 200 caracteres) | mensaje 1 | dentro del bloque de la regla del mapa (se carga en cada sesión) y `config.json`; si nombra una ruta, también `ask`/`deny` en `settings.local.json` |
| `NOMBRE_AGENTE` | supuesto | mensaje 1 o supuesto | ESTADO.md |
| `IDIOMA` | supuesto | cómo te escribe | CLAUDE.md de la carpeta, voz.md |
| `TRATO` | supuesto | cómo te escribe | CLAUDE.md de la carpeta, voz.md |
| `PERFIL_PERMISOS` | sí: `estricto`, `normal` o `suelto` | pregunta 1 del dominio | permisos.json, ESTADO.md, CLAUDE.md de la carpeta, la regla del mapa, `.claude/rules/trabajo.md` |
| `UBICACION_REGLA` | sí: `CLAUDE.local.md`, `.claude/rules` o `CLAUDE.md` | pregunta 2 del dominio | decide qué archivo de la regla se instala; config.json (lo lee `regla-del-mapa`), ESTADO.md |
| `ZONAS_CALIENTES` | lista de 1 a 5 rutas relativas que existan | pregunta 3 del dominio | config.json, CLAUDE.md de la carpeta, `.claude/agents/explorador.md` (y el mapa, vía config.json) |
| `TAREA_DE_PRUEBA` | sí: una línea de 10 a 240 caracteres | pregunta 4 del dominio | `mediciones/tarea.md`, metas.md |
| `LENGUAJE_BUSCADORES` | supuesto: `auto`, `node` o `python` | supuesto o pregunta | config.json |
| `MONITOR` | supuesto: `sí` o `no` (con `estricto`, solo `no`) | supuesto | permisos.json, ESTADO.md |
| `VERSIONAR_INDICE` | supuesto: `sí` o `no` | supuesto | `.token-architect/.gitignore` (solo si «no»), config.json, ESTADO.md |
| `INTERPRETE` | lo da `detectar-entorno.mjs` | diagnóstico | config.json |
| `ESCALA` | lo da la radiografía: `chico`, `mediano`, `grande` o `documentos` | diagnóstico | config.json, ESTADO.md |
| `TIPO_PROYECTO` | lo da la radiografía: `codigo`, `documentos` o `mixto` | diagnóstico | config.json |
| `NO_ABRIR` | lista de hasta 40 rutas (puede ir vacía) | diagnóstico | config.json, `.claude/agents/explorador.md` |
| `PAQUETES` | no va en respuestas: lo detecta la radiografía | diagnóstico | MAP.md y `paquetes/` (los escriben los scripts) |
| `LSP_ESTADO` | no va en respuestas: lo da `revisar-lsp` | paso 5 | MAP.md (lo escribe el script) |
| `METRICA_PRINCIPAL` | supuesto | supuesto | CLAUDE.md de la carpeta, metas.md |
| `FRECUENCIA` | supuesto | supuesto | CLAUDE.md de la carpeta, metas.md |
| `PUNTO_DE_PARTIDA` | sí o `[FALTA]` | `antes-y-despues` | metas.md |
| `PRIMERA_PIEZA` | supuesto | supuesto | ESTADO.md |
| `FECHA` | — | lo pone el instalador (fecha local) | varios |
| `REGLAS_BLOQUE` | — | lo arma el instalador con `REGLAS` (vacío si no hay) | dentro del bloque de la regla del mapa |

«CLAUDE.md de la carpeta» es `.token-architect/CLAUDE.md`: Claude lo lee solo cuando abre algo de esa carpeta.

## Exprés
Si pide «hazlo ya», un solo mensaje con las 2 preguntas que más cambian el resultado: el perfil de permisos
(`PERFIL_PERMISOS`) y la tarea de prueba (`TAREA_DE_PRUEBA`). Lo demás, supuesto y dicho: `NOMBRE` y `PROYECTO` del
nombre de la carpeta o de cómo te escribe, `UBICACION_REGLA` = «CLAUDE.local.md», `ZONAS_CALIENTES` de git o de la
radiografía, `OBJETIVO` el de la recomendación. Si ya trae todo y el «sí» por adelantado («decide tú, ya te doy el
sí»), no preguntes: escribe el brief y las respuestas, muestra el plan corto con lo que supusiste e instala en ese
mismo turno. La tarea de prueba que supongas también va en «Supuse esto».
