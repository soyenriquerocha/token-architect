<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Señales del rastro

Cada umbral es un punto de partida propio; si en tu proyecto no encaja, se ajusta con `evolucionar`.

## Lo que se cuenta

| Señal | Cómo se cuenta | Umbral y porqué |
|---|---|---|
| Lo más leído | Cada Read de un archivo del proyecto, sumado entre sesiones | Top 8, la misma medida de las respuestas cortas del plugin |
| Relectura | El mismo archivo leído varias veces en una sesión | 3 o más: dos pueden ser antes y después de editar |
| Búsqueda a mano antes del sistema | Grep, Glob o un `grep -r`, `rg`, `find`, `tree` o `git grep` por Bash antes de la primera vez que Claude usó el mapa, un buscador de `.token-architect/buscar/` o el subagente explorador | Cualquiera cuenta; si pasa en la mitad de las sesiones o más, la regla no se está siguiendo |
| Lectura en NO ABRIR | Read de una ruta que casa con la lista de `radiografia.json` o la sección NO ABRIR de `MAP.md` (carpeta, ruta exacta o comodín) | Cualquiera cuenta |
| Lectura pesada | Un Read cuyo resultado pasa de 20,000 caracteres | Unos 8,000 tokens a 2.5 caracteres por token: ya conviene leer por rango |
| Comando ruidoso | Un comando de Bash (solo sus dos primeras palabras) cuya salida pasa de 2,000 caracteres | 2 veces o más: el tope de `salida-corta` |
| Edición acertada | Un archivo editado que había salido en la respuesta de un buscador en la misma sesión | Es la señal de que los buscadores apuntan bien |
| Consulta vacía | Líneas de `uso.jsonl` con 0 resultados | 3 o más en un buscador: hay un tema que el mapa no cubre |
| Carpeta sin zona | Carpeta (hasta dos niveles) con lecturas que el texto de `MAP.md` no menciona | 5 lecturas o más |

## Qué hacer con cada propuesta

| Propuesta | Skill que la aplica | Qué hace esa skill |
|---|---|---|
| `zona-nueva` | `mapa-del-proyecto` | Agrega la carpeta como zona con su tema, dentro del tope del mapa |
| `no-abrir` | `radiografia` | Confirma si el archivo es gigante o generado y lo suma a NO ABRIR o a «leer por rango» |
| `filtrar-comando` | `salida-corta` | Corre ese comando con el filtro y, si la persona quiere, lo vuelve hábito en la regla |
| `regla-mas-clara` | `regla-del-mapa` | Reescribe la regla (como hechos, corta) y revisa que esté donde Claude la carga |
| `tema-faltante` | `evolucionar` | Junta las consultas vacías con lo demás y propone temas nuevos para el mapa |

## Lo que el rastro no ve

- Lo que Claude leyó dentro de un subagente cuenta igual que lo de la sesión principal si el transcript lo guarda en
  el mismo archivo; los subagentes de búsqueda leen en su propia ventana, así que una relectura ahí cuesta menos.
- Las lecturas fuera del proyecto se cuentan solo como número (`lecturasFuera`), sin ruta.
- Los intentos de abrir archivos de secretos se cuentan como número, sin ruta; la guardia ya los niega.
- No ve el texto de lo que se buscó: `uso.jsonl` solo guarda fecha, buscador y cuántos resultados.
