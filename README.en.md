<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/hero-en-static.svg">
    <img alt="Token Architect: it interviews you and builds Claude’s search kit: map, indexes, skip list made to fit" src="assets/hero-en.svg" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#quick-start"><img src="https://img.shields.io/badge/Claude_Code-Plugin-D97757?style=for-the-badge&logo=claude&logoColor=white&labelColor=0A0A0B" alt="Claude Code plugin"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge&labelColor=0A0A0B" alt="MIT License"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/Idioma-Espa%C3%B1ol-0A0A0B?style=for-the-badge&labelColor=0A0A0B" alt="Español"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Lang-English-D97757?style=for-the-badge&labelColor=0A0A0B" alt="English"></a>
</p>

<p align="center"><b>Stop Claude from rereading your project every session: a short map, custom finders, all on your machine.</b></p>

<p align="center">
Token Architect is a Claude Code plugin that interviews you and builds Claude, inside your project, a system to find
things without opening half the project: an X-ray of what makes it read too much, a short map of what lives where,
finders written in your project’s language and a background engine that keeps it all current. It’s for people who
already work with Claude Code on a project that grew, whether you code or not. You walk away with a project Claude
understands without rereading it, plus a before-and-after test so you know what you really save, with no promised numbers.
</p>

<p align="center">
  <a href="#what-it-looks-like">What it looks like</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#what-it-builds-for-you">What it builds</a> ·
  <a href="#skills">Skills</a> ·
  <a href="#requirements">Requirements</a> ·
  <a href="#keys-and-connectors">Keys</a> ·
  <a href="#how-it-keeps-you-safe">How it keeps you safe</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#about">About</a>
</p>

---

## What it looks like

The plugin is built for Spanish: the questions, the map, the reports and the script messages are in Spanish. Your code
can be in any language.

<p align="center"><img src="assets/conversacion-en.svg" alt="Example conversation with Token Architect" width="100%"></p>

<details>
<summary>Show the conversation as text</summary>

```text
You       /token-architect:empezar

Claude    Before asking, I checked your project without opening files:
          1,240 files, mostly TypeScript, Node and Python are there,
          no language server installed. What makes it read the most:
          a 14,000-line log inside the tree and a 410-line CLAUDE.md
          (the recommendation is under 200).
          1. How much may I touch outside .token-architect/?
             I’d go with “normal”: I build the map and indexes on my
             own in my folder, and your CLAUDE.md, your settings and
             any deletion I show you first and wait for your «sí».
          2. Where do I put the rule that tells Claude to use the map?
             I’d go with CLAUDE.local.md, because it’s yours alone.
          3. Give me a small task you ask for often that only reads.

You       Normal, in CLAUDE.local.md. The task: explain where shipping
          is calculated and which files I’d touch to change it.

Claude    Plan: map in .token-architect/MAP.md, finders in Node,
          the log goes on the DO NOT OPEN list and the rule in your
          CLAUDE.local.md. I won’t touch your CLAUDE.md. Install it?

You       Yes.

Claude    Done. I tried “where is shipping calculated?”: the finder
          gave 6 results with file and line, and I opened only 2 files.
          How much do you save? Not known yet: say “measure with and
          without the map” and we’ll measure it with your task, locally.
```

</details>

## Quick start

In your terminal:

```bash
claude plugin marketplace add soyenriquerocha/token-architect
claude plugin install token-architect@token-architect
```

Or inside Claude Code: `/plugin marketplace add soyenriquerocha/token-architect` and then `/plugin install token-architect@token-architect`.

Then open **your project folder** in Claude Code and type `/token-architect:empezar`, or just say it:
«haz que Claude deje de leer todo mi proyecto» (make Claude stop reading my whole project). The interview takes a few minutes.

<p align="center"><img src="assets/como-funciona-en.svg" alt="How Token Architect works in 5 steps: interview, plan, your yes, your agent and weekly improvement" width="100%"></p>

## What it builds for you

