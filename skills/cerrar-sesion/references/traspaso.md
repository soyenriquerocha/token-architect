<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# El traspaso

Una nota para la sesión de mañana, no un acta de la de hoy. La pregunta guía de cada sección es: ¿qué necesita
saber alguien que llega en frío para seguir sin releer el proyecto?

## Secciones

| Sección | Qué va | Qué no va |
|---|---|---|
| Objetivo | Lo que se quería lograr, en una o dos líneas. La primera línea se copia a la bitácora | La historia de cómo se llegó ahí |
| Hecho | Lo terminado y probado, en viñetas cortas | Lo que «casi» quedó (eso es Pendiente) |
| Pendiente | Lo que sigue, en orden, empezando por lo primero de mañana | Ideas sueltas sin prioridad |
| Decisiones | Qué se decidió y por qué, para no volver a discutirlo | Opciones que nadie eligió |
| Trampas | Lo que no funcionó, lo que confunde, lo que hay que evitar | Quejas sin consecuencia |
| Archivos clave | Rutas relativas en `comillas invertidas`, con `:línea` si ayuda. El esqueleto trae las de git | El árbol del proyecto (para eso está el mapa) |

Si una sección no aplica, escribe «Nada.»: así la sesión siguiente sabe que se pensó y no que se olvidó.

## Ejemplo que pasa la revisión

```markdown
# Traspaso · 2026-12-14 · rama cobro-con-tarjeta

## Objetivo
Cobrar con tarjeta en la caja sin duplicar el ticket.

## Hecho
- La función de cobro valida el monto y rechaza negativos.
- Pruebas de cobro en verde.

## Pendiente
1. Reembolso parcial: falta el caso de dos tarjetas.
2. Mensaje de error en la pantalla de caja.

## Decisiones
- El redondeo se hace al final del ticket, no por partida: así cuadra con el corte del día.

## Trampas
- La prueba de reembolso falla si corre sola; necesita el ticket de la prueba anterior.

## Archivos clave
- `src/pagos/cobrar.ts:40`
- `tests/pagos/reembolso.test.ts`
```

## Lo que revisa el script

- Las seis secciones, con su nombre exacto, sin vacías ni `[FALTA: …]`.
- Hasta 3,000 caracteres.
- Nada con forma de llave ni caracteres invisibles.
- Rutas en comillas invertidas: relativas al proyecto, nunca de secretos; avisa si una no existe.
- Avisa (sin fallar) si hay secciones de más o fuera de orden.

## ¿`/clear` o `/compact`?

| Situación | Qué sugerir | Por qué |
|---|---|---|
| Terminaste una tarea y la siguiente es otra | Traspaso y `/clear` | Cada mensaje nuevo dejaría de arrastrar la tarea vieja |
| Sigues con la misma tarea pero la conversación ya es larga | `/compact` diciendo qué conservar, antes de que se llene sola | Esperar al compactado automático deja que la calidad baje primero |
| Te vas un rato largo y quieres seguir en esta conversación | Compactar antes de irte | Al volver, la caché ya expiró y releer todo cuesta precio completo |
| Ya compactaste varias veces | Traspaso y `/clear` | Cada compactación pierde un poco más del principio |

El traspaso no depende de la caché ni de la conversación: queda en disco y lo lee cualquier sesión nueva.
