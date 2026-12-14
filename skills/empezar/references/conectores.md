<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Conectores y llaves

Token Architect **no usa conectores ni llaves**. Todo corre en tu máquina y hace 0 llamadas a la API: los scripts leen
tus archivos, escriben en `.token-architect/` y no abren red. Por eso `env.example` queda vacío y `respuestas.json` no
lleva `mcpServers`. Un conector (servidor MCP: un programa que le da a Claude herramientas de otro servicio) además
suma a lo que se carga en cada sesión (con la búsqueda diferida, sobre todo los nombres de sus herramientas); para
este trabajo no hace falta.

## Lo que el sistema lee o recomienda (todo de Claude Code, todo local)
| Nombre | Qué lee o hace | ¿Escribe? | Tipo | URL oficial | Variable | De dónde sale la llave |
|---|---|---|---|---|---|---|
| Hooks de Claude Code (SessionStart, PostToolUse, FileChanged) | Reciben `cwd`, `session_id` y `transcript_path`; SessionStart le pasa a Claude el mapa corto (hasta 10,000 caracteres) | Solo en `.token-architect/` | local, comando en el `hooks.json` del plugin | https://code.claude.com/docs/en/hooks | ninguna | No usa llave |
| Transcripts locales de tus sesiones (JSONL) | Solo los campos de uso de tokens y los nombres de herramienta, para `antes-y-despues` y `rastro-de-lecturas`; nunca el contenido | No | archivo local | https://code.claude.com/docs/en/hooks | ninguna | No usa llave |
| Status line de Claude Code (opcional) | El uso de contexto y el costo estimado de la sesión | No | local, comando | https://code.claude.com/docs/en/statusline | ninguna | No usa llave |
| `/usage`, `/context` y `claude plugin details` | Uso real y cuánto pesa cada plugin, skill y MCP antes del primer mensaje; tú los corres y pegas el resultado | No | comando de Claude Code | https://code.claude.com/docs/en/costs · https://code.claude.com/docs/en/plugins/measure | ninguna | No usa llave |
| Plugins oficiales de inteligencia de código (LSP) | Ir a la definición, ver referencias y símbolos sin leer archivos enteros | No | plugin del marketplace oficial más un binario local | https://code.claude.com/docs/en/plugins/code-intelligence | ninguna | No usa llave; el binario lo instalas tú con «sí» |
| OpenTelemetry de Claude Code (opcional) | Tokens por tipo con el exportador de consola | No | local, variables de entorno | https://code.claude.com/docs/en/monitoring-usage | `CLAUDE_CODE_ENABLE_TELEMETRY=1` (no es llave) | No usa llave; nunca se activan las opciones que registran contenido |

## Herramientas que se mencionan pero no se instalan solas
- **Universal Ctags**: si ya lo tienes, el buscador `simbolo` lo usa como programa aparte; no se empaqueta.
- **ccusage** con `--offline`: para verificar por tu cuenta lo que diga `antes-y-despues` leyendo tus registros
  locales.
Las dos son opcionales y cualquier instalación espera tu «sí».

## Lo que no se usa, y por qué
- **El conteo exacto de tokens por API**: es exacto, pero manda tu texto a Anthropic. Aquí se estima en local y se
  dice «estimado».
- **Embeddings en la nube** (servicios que convierten tu código en números para buscar por parecido): sacan tu código
  de la máquina. La guardia lo niega.
- **Servicios de grafos o índices alojados**: mismo motivo; además, una interfaz o un dashboard no ayudan a Claude.
- **Un MCP de GitHub**: tu proyecto ya está en disco.

## Si la persona quiere conectar algo de todos modos
Dile que este sistema no lo necesita y que un MCP nuevo suma a lo que se carga en cada sesión. Si insiste, que lo conecte ella fuera de
Token Architect, con su llave en `.env` (nunca en el chat), y que `arranque-ligero` le dirá cuánto pesa.

## Si la persona pega una llave en el chat
No la repitas. Dile que la cambie en su servicio hoy mismo, que la nueva va solo en `.env`, y sigue sin usarla.