Almost everything lives in one folder, `.token-architect/`, inside your project. Outside it there are only the rule,
the subagents, the guard, your personal permissions, the work rules for that folder and a few new lines in your `.gitignore`:

<p align="center"><img src="assets/tu-agente-en.svg" alt="The folder Token Architect builds in your project" width="100%"></p>

<details>
<summary>Show the tree as text</summary>

```
.token-architect/MAP.md             the short map: where to start, which topic lives where and the DO NOT OPEN list
.token-architect/buscar/            the finders (Node or Python, to match your project) Claude runs instead of reading
.token-architect/indice/            the index that updates on its own when Claude edits something
.token-architect/config.json        scale, language, the areas you touch most and your permission profile
.token-architect/memoria/           log, lessons learned and goals
.token-architect/mediciones/        your before-and-after tests: the only source for any number
.token-architect/traspaso.md        where you left off, so the next session starts without rereading
.claude/agents/explorador.md        cheap subagent that searches for you and hands back paths and lines
.claude/agents/podador.md           separate judge for any change to your instruction files
.claude/rules/trabajo.md            rules for writing inside .token-architect/; they load only when it is touched
.claude/hooks/                      the project’s guard; only on your machine, not shared through git
.claude/settings.local.json         the guard and your profile’s permissions; personal, kept out of git
CLAUDE.local.md                     the map rule block and your interview rules (or wherever you choose)
.gitignore                          gets a few lines added (keys, personal files and .token-architect/ items)
```

</details>

- **`MAP.md`** is what Claude sees when the session opens: short on purpose, with what matters at the top.
- **The finders** return at most 8 results with `file:line`, so Claude opens only those.
- **The background engine** is the plugin’s hooks (programs Claude Code runs on its own at certain moments): they
  don’t touch your shared `settings.json` and they never call the model or the network.
- **Your `CLAUDE.md` isn’t touched** unless you choose to put the rule there and say «sí» to the change.

## Skills

<p align="center"><img src="assets/skills-en.svg" alt="Token Architect skills: what you say and what happens" width="100%"></p>

<details>
<summary>Show the skills table</summary>

| What you say | What happens |
|---|---|
| «Haz que Claude deje de leer todo mi proyecto» (make Claude stop reading my whole project) | `empezar` checks your project, interviews you and sets up the system on your «sí» |
| «¿En qué se me van los tokens en este proyecto?» (where do my tokens go in this project?) | `radiografia` finds what makes Claude read too much and tells you how to fix each item |
| «Mi CLAUDE.md ya es un libro» (my CLAUDE.md is a book by now) | `arranque-ligero` measures what you pay before the first message and suggests where each block should move |
| «Hazle un mapa a este proyecto» (map this project) | `mapa-del-proyecto` writes the short map: where to start, what lives where and what not to open |
| «Crea buscadores para este proyecto» (build finders for this project) | `crear-buscadores` generates Node or Python finders that return file and line |
| «Claude lee diez archivos para encontrar una función» (Claude reads ten files to find a function) | `revisar-lsp` checks whether your language has a language server and gives you the exact command |
| «Haz que Claude use el mapa» (make Claude use the map) | `regla-del-mapa` writes the short rule wherever you choose, with a diff and your «sí» |
| «¿El índice está al día?» (is the index current?) | `indice-al-dia` keeps the index current on its own and hands Claude the map when the session opens; the map is rebuilt with `mapa-del-proyecto` |
| «Las pruebas me llenan la conversación» (tests flood my conversation) | `salida-corta` saves the full output to disk and passes Claude only the errors |
| «Mi carpeta es de PDF y Excel, ¿esto me sirve?» (my folder is PDFs and Excel, does this work for me?) | `carpeta-de-documentos` maps pages, headings and sheets without opening everything |
| «Ya terminé por hoy, deja todo listo para mañana» (I’m done for today, leave it ready for tomorrow) | `cerrar-sesion` writes the handoff so the next session starts without rereading |
| «¿De verdad ahorra o es puro cuento?» (does it really save, or is it hype?) | `antes-y-despues` sets up the test with your task, with and without the system, and reports the median |
| «¿Qué está leyendo Claude en mis sesiones?» (what is Claude reading in my sessions?) | `rastro-de-lecturas` reviews your local sessions and says what it opened and whether it used the map |
| «Ajusta el sistema con lo que vimos» (tune the system with what we saw) | `evolucionar` gathers what it learned and suggests changes to the map and the rule; applies them on your «sí» |
| «Quiero usarlo sin el plugin» (I want to use it without the plugin) | `exportar` copies the skills into your project (`.claude/skills/`) |

