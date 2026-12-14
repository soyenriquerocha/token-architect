<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Lo que se escribe en el proyecto

## Contenido
- [El árbol](#el-árbol)
- [Cada archivo](#cada-archivo)
- [Respuestas](#respuestas)
- [Qué hace el instalador con lo que ya existe](#qué-hace-el-instalador-con-lo-que-ya-existe)
- [Errores que tumban el sistema](#errores-que-tumban-el-sistema)

## El árbol
La plantilla está en `plantilla-agente/` del plugin. El instalador la copia al proyecto y rellena los campos
`«CAMPO»` con `.token-architect/respuestas.json`. A diferencia de otros arquitectos de la serie, aquí el proyecto ya
existe (y a veces es de un equipo), así que todo lo del agente vive en `.token-architect/` y la raíz casi no se toca.
```
.token-architect/CLAUDE.md               manual del sistema: reglas, qué skill usar y cuándo (< 200 líneas; carga bajo demanda)
.token-architect/config.json             escala, tipo, lenguaje, intérprete, zonas calientes, NO ABRIR, dónde va la regla
.token-architect/permisos.json           perfil (estricto | normal | suelto) y monitor
.token-architect/ESTADO.md               Estado · Qué se hizo · Qué sigue · Decisiones
.token-architect/memoria/                voz.md metas.md bitacora.md aprendizajes.md
.token-architect/reportes/               entregas y revisiones (demo, evolución), cada una con su recibo.md
.token-architect/mediciones/tarea.md     la tarea fija de la prueba con y sin el sistema
.token-architect/env.example             vacío a propósito: no hay llaves
.token-architect/.gitignore              «*» (solo si VERSIONAR_INDICE = «no»): la carpeta queda fuera de git
.claude/agents/explorador.md podador.md  los subagentes del sistema
.claude/rules/trabajo.md                 reglas que se cargan solo al tocar .token-architect/** (paths:)
.claude/hooks/guardia.mjs guardia-reglas.json   copia de la guardia del plugin
.claude/settings.local.json              registra la guardia y niega leer .env; personal y fuera de git
CLAUDE.local.md | .claude/rules/token-architect.md | CLAUDE.md   solo el bloque de la regla (con tus REGLAS debajo), donde lo eligió la persona
.gitignore                               se le agregan .env, settings.local.json, CLAUDE.local.md y lo efímero de .token-architect/
```
`MAP.md`, `radiografia.json`, `buscar/`, `indice/`, `paquetes/`, `uso.jsonl`, `traspaso.md`, `salidas/`, `respaldos/` y
`cuarentena/` también viven en `.token-architect/`, pero los escriben las skills y los scripts, no la plantilla.

## Cada archivo
- **`.token-architect/CLAUDE.md`**: Claude lo lee cuando abre algo de `.token-architect/` (los `CLAUDE.md` de
  subcarpetas cargan bajo demanda), así que no se paga en cada sesión. Importa `@memoria/voz.md` y
  `@memoria/aprendizajes.md` (rutas relativas a esa carpeta). La bitácora y las metas **no** se importan.
- **La regla del mapa**: un bloque de 4 a 6 líneas entre `<!-- token-architect:inicio -->` y
  `<!-- token-architect:fin -->`, de 600 caracteres o menos, escrito como hechos («hay un mapa en…») y no como
  órdenes. Es lo único que se carga en cada sesión. Va en un solo archivo según `UBICACION_REGLA`; en un archivo que ya
  existe solo cambia lo que está entre las marcas. Sin esa regla Claude no usa el mapa.
- **Tus `REGLAS`**: van dentro del mismo bloque, debajo de la regla del mapa (hasta 8, de 200 caracteres cada una), y
  quedan también en `config.json` (`reglas`) para que `regla-del-mapa` no las pierda al rehacer el bloque. Así se
  cargan en cada sesión; en `.token-architect/CLAUDE.md` solo se cargarían al tocar esa carpeta. Si una nombra una ruta
  que existe («no tocar nada de `db/migraciones/` sin preguntarme»), además entra como permiso en
  `settings.local.json`: `ask` de `Edit` (o `deny` si dice «nunca»; `deny` de `Read` si dice «no abras»).
- **`config.json` y `permisos.json`**: los leen los scripts y los hooks del plugin. Sin `config.json` los hooks no
  hacen nada en ese proyecto; sin `permisos.json` todo trabaja en «estricto».
- **`.claude/agents/explorador.md`**: busca por la sesión principal con `model: haiku` y `effort: low` (los dos son
  campos del frontmatter de subagentes en la documentación de Claude Code). Según
  [sub-agents](https://code.claude.com/docs/en/sub-agents), el Explore integrado arranca sin `CLAUDE.md`, y un
  subagente propio como este sí lo carga (con `CLAUDE.local.md` y las reglas del proyecto), salvo que use
  `omitClaudeMd`. Aun así su prompt repite la ruta del mapa, las zonas calientes y NO ABRIR, para no depender de en qué
  archivo quedó la regla. Bash solo para correr los
  buscadores. `memory: project` (recuerda entre sesiones dentro de este proyecto).
- **`.claude/agents/podador.md`**: juez de solo lectura de cualquier cambio a archivos de instrucciones.
- **`.claude/rules/trabajo.md`**: con `paths: [".token-architect/**"]`; ahí viven los topes (mapa, buscadores,
  traspaso, regla) y el formato del recibo.
- **`.claude/settings.local.json`**: la capa personal de settings del proyecto (no va a git y se recarga en caliente).
  Registra la guardia, apaga el modo «saltarse permisos» y niega leer `.env`. Nunca `allow` amplios. `instalar.mjs`
  le suma los `ask` del perfil (en «estricto» y «normal», `rm` y `mv` preguntan). Las reglas `deny` de NO ABRIR las
  agrega después `regla-del-mapa`, con su diff.
- **`memoria/`**: `voz` (cómo te habla y cómo escribe lo que Claude lee), `metas` (qué se mide), `bitacora` (qué cambió
  y cómo le fue), `aprendizajes` (lo que ya sabemos, con evidencia).
- **`ESTADO.md`**: dónde va el sistema. El instalador le agrega una línea cada vez que corre.

## Respuestas
`.token-architect/respuestas.json` es un objeto JSON. Cada clave en MAYÚSCULAS rellena su `«CAMPO»`. Texto, número o
sí/no se pegan tal cual; una lista va como lista JSON (en un `.md` sale como renglones «- …», en un `.json` como
lista). `FECHA` la pone el instalador (hoy, fecha local). No lleva `mcpServers`.

```json
{
  "NOMBRE": "Lucía",
  "PROYECTO": "Horno",
  "NOMBRE_AGENTE": "el sistema de Horno",
  "IDIOMA": "español",
  "TRATO": "tú",
  "OBJETIVO": "Que Claude arranque sabiendo dónde está cada cosa y abra solo lo que la tarea necesita, sin que se me acabe el límite a media tarea.",
  "REGLAS": ["No tocar nada de db/migraciones/ sin preguntarme."],
  "PERFIL_PERMISOS": "normal",
  "UBICACION_REGLA": "CLAUDE.local.md",
  "ZONAS_CALIENTES": ["src/pedidos", "src/pagos", "web/pantallas"],
  "TAREA_DE_PRUEBA": "Explícame dónde se calcula el costo de envío y qué archivos tocaría para cambiarlo.",
  "LENGUAJE_BUSCADORES": "auto",
  "MONITOR": "no",
  "VERSIONAR_INDICE": "no",
  "INTERPRETE": "node",
  "ESCALA": "mediano",
  "TIPO_PROYECTO": "codigo",
  "NO_ABRIR": ["dist/", "vendor/", "logs/servidor.log"],
  "METRICA_PRINCIPAL": "tokens de entrada de mi tarea de prueba, mediana de 3 corridas",
  "FRECUENCIA": "una vez al mes o después de un cambio grande al proyecto",
  "PUNTO_DE_PARTIDA": "[FALTA: punto de partida; corre «mide con y sin el mapa»]",
  "PRIMERA_PIEZA": "la radiografía, el mapa y una búsqueda de prueba con el buscador donde"
}
```

Si en el plan sale como faltante un campo que no está en la tabla de
[entrevista.md](entrevista.md#de-respuesta-a-campo), la plantilla del plugin quedó a medias: no lo inventes, avísalo
como error del plugin.

## Qué hace el instalador con lo que ya existe
| Caso | Qué hace |
|---|---|
| El archivo no existe | Lo crea |
| Existe y es igual | Nada |
| Existe en `.token-architect/memoria/` o `.token-architect/reportes/` | **Nada, nunca.** Es de la persona |
| Archivo de la regla (`CLAUDE.local.md`, `CLAUDE.md`, `.claude/rules/token-architect.md`) | Cambia solo lo que está entre las marcas; si no las hay, agrega el bloque al final |
| Un `.json` que ya existe (`settings.local.json`, `config.json`, `permisos.json`) | Lo combina: suma listas y claves; lo tuyo que no choca se queda; en un valor simple distinto gana la entrevista |
| `.gitignore` o `env.example` | Agrega solo los renglones que faltan |
| `.token-architect/ESTADO.md` | Lo crea, o le agrega una línea en «Qué se hizo» |
| Cualquier otro distinto | Lo pisa |

Todo lo que cambia (pisar, bloque o combinar) deja copia antes en `.token-architect/respaldos/<fecha-hora>/`. Si tu
settings ya traía algo riesgoso (`bypassPermissions`, `dontAsk`, `disableAllHooks` o `allow` amplios), no lo borra:
lo dice como «Ojo:» en el plan.

Se niega si el destino es el plugin, `~`, `~/.claude`, la raíz del disco o una carpeta del sistema, si hay enlaces
simbólicos en el camino, si las respuestas traen algo que parece una llave, si un campo con formato fijo no cuadra,
si una zona caliente no existe en el proyecto, o (con `--si`) si falta un campo.

## Errores que tumban el sistema
Lo mismo que revisa el `revisor`:
1. `.token-architect/CLAUDE.md` de 200 líneas o más, o con un `«CAMPO»` sin rellenar.
2. Un `@memoria/…` que apunta a un archivo que no existe.
3. La regla del mapa fuera de sus marcas, de más de 600 caracteres, en dos lugares a la vez o con invisibles.
4. `settings.local.json` con `bypassPermissions`, `allow` amplios o sin negar `.env`; un hook en el `settings.json`
   compartido.
5. `config.json` o `permisos.json` que no son JSON válido, o un perfil que no es `estricto`, `normal` ni `suelto`.
6. `.token-architect/` dentro de git cuando se eligió no versionarlo.
7. Reglas que contradicen la entrevista (por ejemplo, de usted cuando pidió de tú, o un perfil distinto del elegido).
