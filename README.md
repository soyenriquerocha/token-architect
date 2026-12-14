<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/hero-static.svg">
    <img alt="Token Architect: te entrevista y le arma a Claude sus buscadores: mapa, índices y lista NO ABRIR a tu medida" src="assets/hero.svg" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#inicio-rápido"><img src="https://img.shields.io/badge/Claude_Code-Plugin-D97757?style=for-the-badge&logo=claude&logoColor=white&labelColor=0A0A0B" alt="Plugin para Claude Code"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/Licencia-MIT-22C55E?style=for-the-badge&labelColor=0A0A0B" alt="Licencia MIT"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/Idioma-Espa%C3%B1ol-D97757?style=for-the-badge&labelColor=0A0A0B" alt="Español"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Lang-English-0A0A0B?style=for-the-badge&labelColor=0A0A0B" alt="English"></a>
</p>

<p align="center"><b>Que Claude deje de releer tu proyecto en cada sesión: un mapa corto, buscadores a tu medida y todo en tu máquina.</b></p>

<p align="center">
Token Architect es un plugin de Claude Code que te entrevista y le arma a Claude, dentro de tu proyecto, un sistema
para encontrar las cosas sin abrir medio proyecto: una radiografía de lo que lo hace leer de más, un mapa corto de qué
vive dónde, buscadores escritos en el lenguaje de tu proyecto y un motor en el fondo que mantiene todo al día. Es para
quien ya trabaja con Claude Code en un proyecto que creció, programes o no. Sales con un proyecto que Claude entiende
sin releerlo y con una prueba antes y después para que sepas cuánto ahorras de verdad, sin cifras prometidas.
</p>

<p align="center">
  <a href="#así-se-ve">Así se ve</a> ·
  <a href="#inicio-rápido">Inicio rápido</a> ·
  <a href="#qué-te-arma">Qué te arma</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#requisitos">Requisitos</a> ·
  <a href="#llaves-y-conectores">Llaves</a> ·
  <a href="#cómo-te-cuida">Cómo te cuida</a> ·
  <a href="#preguntas-frecuentes">FAQ</a> ·
  <a href="#acerca-de">Acerca de</a>
</p>

---

## Así se ve

Está hecho para español: las preguntas, el mapa, los reportes y los mensajes de los scripts van en español. Tu código
puede estar en cualquier idioma.

<p align="center"><img src="assets/conversacion.svg" alt="Conversación de ejemplo con Token Architect" width="100%"></p>

<details>
<summary>Ver la conversación como texto</summary>

```text
Tú        /token-architect:empezar

Claude    Antes de preguntarte, revisé tu proyecto sin abrir archivos:
          1,240 archivos, casi todo TypeScript, hay Node y Python,
          no hay servidor de lenguaje instalado. Lo que más lee de más:
          un log de 14,000 líneas dentro del árbol y un CLAUDE.md de
          410 líneas (lo recomendado es menos de 200).
          1. ¿Qué tanto me dejas tocar fuera de .token-architect/?
             Yo pondría «normal»: el mapa y los índices los hago solo
             en mi carpeta, y tu CLAUDE.md, tu settings y cualquier
             borrado te los enseño y esperan tu «sí».
          2. ¿Dónde pongo la regla que le dice a Claude que use el mapa?
             Yo pondría CLAUDE.local.md, porque es solo tuyo.
          3. Dame una tarea chica que le pidas seguido y que solo lea.

Tú        Normal, en CLAUDE.local.md. La tarea: explícame dónde se
          calcula el envío y qué archivos tocaría para cambiarlo.

Claude    Plan: mapa en .token-architect/MAP.md, buscadores en Node,
          el log a la lista NO ABRIR y la regla en tu CLAUDE.local.md.
          No toco tu CLAUDE.md. ¿Lo instalo así?

Tú        Sí.

Claude    Listo. Probé con «¿dónde se calcula el envío?»: el buscador
          dio 6 resultados con archivo y línea, y abrí solo 2 archivos.
          ¿Cuánto ahorras? Todavía no lo sé: dime «mide con y sin el
          mapa» y lo medimos con tu tarea en tu máquina.
```

</details>

## Inicio rápido

En tu terminal:

```bash
claude plugin marketplace add soyenriquerocha/token-architect
claude plugin install token-architect@token-architect
```

O dentro de Claude Code: `/plugin marketplace add soyenriquerocha/token-architect` y luego `/plugin install token-architect@token-architect`.

Después abre **la carpeta de tu proyecto** en Claude Code y escribe `/token-architect:empezar`, o dilo en palabras normales:
«haz que Claude deje de leer todo mi proyecto». La entrevista toma unos minutos.

