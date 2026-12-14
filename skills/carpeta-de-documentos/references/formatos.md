<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Formatos: qué se lee de cada uno

`leer-oficina.mjs` solo usa librería estándar de Node. Word y Excel son archivos zip por dentro; el script los abre con
`node:zlib` y lee unas pocas partes XML. Del PDF no saca texto: solo cuenta páginas por su estructura.

## Por formato

| Formato | Qué anota en la ficha | Cómo lo lee | Lector de pedazos |
|---|---|---|---|
| PDF | Páginas y rangos de 20 para leer con Read (si pasa de 10 páginas) | Cuenta los objetos de página; si están comprimidos, usa el total del árbol de páginas | `--archivo x.pdf`: páginas y primer rango; luego Read con `pages` |
| DOCX | Número de párrafos y hasta 25 títulos con su número de párrafo | `word/document.xml`: párrafos con estilo de título (Heading, Título y la forma en que Word en español lo guarda) | `--parrafos a-b`, hasta 100 |
| XLSX | Hojas, su rango (por ejemplo `A1:F120`) y hasta 12 encabezados de la primera fila | `xl/workbook.xml`, sus relaciones, la tabla de textos compartidos y cada hoja | `--hoja N --filas a-b`, hasta 200 |
| CSV | Filas y hasta 12 columnas | Primera línea (separada por coma, punto y coma o tabulador) | Read ya lo abre; si es grande, por rango |

Cada título, nombre de hoja o celda se corta a 160 caracteres (los títulos de la ficha a 80), sin caracteres
invisibles y con cualquier cosa con forma de llave tapada.

## Por qué no se extrae texto de los PDF

Sacar texto de un PDF de forma confiable necesita herramientas externas (la misma documentación de Claude Code lo
manda a `pdftotext`). Read ya abre PDF por rangos de páginas; lo que le falta a Claude es saber cuántas páginas hay y
qué rango le sirve. Eso es lo que anota la ficha.

## Señales de datos personales

Es una red gruesa a propósito: si atrapa de más, la persona lo saca de NO ABRIR; si atrapa de menos, el documento
queda en la ficha solo con títulos y encabezados, nunca con su contenido.

- **Por nombre de archivo:** clientes, contactos, nómina, pacientes, empleados, alumnos, padrón, directorio, leads,
  suscriptores, socios, usuarios, CURP, RFC, correos, teléfonos, expedientes.
- **Por columna (Excel y CSV):** correo o e-mail, teléfono, celular, WhatsApp, RFC, CURP, NSS, DNI, CUIT, RUT,
  cédula, dirección, domicilio, nacimiento, cumpleaños, pasaporte, INE.

Un archivo marcado así queda en la ficha solo con ruta, tamaño y tipo. Para leerlo, el lector pide `--si`: lo agregas
solo si la persona lo pidió sabiendo que esos datos entran a la conversación.

## Límites

| Límite | Valor | Por qué |
|---|---|---|
| Documentos por recorrido | 2,000 | Más que eso conviene correrlo por subcarpeta |
| Tamaño por archivo | 200 MB | Abrir algo más grande tardaría más de lo que un turno espera |
| Descomprimido por parte de un zip | 50 MB | Protege contra archivos armados para inflarse |
| Ficha `documentos.md` | 8,000 caracteres | Lo que Claude lee de una vez, igual que el mapa |
| Filas o párrafos por consulta | 200 / 100 | Una respuesta corta; lo demás por rangos |

## Mensajes que vas a ver

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «está cifrado» | Tiene contraseña | Pídele a la persona una copia sin contraseña o sáltalo |
| «no es un zip válido» | El DOCX o XLSX está dañado o en realidad es otro formato | Ábrelo y guárdalo de nuevo desde su programa |
| «zip de 64 bits: no soportado» | Archivo muy grande | Divídelo o expórtalo a CSV |
| «páginas sin contar» | El PDF guarda su estructura de una forma que no se pudo leer | Read con `pages: "1-20"` para empezar |
| «parece tener datos personales» | Señal de nombre o de columna | Solo con `--si` y si la persona lo pide |

## Códigos de salida

0 listo · 1 hubo documentos dañados o cifrados, la hoja o el rango no existen, o el archivo parece personal y falta
`--si` · 2 uso equivocado (opción desconocida, rango mal escrito, archivo que no existe o formato que no lee).
