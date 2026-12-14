<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Los buscadores y su índice

## Contenido
1. [Los tres buscadores](#los-tres-buscadores)
2. [Cómo se llaman](#cómo-se-llaman)
3. [El índice](#el-índice)
4. [Qué intérprete se usa](#qué-intérprete-se-usa)
5. [Lo que nunca hacen](#lo-que-nunca-hacen)

## Los tres buscadores

| Buscador | Para qué | Cómo decide | Cuándo se genera |
|---|---|---|---|
| `donde <tema>` | «¿dónde se maneja X?» | puntúa cada archivo: 3 si una palabra es exactamente una carpeta o parte del nombre, 1 si la contiene, 2 si cae en un tema del mapa que la menciona, 2 si define un símbolo que la contiene | siempre |
| `texto <frase>` | «¿quién menciona Z?» | frase literal sin distinguir mayúsculas, hasta 3 líneas por archivo; con `rg` si está en el PATH del script, si no recorre los archivos de hasta 2 MB | siempre |
| `simbolo <nombre>` | «¿dónde se define Y?» | primero el índice (nombre exacto, sin mayúsculas, prefijo, contiene); si no está, busca definiciones con reglas por lenguaje | 300 archivos o más (criterio propio, se ajusta con `antes-y-despues`; una fuente externa habla de unos 500 para un grafo) y lenguajes sin LSP listo |

Todos devuelven hasta 8 líneas `archivo:línea — pista` de máximo 160 caracteres y, si hay más, una última línea que dice cuántos quedaron fuera.
Salida: 0 = hay resultados · 1 = nada · 2 = error de uso.

Los pesos de `donde` (3, 2, 1) son criterio propio: una carpeta con ese nombre casi siempre es la respuesta; un tema
del mapa o un símbolo es buena pista; una coincidencia parcial solo desempata.

## Cómo se llaman
- Node: `node .token-architect/buscar/donde.mjs pagos`
- Python (macOS y Linux): `python3 -I .token-architect/buscar/donde.py pagos`
- Python (Windows): `py -I .token-architect/buscar/donde.py pagos`

`-I` es el modo aislado de Python: no carga módulos de la carpeta del proyecto. La regla del mapa le dice a Claude cuál
usar; el subagente `explorador` también los conoce.

## El índice
En `.token-architect/indice/`, texto plano para que lo lean igual Node y Python:

| Archivo | Columnas | Qué lleva |
|---|---|---|
| `archivos.tsv` | ruta · lenguaje o «-» · bytes · mtime | todos los archivos visibles (sin NO ABRIR ni secretos); nunca contenido |
| `temas.tsv` | tema · carpeta | los temas del mapa |
| `no-abrir.txt` | una ruta por línea | carpetas con «/» al final, patrones con «*», archivos exactos |
| `simbolos.tsv` | nombre · ruta · línea · clase | solo si se generó `simbolo` |
| `meta.json` | versión, fecha, lenguaje, buscadores, conteos, fuente de símbolos | para saber si el índice está viejo |

El motor de fondo (`indice-al-dia`) lo mantiene al día cuando Claude edita algo. Si el índice falta, los buscadores
recorren la carpeta (más lento, mismo resultado).

## Qué intérprete se usa
- **Node**: si `node` corre desde el PATH.
- **macOS**: se prueba solo el primer `python3` del PATH, porque el mapa y la regla lo llaman por ese nombre suelto. Si
  ese primero es `/usr/bin/python3`, solo cuenta cuando `xcode-select -p` responde: sin las herramientas de desarrollo
  de Apple, ese archivo abre un instalador en vez de correr. Si no sirve, los buscadores van en Node.
- **Windows**: `py -3` y luego `python`; nunca `python3`, que en una instalación limpia es un atajo a la tienda.
- **Linux**: `python3` y luego `python`.
- En todos los casos el intérprete tiene que **ejecutar** una suma y responder; Python 3.8 o más.

Elección: proyecto Python → Python; JS o TS → Node; los dos → el que tenga más archivos; documentos u otro lenguaje →
Node. Si el elegido no corre, el otro; si no corre ninguno, no se genera nada y se dice.

## Lo que nunca hacen
- Abrir red, llamar APIs ni mandar código a servicios de búsqueda en la nube.
- Instalar dependencias.
- Abrir `.env` (salvo `.example`, `.sample`, `.template`), llaves, certificados ni credenciales.
- Guardar lo que buscaste: `uso.jsonl` lleva fecha, buscador y número de resultados.