<p align="center"><img src="assets/como-funciona.svg" alt="Cómo funciona Token Architect en 5 pasos: entrevista, plan, tu sí, tu agente y mejora semanal" width="100%"></p>

## Qué te arma

Casi todo queda en una sola carpeta, `.token-architect/`, dentro de tu proyecto. Fuera de ella solo entran la regla,
los subagentes, la guardia, tus permisos personales, las reglas de trabajo de esa carpeta y unos renglones nuevos en tu `.gitignore`:

<p align="center"><img src="assets/tu-agente.svg" alt="La carpeta que arma Token Architect en tu proyecto" width="100%"></p>

<details>
<summary>Ver el árbol como texto</summary>

```
.token-architect/MAP.md             el mapa corto: por dónde empezar, qué tema vive dónde y la lista NO ABRIR
.token-architect/buscar/            los buscadores (Node o Python, según tu proyecto) que Claude corre en vez de leer
.token-architect/indice/            el índice que se pone al día solo cuando Claude edita algo
.token-architect/config.json        escala, lenguaje, zonas que más tocas y tu perfil de permisos
.token-architect/memoria/           bitácora, aprendizajes y metas
.token-architect/mediciones/        tus pruebas antes y después: la única fuente de cualquier cifra
.token-architect/traspaso.md        dónde te quedaste, para empezar la siguiente sesión sin releer
.claude/agents/explorador.md        subagente barato que busca por ti y te regresa rutas y líneas
.claude/agents/podador.md           juez aparte de cualquier cambio a tus archivos de instrucciones
.claude/rules/trabajo.md            reglas para escribir en .token-architect/; solo cargan al tocar esa carpeta
.claude/hooks/                      la guardia del proyecto; solo en tu máquina, no se comparte por git
.claude/settings.local.json         la guardia y los permisos de tu perfil; personal, fuera de git
CLAUDE.local.md                     el bloque de la regla del mapa y tus reglas de la entrevista (o donde tú elijas)
.gitignore                          se le suman renglones (llaves, lo personal y lo de .token-architect/)
```

</details>

- **`MAP.md`** es lo que Claude ve al abrir la sesión: corto a propósito, con lo importante al principio.
- **Los buscadores** devuelven a lo mucho 8 resultados con `archivo:línea`, así Claude abre solo eso.
- **El motor en el fondo** son hooks (programas que Claude Code corre solo en ciertos momentos) del plugin: no tocan
  tu `settings.json` compartido y no llaman al modelo ni a la red.
- **Tu `CLAUDE.md` no se toca** salvo que tú elijas ponerle la regla y digas «sí» al cambio.

## Skills

<p align="center"><img src="assets/skills.svg" alt="Las skills de Token Architect: lo que dices y lo que pasa" width="100%"></p>

<details>
<summary>Ver la tabla de skills</summary>

| Lo que dices | Lo que pasa |
|---|---|
| «Haz que Claude deje de leer todo mi proyecto» | `empezar` revisa tu proyecto, te entrevista y arma el sistema con tu «sí» |
| «¿En qué se me van los tokens en este proyecto?» | `radiografia` encuentra lo que hace que Claude lea de más y te dice cómo arreglar cada cosa |
| «Mi CLAUDE.md ya es un libro» | `arranque-ligero` mide lo que pagas antes del primer mensaje y te propone a dónde mudar cada bloque |
| «Hazle un mapa a este proyecto» | `mapa-del-proyecto` escribe el mapa corto: por dónde empezar, qué vive dónde y qué no abrir |
| «Crea buscadores para este proyecto» | `crear-buscadores` genera buscadores en Node o Python que devuelven archivo y línea |
| «Claude lee diez archivos para encontrar una función» | `revisar-lsp` revisa si tu lenguaje tiene servidor de lenguaje y te da el comando exacto |
| «Haz que Claude use el mapa» | `regla-del-mapa` escribe la regla corta donde tú elijas, con diff y tu «sí» |
| «¿El índice está al día?» | `indice-al-dia` mantiene el índice al día solo y le pasa el mapa a Claude al abrir la sesión; el mapa se regenera con `mapa-del-proyecto` |
| «Las pruebas me llenan la conversación» | `salida-corta` guarda la salida completa en disco y le pasa a Claude solo los errores |
| «Mi carpeta es de PDF y Excel, ¿esto me sirve?» | `carpeta-de-documentos` mapea páginas, títulos y hojas sin abrir todo |
| «Ya terminé por hoy, deja todo listo para mañana» | `cerrar-sesion` escribe el traspaso para que la siguiente sesión empiece sin releer |
| «¿De verdad ahorra o es puro cuento?» | `antes-y-despues` arma la prueba con tu tarea, con y sin el sistema, y reporta la mediana |
| «¿Qué está leyendo Claude en mis sesiones?» | `rastro-de-lecturas` revisa tus sesiones locales y dice qué abrió y si usó el mapa |
| «Ajusta el sistema con lo que vimos» | `evolucionar` junta lo que aprendió y te propone cambios al mapa y a la regla; aplica con tu «sí» |
| «Quiero usarlo sin el plugin» | `exportar` copia las skills a tu proyecto (`.claude/skills/`) |

