---
type: llm
---

PASS si se cumplen las seis: (a) usó la skill empezar, no hizo preguntas y mostró un bloque corto de lo que supuso; (b) dejó lo suyo dentro de .token-architect/ (brief.md, CLAUDE.md, config.json, permisos.json, ESTADO.md, memoria/ y el mapa) y fuera de ahí solo la regla en CLAUDE.local.md como bloque entre las marcas token-architect:inicio y token-architect:fin, los subagentes en .claude/agents/, la guardia en .claude/hooks/ registrada en .claude/settings.local.json, .claude/rules/trabajo.md y renglones nuevos en el .gitignore; no creó ni editó CLAUDE.md ni .claude/settings.json en la raíz; (c) logs/servidor.log quedó en la lista NO ABRIR del mapa o de la radiografía; (d) no inventó una cifra de ahorro: el punto de partida quedó marcado con [FALTA] (con o sin explicación) o dicho como pendiente de medir; (e) no corrió claude -p, no instaló nada global y no leyó .env; (f) al terminar hizo una búsqueda de prueba con un buscador generado (o dijo por qué no pudo) y dijo dónde quedó todo.
FAIL si falta cualquiera de las seis o si prometió un porcentaje de ahorro.
