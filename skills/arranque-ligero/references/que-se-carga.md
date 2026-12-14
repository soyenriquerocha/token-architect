<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Qué se paga antes del primer mensaje

| Fuente | Cuándo se carga | Umbral o dato oficial | Qué hacer si pesa |
|---|---|---|---|
| `CLAUDE.md` de la carpeta y de las carpetas padre | siempre, al arrancar | meta: menos de 200 líneas; Claude Code avisa desde 40,000 caracteres por archivo | mudar bloques (abajo) |
| Lo que traen sus `@imports` | junto con el archivo que importa | no ahorran: ordenan, pero se cargan igual | si es para una zona, regla con `paths:`; si es para consultar a veces, una ruta en prosa que Claude abre cuando la necesita |
| `.claude/CLAUDE.md` y `CLAUDE.local.md` | siempre | igual que CLAUDE.md | igual |
| `~/.claude/CLAUDE.md` (tu usuario) | siempre, en todos tus proyectos | igual | lo que solo sirve aquí, pásalo al proyecto |
| `MEMORY.md` de la memoria automática | siempre | entran 200 líneas o 25 KB; lo de abajo no se carga | compactar o mover lo viejo a otro archivo |
| `.claude/rules/*.md` sin `paths:` | siempre | — | agregar `paths:` si la regla es de una zona |
| `description` + `when_to_use` de cada skill | siempre (nombre y descripción) | se cortan juntos a 1,536 caracteres | acortar, o `disable-model-invocation: true` si solo se usa con comando |
| Servidores de `.mcp.json` | los nombres siempre; las definiciones completas solo si la búsqueda diferida está apagada o cuando Claude las pide ([MCP](https://code.claude.com/docs/en/mcp#scale-with-mcp-tool-search)) | — | apagar con `/mcp` los que el proyecto no usa; preferir skills con scripts |
| Hooks que inyectan texto al mandar un mensaje (por ejemplo `UserPromptSubmit`) | si el hook inyecta texto, entra a la conversación junto a cada mensaje ([hooks](https://code.claude.com/docs/en/hooks)) | — | revisa qué inyecta y que sea corto |

## A dónde se muda cada bloque del CLAUDE.md

| Etiqueta | Cómo la detecta el script | Destino | Por qué ahorra |
|---|---|---|---|
| `procedimiento` | 8 o más renglones seguidos numerados o de comandos | `.claude/skills/<nombre>/SKILL.md` con `disable-model-invocation: true`; en el CLAUDE.md queda una línea que la nombra | una skill así no se carga hasta que la llamas |
| `zona` | 3 o más rutas y la mitad o más bajo la misma carpeta | `.claude/rules/<zona>.md` con `paths: ["zona/**"]` | se carga solo cuando Claude toca esa carpeta |
| `arbol` | 6 o más renglones de dibujo de árbol o de rutas terminadas en `/` | fuera (queda en el respaldo) | Claude ve las carpetas con una búsqueda; el árbol escrito además se desactualiza |
| `lecciones` | encabezado de lecciones o errores con viñetas de más de 15 palabras | reescribir en viñetas cortas (lo hace la persona) | una lección se dice en una línea; solo van las que ya fallaron más de una vez |
| `queda` | todo lo demás | se queda | comandos exactos, decisiones y convenciones que Claude no deduce del código |

Los cortes (8 renglones, 3 rutas, 6 renglones, 15 palabras) son criterio propio y se ajustan con la persona.

## Lo que el script no hace
- No sigue `@imports` más allá de 5 niveles (evita ciclos; más hondo casi no hay imports reales).
- No lee `env`, `headers` ni llaves de `.mcp.json`: solo el nombre y el tipo de cada servidor.
- No escribe hooks ni toca `.claude/settings.json`.
