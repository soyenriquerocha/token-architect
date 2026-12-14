<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# El motor de fondo

Tres piezas, todas en `scripts/` del plugin, todas en Node sin dependencias, ninguna con red ni con modelo. Solo
actúan en proyectos con `.token-architect/config.json` (lo deja `empezar`), así que en tus otros proyectos no hacen
nada aunque el plugin esté instalado.

## Qué corre y cuándo

| Momento | Pieza | Qué hace | Qué escribe |
|---|---|---|---|
| Al abrir, retomar, limpiar o compactar la sesión (SessionStart) | `inyectar-mapa.mjs` | Le pasa a Claude el mapa como hechos (hasta 8,000 caracteres, sin llaves ni invisibles), el submapa del paquete donde arrancaste, un aviso de una línea si hay traspaso y otro si el índice quedó viejo. Si quedó viejo, lanza el reindexado en el fondo. Devuelve los manifiestos a vigilar (`package.json`, `pnpm-workspace.yaml`, `pyproject.toml`, `go.mod`, `Cargo.toml`) | Nada (en un worktree nuevo, la copia de `.token-architect/`) |
| Tras cada Edit o Write de Claude (PostToolUse `Edit\|Write`, en segundo plano) | `reindexar.mjs --hook` | Pone al día la fila de ese archivo en `archivos.tsv` y sus símbolos en `simbolos.tsv` | `.token-architect/indice/` |
| Cuando cambia un manifiesto vigilado (FileChanged) | `reindexar.mjs --hook` | Lo mismo, para ese manifiesto | `.token-architect/indice/` |
| Cada 60 s, solo si encendiste el monitor | `vigilar.mjs` | Pregunta a git qué cambió fuera de Claude y reindexa eso. Calla salvo que cambien 50 archivos o más de golpe (un cambio de rama, un pull grande) | `.token-architect/indice/` |

## Por qué así

- **PostToolUse no ve lo que cambia por Bash o por otro programa.** Por eso hay dos respaldos: la revisión por fecha
  de modificación en cada SessionStart y, si lo quieres, el monitor.
- **FileChanged vigila rutas concretas, no carpetas enteras.** Vigilar miles de archivos ha congelado sesiones en
  versiones recientes de Claude Code; por eso solo van los manifiestos. El índice propio no se vigila: el reindexado
  lo reescribe y eso sería un bucle. Además el reindexado nunca toca nada dentro de `.token-architect/`.
- **Un hook en segundo plano no tiene tiempo límite.** El reindexado se pone el suyo (20 s) y un candado
  (`.token-architect/.candado`) para que dos ediciones seguidas no reindexen a la vez. Lo que no alcanzó queda en
  `indice/pendientes.txt` y lo toma la siguiente corrida. Un candado con más de 60 s se considera colgado y se
  reemplaza solo.
- **El mapa entra por `additionalContext`, no creando un CLAUDE.md.** Es lo que Claude Code lee de forma confiable al
  arrancar, y no toca tus archivos de instrucciones.
- **La raíz se toma del `cwd` del hook.** En un worktree, la variable del proyecto apunta al checkout principal; el
  `cwd` no.
- **El monitor corre con todos tus permisos y fuera del sandbox.** Por eso es opcional, nunca en «estricto», y lee tu
  perfil de `.token-architect/permisos.json` cada vuelta: si lo apagas ahí, se detiene en la siguiente.

## Worktrees

`git worktree add` no copia lo ignorado, así que un worktree nuevo llega sin `.token-architect/`. Al abrir la sesión
ahí, `inyectar-mapa.mjs` reconoce el worktree, copia del checkout principal la configuración, el mapa, los submapas,
el índice y los buscadores (nunca el candado ni la cola) y lanza el reindexado completo para que el índice refleje esa
rama. No hace falta ningún hook WorktreeCreate, y Token Architect nunca instala uno.

## Apagarlo en una corrida

`TOKEN_ARCHITECT_APAGADO=1` hace que las tres piezas no hagan nada. Lo usa la prueba antes/después para la variante
«sin el sistema». Para apagarlo del todo en un proyecto, desactiva el plugin o quita `.token-architect/config.json`
(el resto de la carpeta se queda).

## El bloque de hooks que espera esta skill

`estado.mjs` revisa que el `hooks.json` del plugin registre estas tres entradas además de la guardia. Si falta alguna,
este es el bloque. Cada entrada llama a `node` con la ruta del script y no a un `.cmd`: según la
[documentación de hooks](https://code.claude.com/docs/en/hooks), `node` más la ruta del script funciona en todas las
plataformas porque `node.exe` es un binario de verdad. El bloque va en forma shell (una sola cadena en `command`, sin
`args`), igual que el `hooks/hooks.json` del plugin; en esa forma, la misma página pide envolver cada
`${CLAUDE_PLUGIN_ROOT}` entre comillas dobles, porque la ruta puede tener espacios. Para hooks que usan una ruta así, la
documentación prefiere la forma exec (`command: "node"` y la ruta dentro de `args`), que no necesita comillas:

```json
{
  "SessionStart": [
    { "matcher": "startup|resume|clear|compact",
      "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/inyectar-mapa.mjs\"", "timeout": 10 }] }
  ],
  "PostToolUse": [
    { "matcher": "Edit|Write|MultiEdit|NotebookEdit",
      "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs\" --hook", "async": true }] }
  ],
  "FileChanged": [
    { "matcher": "package.json|pyproject.toml|go.mod|Cargo.toml|pnpm-workspace.yaml",
      "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/reindexar.mjs\" --hook", "timeout": 30 }] }
  ]
}
```

Y el monitor, dentro de `experimental.monitors` del manifiesto (sale solo y en silencio si no lo encendiste):

```json
{ "name": "token-architect-monitor", "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/vigilar.mjs\"",
  "description": "Pone al día el índice de Token Architect con lo que cambia fuera de Claude (opcional)." }
```

## Qué mira `estado.mjs`

| Campo | Qué significa | Si sale mal |
|---|---|---|
| `activo` | Hay `.token-architect/config.json` | Corre `empezar` |
| `hooks.eventos` | El plugin registra SessionStart, PostToolUse y FileChanged | Ver el bloque de arriba |
| `indice` | Hay `indice/archivos.tsv`; cuándo fue el último reindexado | Sin índice: `crear-buscadores` |
| `viejos` | Archivos con fecha posterior al índice | `reindexar.mjs --todo` |
| `cola` | Archivos que esperan en `pendientes.txt` | `reindexar.mjs --todo` |
| `candadoColgado` | Un reindexado murió a medias | Se reemplaza solo en la siguiente corrida |
| `mapa.caracteres` | Lo que mide `MAP.md` | Más de 8,000: submapas con `mapa-del-proyecto` |
| `traspaso` | Hay `.token-architect/traspaso.md` | Nada: SessionStart avisa en una línea |
