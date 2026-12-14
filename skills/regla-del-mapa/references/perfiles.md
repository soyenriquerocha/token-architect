<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Perfiles, permisos y el texto de la regla

## Qué hace cada perfil

| Cambio | estricto | normal (recomendado) | suelto |
|---|---|---|---|
| Regla en `CLAUDE.local.md` o `.claude/rules/token-architect.md` | diff y «sí» | se aplica con el «sí» del plan | se aplica con el «sí» del plan |
| Regla en `CLAUDE.md` (compartido) | diff y «sí» | diff y «sí» | diff y «sí» |
| Deny de secretos (`Read(./.env)`, `Read(./.env.*)`, `Read(./secrets/**)`) en `settings.local.json` | diff y «sí» | diff y «sí» | se aplica |
| Deny de NO ABRIR en `settings.local.json` | no se propone | diff y «sí» | se aplica |
| Ask nativo para `rm` y `mv` (`Bash(rm:*)`, `Bash(mv:*)`) | diff y «sí» | diff y «sí» | no se pone |
| Bloque del mapa en `.claude/agents/explorador.md` | diff y «sí» | se aplica con el «sí» del plan | se aplica con el «sí» del plan |

En todos los casos el script escribe solo con `--si`; «se aplica» quiere decir que la skill no hace una pregunta
aparte para eso. Con el perfil «suelto», `empezar` recomienda activar `/sandbox`.

## Por qué así
- Los hooks del plugin vigilan toda la sesión en cada proyecto donde está activo. Por eso el perfil no vive en la
  guardia (preguntaría por cada edición de tu propio código) sino en dos lugares del proyecto: los scripts y los
  permisos nativos de `.claude/settings.local.json`, que es personal, queda fuera de git y se recarga en caliente.
- El `CLAUDE.md` del proyecto se comparte con tu equipo por git; `CLAUDE.local.md` es solo tuyo. Por eso la regla va
  ahí por defecto.
- Un hook o un permiso en `.claude/settings.json` lo ejecuta cualquiera que clone el repo. Token Architect nunca
  escribe ahí.

## Reglas deny que se pueden listar
Una carpeta de NO ABRIR se vuelve `Read(./carpeta/**/*)`: así Claude todavía puede ver qué archivos hay, pero no
abrirlos. Un archivo se vuelve `Read(./ruta/archivo)` y un patrón `Read(./carpeta/*.ext)`. Lo marcado «leer por
rango» no se vuelve deny, porque bloquearía también la lectura de un pedazo. Ojo: un `grep -r` o un script por Bash
no respetan estas reglas; por eso los buscadores aplican la lista por su cuenta.

`Read(./.env.*)` también tapa `.env.example`; si la persona lo necesita, que lo abra ella o quite esa línea.

## El texto de la regla (ejemplo con Node y perfil normal)

```text
<!-- token-architect:inicio -->
Este proyecto tiene mapa en `.token-architect/MAP.md`: zonas, temas y qué no abrir.
Antes de una búsqueda amplia se corre `node .token-architect/buscar/donde.mjs <tema>`; devuelve archivo:línea.
Para una frase exacta está `node .token-architect/buscar/texto.mjs <frase>`.
Definiciones: herramienta LSP si está lista.
Lo marcado NO ABRIR en el mapa se lee por rango o no se lee.
Perfil de permisos de Token Architect: normal.
<!-- token-architect:fin -->
```

Máximo 6 líneas y 600 caracteres (criterio propio: unas seis líneas de 80 caracteres; lo que va en CLAUDE.md se
paga en cada sesión). Va como hechos y no como órdenes: lo que se inyecta en el contexto conviene redactarlo así para
no activar las defensas contra inyección. Con Python, los comandos cambian a `python3 -I …/donde.py` (o `py -I` en
Windows).
