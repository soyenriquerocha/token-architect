<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Qué deja pasar el filtro

`filtrar.mjs` muestra tres cosas, en el orden en que aparecen en la salida, y marca cada salto con una línea `… (N líneas)`:

1. **Líneas con forma de error.** Basta con que cumplan una de estas señales:

   | Señal | Ejemplo | Herramientas donde aparece |
   |---|---|---|
   | `not ok <n>` al inicio | `not ok 3 - cobra el total` | TAP: `node --test`, tap |
   | Marcas de falla (`✖`, `✗`, `×`) | `✖ cobra el total` | varios corredores de JS |
   | `●` seguido de espacio | `● Carrito › suma impuestos` | jest |
   | `FAILED`, `ERROR`, `E` con sangría, separadores `___ x ___` | `FAILED tests/test_caja.py::test_total` | pytest |
   | `--- FAIL:` o `FAIL` al inicio | `--- FAIL: TestCobro (0.00s)` | go test y otros |
   | `error:` o `error[E…]:` al inicio | `error[E0308]: mismatched types` | rustc, cargo |
   | `error TS<n>:` | `src/a.ts(3,1): error TS2304` | tsc |
   | `archivo:línea:columna: error` | `main.c:10:5: error: …` | compiladores de C, Go, Swift |
   | Palabras clave: `Error`, `Exception`, `Traceback`, `panic`, `FATAL`, `AssertionError`, `Segmentation fault` | `TypeError: x is undefined` | casi todos |
   | `failed`, `failing`, `failure` | `2 failing` | resúmenes de corredores |

2. **El bloque completo de cada stack trace.** Después de una línea de error o del inicio de un trace
   (`Traceback (most recent call last)`, `<Algo>Error`, `panic:`), se quedan todas las líneas que lo continúan: las que
   empiezan con `at`, con `File "`, con sangría, con tabulador, `goroutine N` o la flecha `^^^`. Hasta 30 líneas por
   bloque: más que eso suele ser ruido del framework y la causa ya salió arriba.

3. **Las últimas 6 líneas.** Casi todas las herramientas ponen ahí el resumen (cuántas pasaron, cuántas fallaron, el
   tiempo).

Todo eso se recorta al tope (2,000 caracteres por defecto, unas 25 líneas) y cada línea a 300 caracteres. Si algo no
cupo, el pie lo dice: «Salida recortada: se muestran X de Y líneas. Lee el resto por rango en <archivo>».

## Cómo seguir cuando falta contexto

El resumen trae números de línea implícitos en los saltos (`… (120 líneas)`). Para ver alrededor de un error, abre el
archivo guardado con Read y `offset`/`limit` cerca de esa zona. Nunca lo abras entero: para eso no se filtró.

## Límites conocidos

- **Falsos positivos.** Una prueba que se llama «maneja el error de red» y pasa también tiene la palabra «error». Se
  muestra; no estorba, solo ocupa una línea.
- **Falsos negativos.** Una herramienta con un formato que ninguna señal cubre deja ver solo la cola. Por eso la cola
  siempre va y el archivo completo siempre queda.
- **Sin shell.** `npm test | grep x` o `make && make test` no funcionan como un solo comando. Usa el script del
  proyecto o corre cada paso por separado.
- **Windows.** Sin shell solo arranca un `.exe` real; los `.cmd` y `.bat` (como los de npm) no corren (lo explica la [documentación de hooks](https://code.claude.com/docs/en/hooks)). Llama a
  `node` con la ruta del script, por ejemplo el corredor de pruebas, o corre el comando normal sin el filtro.
- **Tamaño.** La salida se guarda hasta 64 MB; si un comando imprime más, se corta ahí y el archivo lo dice.

## Códigos de salida

| Código | Qué significa |
|---|---|
| El del comando | El filtro devuelve exactamente lo que devolvió tu comando (0 si pasó, otro si falló) |
| 127 | El comando no existe en el PATH |
| 2 | Uso equivocado del filtro (falta «--», tope fuera de rango, opción desconocida) |
