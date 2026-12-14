# Cambios

Todo cambio que notes va aquí, en español y en palabras simples. Formato:
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/), versiones [semver](https://semver.org/lang/es/).

## [Sin publicar]

## [1.0.0] · 2026-12-14

### Agregado
- `empezar`: revisa tu proyecto sin abrir archivos, te entrevista (perfil de permisos, dónde va la regla, zonas que más
  tocas y una tarea de prueba) y arma el sistema en `.token-architect/`. Primero te muestra el plan y escribe solo con
  tu «sí»; nunca pisa tu `CLAUDE.md`, tu `CLAUDE.local.md` ni tus settings.
- `evolucionar`: junta la bitácora, las consultas a los buscadores, el rastro de lecturas y la última medición, y te
  propone temas nuevos para el mapa y ajustes a NO ABRIR y a la regla. Aplica con tu «sí».
- `exportar`: copia las skills a tu proyecto para usarlas sin el plugin y te avisa que el motor en el fondo no corre
  sin él.
- `radiografia`: encuentra lo que hace que Claude lea de más (archivos gigantes, logs, binarios, código generado,
  `SKILL.md` repetidos, invisibles) con tokens estimados como rango, y decide la escala del sistema.
- `arranque-ligero`: mide lo que pagas antes del primer mensaje (CLAUDE.md, imports, memoria, reglas, skills y MCP) y
  te propone a dónde mudar cada bloque, con diff y respaldo. Solo corre cuando tú la llamas.
- `mapa-del-proyecto`: escribe `.token-architect/MAP.md` con «Empieza por aquí», tema → carpeta y la lista NO ABRIR,
  bajo un tope de caracteres y con submapas por paquete en monorepos.
- `crear-buscadores`: detecta qué intérprete corre de verdad y genera buscadores en Node o Python (`donde`, `simbolo`,
  `texto`) que devuelven a lo mucho 8 resultados con `archivo:línea`, sin red y sin dependencias.
- `revisar-lsp`: revisa si tu lenguaje tiene plugin oficial de servidor de lenguaje y si el binario está; si falta, te
  da el comando y espera tu «sí».
- `regla-del-mapa`: escribe la regla corta que hace que Claude use el mapa, en `CLAUDE.local.md` por defecto, y según
  tu perfil las reglas de permisos en `.claude/settings.local.json`. Solo corre cuando tú la llamas.
- `indice-al-dia`: revisa y explica el motor en el fondo (SessionStart inyecta el mapa, PostToolUse reindexa lo que
  Claude edita, FileChanged vigila los manifiestos), sin llamar al modelo. `TOKEN_ARCHITECT_APAGADO=1` lo calla en una
  sesión; la guardia sigue activa.
- `salida-corta`: corre comandos ruidosos, guarda la salida completa en disco y le pasa a Claude solo errores, stack
  traces y la cola, diciendo siempre que recortó.
- `carpeta-de-documentos`: para carpetas de PDF, Word y Excel, mapea páginas, títulos, hojas y encabezados sin abrir
  todo, y lee una hoja o un rango de filas cuando hace falta.
- `cerrar-sesion`: escribe `.token-architect/traspaso.md` para que hagas `/clear` y la sesión siguiente empiece sin
  releer el proyecto.
- `antes-y-despues`: arma la prueba con tu tarea, con y sin el sistema, 3 corridas por variante que apruebas una por
  una, y reporta mediana y peor caso desde tus sesiones locales.
- `rastro-de-lecturas`: revisa tus sesiones locales y dice qué abrió y releyó Claude, si consultó el mapa y qué
  ajustar, sin imprimir contenido.
- Subagentes: `explorador` (busca por ti y regresa rutas y líneas), `cartografo` (primer escaneo en su propia ventana)
  y `podador` (juez aparte de cualquier cambio a tus archivos de instrucciones), más el `revisor` de la serie.
- La guardia: pide tu aprobación para editar `CLAUDE.md`, `AGENTS.md`, el settings compartido, hooks, MCP o LSP;
  borrar carpetas o descartar cambios; instalar global; `git push`; `claude -p`, y programar tareas. Niega siempre
  subir tu código a servicios de modelos, vectores o pegado, buscadores con red, secretos o invisibles en el mapa o en
  tus instrucciones, apagar hooks o permisos, hooks de worktree y Claude en bucle. Se niega si Claude corre sin
  supervisión.
