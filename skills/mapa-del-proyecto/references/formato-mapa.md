<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Formato del mapa

## Secciones, en este orden

1. **Título y encabezado**: fecha, número de archivos, escala, tipo y lenguaje. Dice que se regenera con la skill
   `mapa-del-proyecto` (ningún hook lo vuelve a armar) y que los nombres de tema viven en `config.json`.
2. **Empieza por aquí** (dentro de los primeros 1,800 caracteres):
   - zonas donde más se trabaja (las 3 carpetas con más cambios en git en 30 días, o las que eligió la persona);
   - resumen de NO ABRIR (hasta 6 entradas) y el recordatorio de `.env`, llaves y credenciales;
   - el comando del buscador por tema, si ya existe.
3. **Tema → dónde**: hasta 25 filas, primero carpetas de primer nivel y luego de segundo, con su número de archivos.
   El nombre de cada tema sale de `nombres_temas` de `config.json` (los que aprobó la persona) o, si no hay, del
   nombre de la carpeta.
4. **Paquetes** (solo monorepos): cada paquete con la ruta de su submapa.
5. **Entradas**: hasta 8 archivos de arranque (`main`/`bin` de `package.json`, `index`, `main`, `app`, `server`,
   `cli`, `manage`, `__main__`…), los menos profundos primero.
6. **Qué buscador usar**: «¿dónde se maneja X?», «¿dónde se define Y?» (LSP primero), «¿quién menciona Z?».
7. **LSP**: estado por lenguaje, si ya corrió `revisar-lsp`.
   **Documentos**: si existe `documentos.md` (de `carpeta-de-documentos`), una línea que apunta a esa ficha.
8. **Archivos más referenciados**: hasta 10.
9. **NO ABRIR**: la lista completa, con «no abrir» o «leer por rango». Junta tres fuentes: la radiografía, el
   `no_abrir` de `config.json` (lo que eligió la persona) y los documentos con `personal: true` de `documentos.json`.

## Cómo se ordenan los archivos más referenciados
Cuenta cuántos archivos distintos apuntan a cada uno: imports relativos de JavaScript y TypeScript, módulos de Python
(`from x.y import`, también relativos), enlaces de markdown y rutas entre comillas invertidas en markdown. Se leen
hasta 5,000 archivos de hasta 300 KB. Es un ranking propio y sencillo: sirve para saber qué piezas sostienen al resto.

## Orden de recorte cuando no cabe
1. Archivos más referenciados (de abajo hacia arriba).
2. Entradas.
3. Filas de temas (siempre quedan al menos 2).
4. El detalle de NO ABRIR (el resumen de arriba se queda).

Si aun así no cabe, el script sale con 1 y sugiere submapas.

## Submapas
En un monorepo (workspaces de `package.json`, `pnpm-workspace.yaml`, `lerna.json`, `go.work` o miembros de
`Cargo.toml`), el mapa raíz queda corto y cada paquete tiene `.token-architect/paquetes/<paquete>.md` con sus propias
zonas, temas, entradas y referencias. Claude lo lee solo cuando la tarea cae en ese paquete; el motor de fondo inyecta
el submapa del paquete desde el que se arrancó.

## `mapa.json`
La misma información en datos: `zonas`, `temas`, `entradas`, `ranking`, `no_abrir`, `paquetes`, `escala` y
`lenguaje_buscadores`. Lo leen `crear-buscadores` (temas para «donde») y `regla-del-mapa` (NO ABRIR para las reglas
deny).