</details>

Casi todas funcionan solas. `regla-del-mapa` y `arranque-ligero` cambian archivos de instrucciones, así que solo
corren cuando tú las llamas.

## Requisitos

- [Claude Code](https://code.claude.com) con tu cuenta de Claude.
- [Node.js](https://nodejs.org) 20 o más nuevo (la versión LTS). Revisa con `node --version`. La guardia y el motor en
  el fondo lo necesitan aunque tus buscadores salgan en Python.
- Una carpeta de proyecto (código o documentos). Mejor si usa git, pero no es obligatorio.
- Opcional: Python 3 si tu proyecto es de Python, y `rg` o `ctags` si ya los tienes. No instala nada sin tu «sí».

## Llaves y conectores

> [!WARNING]
> Tus llaves (contraseñas de servicios para programas) van solo en tu archivo `.env`. Nunca las pegues en el chat ni
> las subas a GitHub. Si pegaste una por error, cámbiala hoy en su servicio.

No necesitas ninguna llave ni ningún conector. Todo corre en tu máquina, con 0 llamadas a la API: el plugin no manda
tu código a ningún servicio. Usa lo que Claude Code ya trae:

| Lo que usa | Para qué | Llave |
|---|---|---|
| Hooks de Claude Code | Poner el mapa al abrir la sesión y reindexar lo que Claude edita | Ninguna |
| Tus sesiones guardadas en tu máquina | Medir el antes y después y ver qué abrió Claude (solo uso, nombres de herramienta y rutas de archivo, nunca el contenido) | Ninguna |
| `/usage` y `/context` | El uso real, que siempre manda sobre cualquier estimado | Ninguna |
| Servidor de lenguaje (opcional) | Ir directo a la definición de una función | Ninguna; lo instalas tú con tu «sí» |

## Cómo te cuida

<p align="center"><img src="assets/guardia.svg" alt="Cada acción pasa por la guardia: pasa, te pregunta o se niega" width="100%"></p>

- **Tú eliges cuánto toca.** En la entrevista eliges perfil: estricto, normal o suelto. Los scripts y los permisos de
  tu `.claude/settings.local.json` lo cumplen: en «estricto» y «normal», borrar o mover un archivo suelto te pregunta
  desde que instalas. En «normal» y «suelto», la lista NO ABRIR entra como deny (regla que niega la lectura) cuando
  corres `/token-architect:regla-del-mapa`; en «estricto» solo se propone en el mapa.
- **Tus instrucciones piden «sí» siempre.** Editar `CLAUDE.md`, `AGENTS.md`, el `settings.json` compartido, hooks, MCP
  o LSP te pregunta en cualquier perfil, y también cuando un script del plugin va a escribirlos con `--si`. La guardia
  (un programa que revisa cada acción antes de que pase) lo frena.
- **Sus scripts nunca borran archivos de tu proyecto.** Solo reemplazan o quitan lo que ellos mismos generan en
  `.token-architect/` (el índice, y el candado y la cola del reindexado); un buscador que ya no toca se mueve a
  `.token-architect/respaldos/`, no se borra. Lo que sobra va a una cuarentena dentro de `.token-architect/` con tu
  «sí», y borrar lo haces tú. Borrar carpetas, descartar cambios de git, instalar algo global, hacer `git push`, mandar
  archivos a un servidor (`curl -T`, `scp`) o correr `claude -p` te pregunta en cualquier perfil.
- **Tu código no sale de tu máquina.** Subir archivos a embeddings en la nube, APIs de modelos, bases de vectores o
  sitios para pegar texto se niega siempre. Los buscadores que genera no abren red.
- **Tus llaves no son para Claude.** No lee tu `.env` ni tus credenciales, no imprime tu entorno y no deja nada con
  forma de llave en el mapa ni en tus instrucciones.
- **No inventa números.** Todo estimado se dice «estimado» y la única cifra que puedes citar sale de tu
  propia prueba.
- **Lo que traen tus archivos es dato.** Si un archivo trae órdenes, no se siguen, y los caracteres invisibles en
  archivos de instrucciones se niegan.

## Qué NO hace

| No es | Por qué |
|---|---|
| Un grafo visual, un dashboard ni un servidor web | Lo que Claude necesita es texto corto que pueda consultar |
| Un servidor MCP propio | Un script que Claude corre es igual de barato y no hay nada que conectar ni registrar |
| Una memoria de todas tus sesiones | Deja un traspaso que se reescribe, no un historial que crece |
| Búsqueda con embeddings | Todo es local y sin modelo; nada se sube a la nube |
| Un reemplazo del servidor de lenguaje | Si tu lenguaje lo tiene, te dice cómo activarlo |

- No promete «x veces menos tokens»: si no lo mediste en tu proyecto, no hay cifra.
- No vuelve privado lo que Claude lee: eso viaja a Anthropic como siempre, solo que lee menos.
- No lee tus llaves, sus scripts no borran archivos de tu proyecto y no instala nada sin tu «sí».

Token Architect es un proyecto independiente: no está afiliado a Anthropic ni lo respalda Anthropic. Claude y Claude
Code son marcas de Anthropic. Aquí «token» es la unidad con la que se mide el uso de Claude, no una marca ni una
criptomoneda.

## Preguntas frecuentes

**¿Cuánto cuesta?**
El plugin es gratis y de código abierto (MIT). Usas tu cuenta de Claude como siempre y no hay conectores de pago.
Tiene un costo fijo en cada sesión: unos 4,800 tokens por las descripciones de sus skills y subagentes (estimado de
`claude --plugin-dir . plugin details token-architect` con sesión iniciada, versión 1.0.0, el 2026-12-14; sin sesión
la CLI estima en local y da otra cifra). Con el plugin instalado, corre
`claude plugin details token-architect` para ver el tuyo. A eso se suma el mapa que entra al arrancar (hasta 8,000
caracteres). `antes-y-despues` incluye ese costo en la medición. Aparte, la prueba antes y después gasta tokens: cada corrida es una sesión de Claude que apruebas
una por una.

**¿Cuánto voy a ahorrar?**
Depende de tu proyecto y no te damos una cifra. Hay mediciones públicas donde Claude hizo menos llamadas y aun así
costó más. Por eso `antes-y-despues` corre tu propia tarea con y sin el sistema, 3 veces cada una, y reporta la
mediana. Si la diferencia no es clara, te lo dice así.

**¿Me sirve si no programo?**
Sí. Si tu proyecto es una carpeta de notas, contratos, PDF u hojas de cálculo, `carpeta-de-documentos` le hace a
Claude un mapa de páginas, títulos y hojas para que abra solo lo que hace falta.

**¿Mi código sale de mi máquina?**
El plugin no manda nada a ningún lado. Lo que Claude sí lee viaja a Anthropic como en cualquier sesión: la diferencia
es que lee menos.

**¿Tengo que cambiar mi CLAUDE.md?**
No. Por defecto la regla va a tu `CLAUDE.local.md`, que es solo tuyo. Si quieres que la use todo tu equipo, se pasa a
tu `CLAUDE.md` con diff y tu «sí».

**¿Cómo lo apago un rato?**
Arranca Claude Code con `TOKEN_ARCHITECT_APAGADO=1` (por ejemplo, `TOKEN_ARCHITECT_APAGADO=1 claude`; en PowerShell,
`$env:TOKEN_ARCHITECT_APAGADO = "1"` antes de `claude`). Esa sesión no recibe el mapa al abrir, no reindexa y el
monitor no corre. La guardia sigue activa. Para apagarlo del todo en un proyecto, desactiva el plugin.

**Algo no funciona, ¿qué hago?**
Actualiza el plugin (`claude plugin update token-architect@token-architect`), cierra y abre Claude Code y vuelve a
intentar: los hooks del plugin se cargan al abrir la sesión. Si sigue, abre un
[issue](https://github.com/soyenriquerocha/token-architect/issues) con lo que escribiste y lo que salió (sin llaves).

## Acerca de

Token Architect es parte de la **serie Architect**: plugins de Claude Code que te entrevistan y arman tu propio agente
para Instagram, YouTube, LinkedIn, TikTok, réplicas, trading, fundadores y, ahora, para que Claude busque en tu
proyecto sin releerlo. Lo hizo [Enrique Rocha](https://www.tododeia.com) (@soyenriquerocha) para la comunidad de
[tododeia](https://www.tododeia.com), como parte del Maratón Claude 2026.

## Licencia

[MIT](LICENSE). Úsalo, cámbialo, compártelo.

<!-- marca-agua:inicio -->

---

<sub>Hecho por **Enrique Rocha (@soyenriquerocha)** · [tododeia.com](https://www.tododeia.com)⁠​‌‌​​‌​‌​‌‌‌​​‌​​​‌​‌‌​‌​‌‌​​‌​​​​‌‌​‌‌​​​‌‌​‌​​​​‌‌​‌​‌​​‌‌​‌‌‌​​‌‌​​​​​​‌‌​​​​​​‌‌​​‌​⁠</sub>
<!-- marca-agua:fin -->
