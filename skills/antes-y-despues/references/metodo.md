<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# El método de la prueba antes/después

## Contenido
1. [Por qué así](#por-qué-así)
2. [Las variantes](#las-variantes)
3. [Qué mide cada columna](#qué-mide-cada-columna)
4. [Cómo leer el veredicto](#cómo-leer-el-veredicto)
5. [Sin git, en Windows y con suscripción](#sin-git-en-windows-y-con-suscripción)
6. [Lo que no se puede concluir](#lo-que-no-se-puede-concluir)

## Por qué así

- **La misma tarea, varias veces.** Una corrida sola dice poco: Claude no hace siempre el mismo camino. Con 3 por
  variante ya se ve la mediana (el valor del centro) y el peor caso. El tope de 5 es criterio propio: cada corrida de
  más gasta tokens y, con una tarea chica y fija, se espera que mueva poco la lectura.
- **Tarea de solo lectura.** «Explícame dónde se calcula X y qué archivos tocaría» obliga a buscar y no cambia nada.
  Así las corridas no se estorban entre sí y se pueden repetir.
- **Modo plan y salida JSON.** `--permission-mode plan` arranca la corrida en modo plan, el modo de Claude Code para
  explorar y planear antes de cambiar algo; aun así, la tarea es de solo lectura. `--output-format json` devuelve el
  `session_id` (para encontrar el transcript) y `total_cost_usd`, el costo que estima Claude Code del lado del cliente
  (puede no coincidir con tu factura). Opciones de la referencia oficial de la CLI y de la página de `claude -p`.
- **Registros locales, no la API de conteo.** Contar tokens con la API mandaría el texto a Anthropic. Los transcripts
  que Claude Code guarda en tu máquina ya traen el uso de cada respuesta.
- **Costo, no solo llamadas.** Hay sistemas que bajan las llamadas a herramientas y aun así suben el costo, porque lo
  que devuelven es largo y se relee en cada turno. Por eso la tabla trae las dos cosas.

## Las variantes

| Variante | Dónde corre | Qué cambia |
|---|---|---|
| `sin` | Un worktree de git junto al proyecto (`<proyecto>-sin-mapa`) | No existen `.token-architect/` ni `CLAUDE.local.md` (git no copia lo ignorado) y `TOKEN_ARCHITECT_APAGADO=1` calla los hooks del plugin |
| `con` | El proyecto normal | Mapa, buscadores, regla y hooks activos |
| `con-sin-lsp` (opcional, `--lsp`) | El proyecto normal | Igual que `con`, pero con `--disallowedTools LSP`, para separar lo que aporta el plugin de inteligencia de código |

Si la regla del mapa vive en el `CLAUDE.md` versionado o en `.claude/rules/token-architect.md`, viaja al worktree:
quítala ahí antes de correr la variante `sin` (el script avisa).

## Qué mide cada columna

| Medida | De dónde sale |
|---|---|
| Tokens de entrada (nuevos + caché) | Suma, una vez por respuesta, de `input_tokens`, `cache_creation_input_tokens` y `cache_read_input_tokens` del transcript. Es la métrica principal: lo que Claude leyó |
| Nuevos / escritos en caché / leídos de caché | Las tres partes por separado: leer de caché cuesta mucho menos que leer nuevo |
| Tokens de salida | `output_tokens` |
| Costo que reporta Claude Code | `total_cost_usd` del resultado de `claude -p`. Es su estimación; si no está, `[FALTA]` |
| Llamadas a herramientas | Cada `tool_use` distinto del transcript |
| Búsquedas antes de la primera edición | Grep, Glob, LSP y comandos de búsqueda por Bash (`grep`, `rg`, `find`, `ls`, `tree`, los buscadores propios) antes del primer Edit o Write; en una tarea de solo lectura, en toda la corrida |

Si una misma respuesta de Claude aparece repetida en el transcript, el script cuenta su uso una sola vez para no
sumarla dos veces. La «huella» de la tarea es un resumen del primer mensaje: sirve para comprobar que todas las corridas fueron la
misma tarea sin copiar su texto al reporte.

## Cómo leer el veredicto

- **«Hasta la peor corrida con el sistema leyó menos que la mejor sin él»:** ahorro claro en esta tarea. El porcentaje
  es el de las medianas.
- **«Con el sistema se leyó más, incluso en su mejor corrida»:** el sistema estorba en esta tarea. Lo más común: el
  mapa o los buscadores devuelven demasiado. Revisa con `rastro-de-lecturas` y ajusta con `evolucionar`.
- **«La diferencia no es clara»:** los rangos de las dos variantes se enciman. No se puede afirmar un ahorro. Se puede
  repetir con 5 corridas o con otra tarea, pero nunca reportar solo la corrida que convenga.

## Sin git, en Windows y con suscripción

- **Sin git:** no hay worktree. La variante `sin` queda como `[FALTA: …]`; la persona puede copiar la carpeta sin
  `.token-architect/` ni `CLAUDE.local.md` y correr ahí la tarea con `TOKEN_ARCHITECT_APAGADO=1`.
- **Windows:** los comandos del plan usan comillas de shell POSIX. En Git Bash funcionan tal cual; en PowerShell, la
  variable se pone antes con `$env:TOKEN_ARCHITECT_APAGADO = "1"` y la tarea va entre comillas dobles.
- **Con suscripción:** los términos de uso piden que Claude no se automatice con tu cuenta. Por eso las corridas son
  pocas, a mano y aprobadas una por una. Con llave de API, el costo aparece en tu consola.

## Lo que no se puede concluir

- Que el ahorro será igual en otro proyecto, con otra tarea, otro modelo u otra versión de Claude Code.
- Que menos llamadas significan menos costo.
- Un «x veces menos» a partir de una sola corrida.
- Nada sobre la calidad de la respuesta: esta prueba mide lo que Claude leyó, no si respondió bien. Revisa a mano que
  las respuestas de las dos variantes sean igual de útiles.
