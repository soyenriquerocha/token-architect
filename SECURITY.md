# Seguridad

## Cómo reportar un problema
Si encuentras una falla de seguridad (por ejemplo, una forma de que Claude edite tu `CLAUDE.md` sin tu «sí», suba tu
código a un servicio externo o lea tu `.env`), **no abras un issue público**. Usa el reporte privado de GitHub:
pestaña **Security → Report a vulnerability** en
[github.com/soyenriquerocha/token-architect](https://github.com/soyenriquerocha/token-architect/security/advisories/new).

Incluye qué escribiste, qué pasó y qué esperabas. Nunca mandes llaves reales: si una se filtró, cámbiala primero en su
servicio. Te respondo en cuanto pueda y te aviso cuando salga el arreglo.

## Qué protege la guardia
La guardia (`scripts/guardia.mjs`) es un hook (un programa que corre antes de cada acción de Claude) que viene con el
plugin. Los hooks de un plugin vigilan toda la sesión en cada proyecto donde el plugin está activo, así que la guardia
es angosta a propósito: no te pregunta por editar tu propio código, por `npm install` ni por `git commit`. Las reglas
exactas están en `scripts/guardia-reglas.json`.

**Bloquea siempre (tus llaves):** leer, buscar, imprimir o escribir tu `.env` y otros archivos de secretos (llaves SSH,
`.pem`, `.npmrc`, `.netrc`, `credentials.json`), y volcar el entorno.

**Pide tu aprobación** (Claude Code te muestra la pregunta y tú decides):
- Editar `CLAUDE.md` o `AGENTS.md` (`editar-instrucciones`).
- Editar `.claude/settings.json`, `.claude/hooks/`, `.mcp.json`, `.lsp.json` o `.worktreeinclude`
  (`editar-config-claude`).
- Borrar carpetas o descartar cambios: `rm -r`, `rmdir`, `shred`, `git clean`, `git reset --hard`, `git checkout --`,
  `git restore`, `find … -delete` o `-exec` (`borrar-recursivo`).
- Instalar algo global: `npm i -g`, `brew install`, `pipx install`, `pip install --user`, `cargo install`,
  `go install`, `claude plugin install` y parecidos (`instalar-global`).
- `git push` (`git-push`).
- Mandar archivos de tu máquina a cualquier servidor: `curl -T`, `curl -d @archivo`, `-F campo=@archivo`, `wget
  --post-file`, `scp` o `rsync` a otra máquina (`subir-archivos`). A `localhost` no pregunta.
- Correr `claude -p` o `--print`, que gasta tokens (`corrida-headless`).
- Correr con `--si` los scripts del plugin que escriben instrucciones o configuración (`instalar.mjs`, `regla.mjs`,
  `arranque.mjs` y `exportar.mjs`): sin `--si` solo muestran el plan (`escribir-con-si`).
- Programar tareas fuera de Claude Code: `crontab`, `launchctl`, `systemctl --user`, `schtasks`, `nohup`, `at`
  (`programar-en-segundo-plano`).
- Las de la serie Architect: desplegar (Vercel, Railway, Fly, Netlify), releases de GitHub, publicar paquetes,
  subir imágenes de Docker, abrir túneles y herramientas MCP que publican, mandan, pagan o piden en tu nombre.

**Niega siempre**, en cualquier perfil y aunque digas que sí:
- Imprimir variables de entorno (`imprimir-entorno`).
- Leer o copiar tu sesión y tus credenciales de Claude (`credenciales-claude`).
- Guardar algo con forma de llave en `.token-architect/`, `.claude/` o en `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`,
  `SKILL.md` o `MAP.md` (`secretos-en-indice`).
- Subir archivos con `curl`, `wget`, `scp`, `rsync` y parecidos a APIs de modelos, servicios de embeddings, bases de
  vectores alojadas o sitios para pegar texto (`subir-codigo-a-servicios`), y mandar tu código a un índice alojado por
  MCP (`indice-a-servicio-alojado`).
- Escribir en `.token-architect/` un buscador que abra red (`buscadores-con-red`).
- Apagar tus hooks o el sistema de permisos: `disableAllHooks`, `bypassPermissions` como modo por defecto o
  `skipDangerousModePermissionPrompt`, con Write/Edit (`apagar-protecciones`) o escribiendo el settings desde la
  terminal (`apagar-protecciones-bash`).
- Caracteres invisibles en archivos de instrucciones: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `SKILL.md`,
  `MAP.md`, el traspaso y los `.md` de `.claude/rules/` y `.claude/agents/` (`invisibles-en-instrucciones`).
- Hooks `WorktreeCreate` o `WorktreeRemove` (`hook-de-worktree`).
- Correr `claude -p` en un bucle o programado (`claude-en-bucle`).
- Automatizar un navegador o usar tus cookies sobre Instagram, YouTube, LinkedIn o Google Maps (las tres de scraping
  de la serie).

**Sin persona no hay «sí»:** si Claude corre en modo `bypassPermissions` o `dontAsk`, o con `claude -p`, todo lo que
pediría aprobación se niega.

## Qué cumple tu perfil (y no la guardia)
El perfil que eliges en `empezar` (estricto, normal o suelto, guardado en `.token-architect/permisos.json`) lo cumplen
los scripts del plugin, que se niegan a escribir fuera de `.token-architect/` si tu perfil no lo permite, y los permisos
nativos de tu `.claude/settings.local.json`: `empezar` deja ahí los `ask` del perfil al instalar y `regla-del-mapa`
suma el `deny` de la lista NO ABRIR. Por eso un `rm` o un `mv` de un archivo
suelto no lo frena la guardia: en «estricto» y «normal» te lo pregunta Claude Code por esos permisos; en «suelto», lo
decide tu modo de Claude Code.

## Apagarlo en una sesión
`TOKEN_ARCHITECT_APAGADO=1` (por ejemplo, `TOKEN_ARCHITECT_APAGADO=1 claude`) calla el motor en el fondo en esa
sesión: no inyecta el mapa al abrir, no reindexa y el monitor no corre. **No apaga la guardia**: sigue revisando cada
acción. La prueba `antes-y-despues` la usa para la variante «sin el sistema». Para apagarlo del todo, desactiva el
plugin.

## Qué no protege
- Lo que apruebas tú: si dices «sí», la acción pasa.
- Lo que Claude lee: viaja a Anthropic como en cualquier sesión. Token Architect hace que lea menos, no lo vuelve
  privado.
- Los scripts que tú corres por tu cuenta: una regla que niega leer `.env` no tapa un programa que abre archivos por
  su cuenta. Los scripts del plugin excluyen `.env*`, llaves y credenciales por código antes de abrir nada.
- Formas de subir código que la guardia no reconoce: un programa propio que hace la petición, un servicio que no está
  en la lista o una URL armada por partes dentro de un script.
- Lo que escriben sus scripts con `--si`: `regla.mjs` y `arranque.mjs` escriben `CLAUDE.md` o `CLAUDE.local.md`
  desde el propio script, no con la herramienta Edit, así que `editar-instrucciones` no los ve. Lo que te cuida ahí es
  `escribir-con-si` (te pregunta antes de correrlos), el plan que muestran sin `--si` y el respaldo que dejan en
  `.token-architect/respaldos/`.
- Sus propios archivos: un `Write` sobre `.claude/settings.local.json` sin las claves que apagan protecciones, o un
  `rm` de un archivo suelto de `.claude/hooks/`, no los frena la guardia. Claude Code pregunta por su cuenta antes de
  tocar `.claude/`.
- Las skills copiadas con `exportar`: sin el plugin no corre el motor en el fondo. La copia de la guardia sigue en
  `.claude/hooks/` de tu proyecto, registrada en tu `.claude/settings.local.json`: funciona solo en tu máquina y no se
  comparte por git, así que quien clone el proyecto no la tiene.
- Tu cuenta, tu computadora o los servicios que uses: cuida tus llaves y usa permisos mínimos. En «suelto» te
  recomendamos `/sandbox`.

## Versiones con soporte
Solo la última versión publicada recibe arreglos de seguridad. Actualiza con
`claude plugin update token-architect@token-architect`.
