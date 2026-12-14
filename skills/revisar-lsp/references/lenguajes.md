<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Lenguajes con LSP oficial

El marketplace oficial de Claude Code trae plugins de inteligencia de código para 13 lenguajes. El plugin solo dice
qué comando arranca el servidor; el binario lo instala la persona. Si falta, la pestaña Errors de `/plugin` avisa
que no está en el PATH.

| Lenguaje | Plugin | Binario que se revisa | Cómo se instala (con tu «sí») |
|---|---|---|---|
| TypeScript y JavaScript | `typescript-lsp` | `typescript-language-server` | `npm install -g typescript-language-server typescript` |
| Python | `pyright-lsp` | `pyright-langserver` (del paquete `pyright`) | README del plugin |
| C y C++ | `clangd-lsp` | `clangd` | README del plugin |
| C# | `csharp-lsp` | `csharp-ls` | README del plugin |
| Go | `gopls-lsp` | `gopls` (se instala con `go install`) | README del plugin |
| Java | `jdtls-lsp` | `jdtls` | README del plugin |
| Kotlin | `kotlin-lsp` | `kotlin-lsp` | README del plugin |
| Liquid | `liquid-lsp` (lo mantiene Shopify) | `shopify` | README del plugin |
| Lua | `lua-lsp` | `lua-language-server` | README del plugin |
| PHP | `php-lsp` | `intelephense` | README del plugin |
| Ruby | `ruby-lsp` | `ruby-lsp` | README del plugin |
| Rust | `rust-analyzer-lsp` | `rust-analyzer` (componente de rustup) | README del plugin |
| Swift | `swift-lsp` | `sourcekit-lsp` | README del plugin |

Fuente: la página oficial de plugins de inteligencia de código de Claude Code
(https://code.claude.com/docs/en/plugins/code-intelligence). Esa página solo publica el comando de TypeScript; para
los demás manda al README de cada plugin en `anthropics/claude-plugins-official`. Ábrelo y copia de ahí el comando
exacto: no lo inventes. Después de instalar el binario, revisa que esté en el PATH (`which <binario>`), instala el
plugin desde `/plugin` (marketplace oficial) y abre una sesión nueva. Si no aparecen diagnósticos, la pestaña Errors de
`/plugin` dice `Executable not found in $PATH` con el binario que falta.

## Estados que reporta el script

| Estado | Qué significa | Qué haces |
|---|---|---|
| `listo` | el binario está en el PATH | nada: Claude Code te ofrece el plugin al editar un archivo de ese lenguaje |
| `falta-binario` | hay plugin oficial pero falta el binario | propones el comando (el de la tabla o el del README del plugin) y esperas «sí» |
| `revisar` | hay plugin oficial; el nombre del binario no está en la tabla | instalar el plugin y mirar la pestaña Errors |
| `sin-plugin` | no hay plugin oficial | el buscador `simbolo` cubre ese lenguaje |

## `.lsp.json` de ejemplo (sin plugin oficial)
Solo muestra el formato ([referencia de `lspServers`](https://code.claude.com/docs/en/plugins-reference#lspservers)): cada servidor necesita `command` y `extensionToLanguage`, y una clave desconocida hace
que el plugin no cargue. El comando no se inventa: la persona lo copia de la documentación oficial de su servidor.
Queda en `.token-architect/sugerencias/` como idea; copiarlo a un plugin propio es decisión de la persona.

```json
{
  "<lenguaje>-ejemplo": { "command": "<comando-del-servidor>", "extensionToLanguage": { ".<extensión>": "<lenguaje>" } }
}
```

## Límites
- La herramienta LSP no arranca en sesiones en la nube.
- Las reglas `Read(...)` de NO ABRIR también la cubren.
- La documentación no publica cuántos tokens ahorra: la prueba `antes-y-despues` trata «LSP activo» y «LSP apagado»
  como variables aparte.
