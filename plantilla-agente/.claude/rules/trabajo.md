---
paths:
  - ".token-architect/**"
---

# Reglas para `.token-architect/`

Se cargan cuando Claude toca algo dentro de `.token-architect/`. Los topes son puntos de partida de Token Architect;
se ajustan con lo que diga `mediciones/`.

## Lo que se escribe aquí
- Solo rutas, nombres, conteos y encabezados. Nunca texto copiado de un archivo del proyecto, nada con forma de llave
  (`sk-`, `ghp_`, `AKIA`, `-----BEGIN … PRIVATE KEY-----`) y ningún carácter invisible.
- `.env`, llaves y credenciales no se abren ni se listan con su contenido. Archivos con datos personales: solo ruta,
  tamaño y tipo, y van a NO ABRIR.
- Nada aquí abre red: ni los buscadores de `buscar/` ni ningún script que se agregue.

## Topes (por qué cada uno)
- `MAP.md`: 8,000 caracteres como mucho, con zonas calientes y NO ABRIR en los primeros 1,800. El arranque de sesión
  inyecta hasta 10,000 y la vista previa muestra 2,000; el margen evita que se corte justo lo importante.
- Respuesta de un buscador: 8 resultados de hasta 160 caracteres cada uno, con `archivo:línea`. Más que eso ya es leer.
- `traspaso.md`: 3,000 caracteres como mucho, para que no compita con el mapa al arrancar.
- Regla del mapa (el bloque entre `<!-- token-architect:inicio -->` y `<!-- token-architect:fin -->`): 600 caracteres,
  unas seis líneas cortas. Debajo, en el mismo bloque, las reglas de «NOMBRE»: hasta 8, de 200 caracteres cada una.
- `uso.jsonl`: fecha, buscador y cuántos resultados. Nunca lo que se buscó.

## Cada reporte en su carpeta
- Una carpeta por entrega: `.token-architect/reportes/<AAAA-MM-DD>-<pieza>/` (por ejemplo
  `.token-architect/reportes/«FECHA»-demo/`), con el reporte y un `recibo.md`.
- Si hay versiones, `v1`, `v2`… en el nombre del archivo; no se pisa la anterior.

## El recibo (`recibo.md`)
```markdown
# Recibo · <pieza>
Fecha: <AAAA-MM-DD> · Estado: borrador | aprobado (<AAAA-MM-DD>) | descartado
Qué es: <una línea>
Para qué: <la meta de memoria/metas.md que empuja>
Datos que usé: <de dónde salió cada número: «radiografia.json del <fecha>», «mediciones/<archivo>», «/usage pegado»>
Estimado o medido: <qué números son estimados (rango) y cuáles medidos>
Supuestos: <lo que supuse y por qué>
Falta: <cada [FALTA: …] que quedó, o «nada»>
Siguiente paso: <qué hace «NOMBRE» con esto>
```

## Nunca
- Borrar: lo que estorba se mueve a `cuarentena/` con «sí» y la lista exacta.
- Escribir fuera de `.token-architect/` sin que el perfil «PERFIL_PERMISOS» lo permita o sin «sí».
- Programar tareas fuera de Claude Code (cron, launchctl) ni correr Claude en bucle: el reindexado va por los hooks
  del plugin.
