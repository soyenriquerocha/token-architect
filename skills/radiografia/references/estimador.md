<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# El estimador local de tokens

Una sola escala para todo el plugin: `scripts/_estimar.mjs` (hay una copia idéntica en cada skill que estima y una
prueba revisa que sean iguales).

## Por qué no se usa el conteo exacto
La API de conteo de tokens da el número exacto, pero exige mandar el texto a Anthropic. Token Architect no manda tu
código a ningún lado, así que estima en tu máquina y lo dice: «estimado».

## Caracteres por token

| Tipo | Caracteres por token | De dónde sale |
|---|---|---|
| Prosa y markdown (incluye CLAUDE.md) | 2.5 | el promedio oficial de la línea actual de modelos; las mediciones de español y de un CLAUDE.md real caen alrededor |
| Código | 2.6 | debajo de lo más bajo medido en Python y TypeScript (TypeScript ≈2.69, Python ≈2.86): dividir entre menos da más tokens y la alerta no se queda corta |
| Datos densos, logs y shell | 1.7 | debajo de lo más bajo que se midió (CSV numérico ≈1.76, shell ≈1.83), del lado que no subestima |
| PDF, imágenes, binarios | no se convierte | las imágenes pesan por resolución y los PDF se leen por páginas |

Nunca «caracteres entre 4»: con el tokenizador vigente subestima en todos los tipos medidos, y más en español.

## Por qué sale un rango
Un divisor fijo no acierta en todos los archivos: lo medido va de ≈1.76 caracteres por token (CSV numérico) a ≈3.6
(prosa en inglés), según el tipo de contenido y el idioma. Por eso cada cifra sale como «mínimo a máximo»: el máximo
es caracteres entre el divisor y el mínimo es ese valor entre 1.35. El 1.35 es criterio propio, no un dato oficial. El
único rango oficial con esa cifra (de 1.0 a 1.35 veces) compara el tokenizador vigente frente al tokenizador anterior
según el tipo de contenido; no mide cuánto se equivoca este estimador.

## Dónde está la cifra real
- `/usage` y `/context` dentro de Claude Code.
- La prueba `antes-y-despues`, que lee el uso real de tus sesiones de prueba.
