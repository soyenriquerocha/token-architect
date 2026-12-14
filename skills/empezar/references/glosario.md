<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Glosario corto

Para explicar cada término la primera vez que aparece. La idea de fondo: le haces a Claude un mapa y unos buscadores
para que no tenga que recorrer todo el proyecto cada vez. El mapa es el índice del libro, los buscadores son el
bibliotecario, la memoria es la libreta y la guardia es el portero.

| Término | En llano |
|---|---|
| Agente | Claude con instrucciones, memoria y reglas tuyas para un trabajo; aquí, tu sistema de búsqueda |
| Subagente | Un ayudante del agente con una sola tarea; trabaja en su propia ventana y le entrega el resultado |
| Skill | Una receta guardada: pasos que Claude sigue cuando pides algo parecido |
| Plugin | El paquete que instalas en Claude Code con las skills, los hooks, la guardia y la plantilla |
| `CLAUDE.md` | La hoja de instrucciones que Claude lee al abrir la carpeta; cada línea se paga en cada sesión |
| `CLAUDE.local.md` | Igual que `CLAUDE.md`, pero solo tuyo: no va a git ni le cambia nada a tu equipo |
| `.token-architect/` | La carpeta del sistema dentro de tu proyecto: mapa, buscadores, índice, memoria y reportes |
| Memoria (`memoria/`) | La libreta del sistema: cómo te habla, qué se mide, qué se hizo y qué se aprendió |
| `@memoria/voz.md` | Una línea en un `CLAUDE.md` que mete ese archivo entero en lo que Claude lee |
| Bitácora | El diario: una línea por cambio aprobado y cómo le fue |
| Aprendizaje | Algo que ya sabemos que funciona o no, con números y de dónde salieron |
| Regla con `paths:` | Una regla que solo se carga cuando Claude toca ciertos archivos (por ejemplo, `.token-architect/**`) |
| Hook | Un programa que corre solo en ciertos momentos: al abrir la sesión, antes o después de cada acción de Claude |
| Guardia | El hook que frena lo delicado (borrar carpetas, tocar tu `CLAUDE.md`) hasta que digas «sí» y niega lo que nunca va (abrir tu `.env`, subir tu código) |
| Permisos | Lo que Claude puede hacer sin preguntarte |
| Perfil (estricto, normal, suelto) | Cuánto le dejas tocar al sistema fuera de su carpeta; lo eliges en la entrevista |
| Saltarse permisos (bypass) | Un modo donde Claude no pregunta nada. Aquí queda apagado |
| `settings.local.json` | Tus ajustes personales de Claude Code en este proyecto; no van a git |
| Conector (MCP) | Un enchufe para que Claude use otro servicio. Este sistema no usa ninguno |
| Llave de API | La contraseña de un servicio para programas. Aquí no hace falta ninguna |
| Borrador | La versión para que revises. Nada cambia fuera de `.token-architect/` sin tu «sí» (según tu perfil) |
| Recibo (`recibo.md`) | La nota de cada reporte: qué es, de dónde salió cada dato, qué es estimado y qué falta |
| `[FALTA: …]` | Un hueco a propósito: falta un dato que no se inventa |
| Scraping | Un robot que abre páginas y copia datos. Aquí no se usa |
| `ESTADO.md` | Dónde va el sistema: qué se hizo, qué sigue, qué se decidió |
| Respaldo (`respaldos/`) | Copia de un archivo antes de cambiarlo, por si quieres volver atrás |
| Salir con 0 | La forma en que un programa dice «todo bien». Otro número es «algo falló» |
| s/d | Sin dato: no se pudo comprobar, y se dice por qué |

## Del dominio
| Término | En llano |
|---|---|
| Token | El pedacito de texto con que se mide lo que Claude lee y escribe; tu límite y tu costo se cuentan en tokens |
| Ventana de contexto | Todo lo que Claude tiene a la vista en una conversación; cuando se llena, olvida o hay que compactar |
| Mapa (`MAP.md`) | Una página corta de qué vive dónde en tu proyecto y qué no abrir; Claude lo recibe al abrir la sesión |
| Buscador | Un script chico que Claude corre para encontrar algo y que devuelve 8 rutas con su línea, no archivos enteros |
| Índice | La lista que usan los buscadores para responder rápido; se pone al día sola cuando Claude edita |
| NO ABRIR | Archivos que no conviene leer enteros (logs, compilados, PDF largos): se leen por partes o no se leen |
| LSP | Un programa que entiende tu lenguaje de programación y lleva a Claude directo a una definición |
| Estimado | Un conteo de tokens hecho en tu máquina, con margen; el número real está en `/usage` y en la medición |
| Traspaso | Una nota de dónde quedaste, para empezar la siguiente sesión sin explicarle todo otra vez a Claude |
| `/clear` y compactar | Limpiar la conversación o resumirla para liberar la ventana; el traspaso evita perder el hilo |
| Worktree | Otra copia de trabajo del mismo repo en otra carpeta; el sistema regenera su índice ahí |
