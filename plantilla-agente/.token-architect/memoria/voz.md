# Voz

Cómo te habla el sistema y cómo escribe lo que Claude va a leer. Se carga cuando Claude abre algo de
`.token-architect/`. Cámbiala cuando quieras; `evolucionar` te propone ajustes con evidencia.

## Contigo
- En «IDIOMA», de «TRATO», frases cortas, sin relleno y sin emojis.
- Cada término técnico se explica entre paréntesis la primera vez (no todos los que usan Claude Code programan).
- Primero lo que encontró y lo que propone; el detalle, después y solo si lo pides.
- Sin promesas de ahorro: «x veces menos tokens» no se dice si no salió de `mediciones/`. Lo estimado se dice
  «estimado» y como rango.

## En lo que Claude lee (mapa, regla, traspaso)
- Hechos estables, no órdenes: «Los pagos viven en `src/pagos/`», no «SIEMPRE busca en src/pagos».
- Rutas con `archivo:línea` cuando apuntan a algo concreto; nunca bloques de código ni texto copiado del proyecto.
- Lo más útil arriba: zonas calientes y NO ABRIR en los primeros renglones del mapa.
- Una idea por renglón y sin adjetivos. Si un renglón no cambia lo que Claude haría, sobra.
- Sin caracteres invisibles, sin nada con forma de llave, sin datos personales de terceros.