</details>

Most of them work on their own. `regla-del-mapa` and `arranque-ligero` change instruction files, so they only run
when you call them.

## Requirements

- [Claude Code](https://code.claude.com) with your Claude account.
- [Node.js](https://nodejs.org) 20 or newer (the LTS version). Check with `node --version`. The guard and the background
  engine need it even if your finders come out in Python.
- A project folder (code or documents). Better if it uses git, but it’s not required.
- Optional: Python 3 if your project is Python, and `rg` or `ctags` if you already have them. It installs nothing without your «sí».

## Keys and connectors

> [!WARNING]
> Your keys (passwords that programs use for a service) go only in your `.env` file. Never paste them in the chat or
> push them to GitHub. If you pasted one by mistake, rotate it today in that service.

You don’t need any key or any connector. Everything runs on your machine, with 0 API calls: the plugin doesn’t send
your code to any service. It uses what Claude Code already has:

| What it uses | What for | Key |
|---|---|---|
| Claude Code hooks | Put the map in when the session opens and reindex what Claude edits | None |
| Your sessions saved on your machine | Measure before and after and see what Claude opened (only usage, tool names and file paths, never the content) | None |
| `/usage` and `/context` | Real usage, which always wins over any estimate | None |
| Language server (optional) | Jump straight to a function’s definition | None; you install it yourself on your «sí» |

## How it keeps you safe

<p align="center"><img src="assets/guardia-en.svg" alt="Every action goes through the guard: it goes through, asks you or refuses" width="100%"></p>

- **You choose how much it touches.** In the interview you pick a profile: strict, normal or loose. The scripts and
  the permissions in your `.claude/settings.local.json` enforce it: in «estricto» and «normal», deleting or moving a
  single file asks you from the moment you install. In «normal» and «suelto», the NO ABRIR list goes in as deny (a
  rule that blocks reading) when you run `/token-architect:regla-del-mapa`; in «estricto» it is only proposed in the
  map.
- **Your instructions always ask for «sí».** Editing `CLAUDE.md`, `AGENTS.md`, the shared `settings.json`, hooks, MCP
  or LSP asks you in every profile, and also when one of the plugin’s scripts is about to write them with `--si`. The
  guard (a program that checks every action before it happens) stops it.
- **Its scripts never delete files from your project.** They only replace or remove what they generate themselves in
  `.token-architect/` (the index, plus the reindexer’s lock and queue); a finder that no longer applies moves to
  `.token-architect/respaldos/`, it isn’t deleted. Leftovers go to a quarantine inside `.token-architect/` on your
  «sí», and you do the deleting. Deleting folders, discarding git changes, installing something globally, `git push`, sending files to
  a server (`curl -T`, `scp`) or running `claude -p` asks you in every profile.
- **Your code doesn’t leave your machine.** Uploading files to cloud embeddings, model APIs, vector databases or paste
  sites is always denied. The finders it generates don’t open the network.
- **Your keys aren’t for Claude.** It doesn’t read your `.env` or your credentials, doesn’t print your environment and
  leaves nothing shaped like a key in the map or in your instructions.
- **It doesn’t make up numbers.** Every estimate is called “estimated” and the only number you can quote comes from
  your own test.
- **What your files bring is data.** If a file carries orders, they aren’t followed, and invisible characters in
  instruction files are denied.

## What it does NOT do

| It isn’t | Why |
|---|---|
| A visual graph, a dashboard or a web server | What Claude needs is short text it can look up |
| Its own MCP server | A script Claude runs is just as cheap and there’s nothing to connect or register |
| A memory of all your sessions | It leaves a handoff that gets rewritten, not a history that grows |
| Embedding search | Everything is local and model-free; nothing goes up to the cloud |
| A replacement for the language server | If your language has one, it tells you how to turn it on |

- It doesn’t promise “x times fewer tokens”: if you didn’t measure it on your project, there’s no number.
- It doesn’t make what Claude reads private: that goes to Anthropic as always, it just reads less.
- It doesn’t read your keys, its scripts don’t delete files from your project and it installs nothing without your «sí».

Token Architect is an independent project: it isn’t affiliated with or endorsed by Anthropic. Claude and Claude
Code are trademarks of Anthropic. Here “token” is the unit Claude usage is measured in, not a brand or a
cryptocurrency.

## FAQ

**How much does it cost?**
The plugin is free and open source (MIT). You use your Claude account as always and there are no paid connectors.
It has a fixed cost in every session: about 4,800 tokens for its skill and subagent descriptions (estimated with
`claude --plugin-dir . plugin details token-architect` while signed in, version 1.0.0, on 2026-12-14; signed out
the CLI estimates locally and gives a different figure). With the plugin installed, run
`claude plugin details token-architect` to see yours. On top of that comes the map that loads at startup (up to 8,000
characters). `antes-y-despues` includes that cost in the measurement. Separately, the before-and-after test spends tokens: each run is a Claude session you approve
one at a time.

**How much will I save?**
It depends on your project and we don’t give you a number. There are public measurements where Claude made fewer calls
and still cost more. That’s why `antes-y-despues` runs your own task with and without the system, 3 times each, and
reports the median. If the difference isn’t clear, it says so.

**Is it useful if I don’t code?**
Yes. If your project is a folder of notes, contracts, PDFs or spreadsheets, `carpeta-de-documentos` builds Claude a map
of pages, headings and sheets so it opens only what it needs.

**Does my code leave my machine?**
The plugin sends nothing anywhere. What Claude does read goes to Anthropic like in any session: the difference is that
it reads less.

**Do I have to change my CLAUDE.md?**
No. By default the rule goes to your `CLAUDE.local.md`, which is yours alone. If you want your whole team to use it,
it moves to your `CLAUDE.md` with a diff and your «sí».

**How do I turn it off for a while?**
Start Claude Code with `TOKEN_ARCHITECT_APAGADO=1` (for example, `TOKEN_ARCHITECT_APAGADO=1 claude`; in PowerShell,
`$env:TOKEN_ARCHITECT_APAGADO = "1"` before `claude`). That session doesn’t get the map when it opens, doesn’t reindex
and the monitor doesn’t run. The guard stays on. To turn it off for good in a project, disable the plugin.

**Something doesn’t work, what do I do?**
Update the plugin (`claude plugin update token-architect@token-architect`), close and reopen Claude Code and try
again: the plugin’s hooks load when the session opens. If it still fails, open an
[issue](https://github.com/soyenriquerocha/token-architect/issues) with what you typed and what came out (no keys).

## About

Token Architect is part of the **Architect series**: Claude Code plugins that interview you and build your own agent
for Instagram, YouTube, LinkedIn, TikTok, replicas, trading, founders and, now, for Claude to search your project
without rereading it. Made by [Enrique Rocha](https://www.tododeia.com) (@soyenriquerocha) for the
[tododeia](https://www.tododeia.com) community, as part of the Claude Marathon 2026.

## License

[MIT](LICENSE). Use it, change it, share it.

<!-- marca-agua:inicio -->

---

<sub>Made by **Enrique Rocha (@soyenriquerocha)** · [tododeia.com](https://www.tododeia.com)⁠​‌‌​​‌​‌​‌‌‌​​‌​​​‌​‌‌​‌​‌‌​​‌​​​​‌‌​‌‌​​​‌‌​‌​​​​‌‌​‌​‌​​‌‌​‌‌‌​​‌‌​​​​​​‌‌​​​​​​‌‌​​‌​⁠</sub>
<!-- marca-agua:fin -->
