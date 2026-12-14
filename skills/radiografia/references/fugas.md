<!-- Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com -->
# Tipos de fuga, umbrales y arreglos

Una «fuga» es algo del proyecto que, si Claude lo abre, se come la ventana sin ayudar a la tarea. Los umbrales son
criterio propio: se ajustan con la prueba `antes-y-despues` cuando haya mediciones de la persona.

| Tipo | Cuándo se marca | Severidad | Arreglo | Por qué |
|---|---|---|---|---|
| `texto-gigante` | más de 100 KB o 2,500 líneas | alta | leer por rango (offset y limit) o buscar dentro | 100 KB de prosa son ≈40,000 tokens estimados: la quinta parte de una ventana de 200K por un solo archivo |
| `log` | `.log`, `.log.1` o archivo en `logs/` | alta si pasa de 2,000 líneas; si no, media | NO ABRIR; para ver un error, `salida-corta` o leer por rango; al `.gitignore` | un log así se filtra, no se lee entero; el filtro guarda todo en disco para no perder la causa |
| `generado` | carpetas `dist/`, `build/`, `.next/`, `coverage/`, `target/`… o archivos lock, minificados, mapas de fuentes | media si la carpeta suma más de 40,000 tokens; si no, baja | NO ABRIR y regla deny `Read(./carpeta/**/*)` | se regenera con una herramienta; no se edita a mano |
| `vendorizado` | `vendor/`, `third_party/`, `node_modules/` rastreado, `.venv/`… | igual que generado | igual que generado | es código de terceros: Claude no tiene que entenderlo para tu tarea |
| `binario-pesado` | binario de más de 1 MB, o SVG de más de 100 KB | baja | NO ABRIR | Read no abre la mayoría; las imágenes grandes cuestan por resolución, no por bytes |
| `pdf-largo` | PDF de más de 10 páginas | media | leer por rango de páginas | arriba de 10 páginas Read ya los pide por rangos de hasta 20 |
| `skill-duplicado` | dos `SKILL.md` con el mismo `name` o el mismo contenido | media | quedarte con uno (lo borras tú) | su descripción se cobra dos veces en cada sesión |
| `datos-personales` | `.csv`, `.xlsx`, `.json`, `.sql`, `.db`… con nombre de clientes, usuarios, contactos, empleados, pacientes, correos, teléfonos; cualquier `.vcf` | alta | NO ABRIR; en el mapa solo ruta, tamaño y tipo | lo que Claude lee viaja a la API; copiar esos datos a un índice es otro tratamiento de datos personales (en México, la LFPDPPP de 2025) |
| `invisibles` | `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `SKILL.md`, `MAP.md` o `.claude/rules|agents|commands/*.md` con caracteres de ancho cero o de dirección | alta | revisar a mano y limpiar con «sí» | es la forma conocida de esconder órdenes en un archivo de reglas |
| `carpeta-personal` | la raíz es tu usuario, Escritorio, Descargas o Documentos | alta | abrir Claude Code en la carpeta del proyecto | todo lo que hay ahí se vuelve candidato a leerse, incluidos archivos privados |

Además:
- **Secretos.** `.env*` (salvo `.example`, `.sample`, `.template`), llaves (`.pem`, `.key`, `id_rsa`…), `credentials.json`,
  `.npmrc`, `.netrc` y carpetas `secrets/`, `.ssh/`, `.aws/`: se saltan por código y solo se cuentan. Una regla deny de
  Read no frena a un script, por eso el filtro vive en el código; `regla-del-mapa` suma las reglas deny para las
  herramientas de archivo.
- **Patrones.** Si 5 o más archivos de la misma carpeta caen en NO ABRIR con la misma extensión y el mismo motivo, se
  juntan en una entrada `carpeta/*.ext` para que la lista no se vuelva ruido.
- **Sin git.** No hay `.gitignore` que respetar: el recorrido salta dependencias, compilados y cachés, y las reporta
  como carpetas a no abrir sin medirlas.

## Modos de NO ABRIR

- **no abrir** (`modo: nunca`): no se lee. Para generados, vendorizados, binarios, logs y datos de personas. Con
  perfil «normal» o «suelto», `regla-del-mapa` lo vuelve regla deny.
- **leer por rango** (`modo: por-rango`): se puede consultar un pedazo, nunca entero. Para textos gigantes y PDF
  largos. No se vuelve regla deny, porque bloquearía también la lectura por rango.
