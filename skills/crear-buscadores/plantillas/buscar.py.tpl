#!/usr/bin/env python3
# Copyright (c) 2026 Enrique Rocha (@soyenriquerocha) · tododeia.com
# SPDX-License-Identifier: MIT
#
# Buscador «__MODO__» de Token Architect (generado el __FECHA__, índice versión __VERSION__).
# Lo corre Claude en vez de abrir medio proyecto: devuelve hasta 8 resultados con archivo:línea y una pista corta.
# Solo librería estándar de Python 3.8 o más: no abre red, no instala nada y funciona aunque quites el plugin.
# Córrelo con «-I» (modo aislado) para que no cargue módulos de la carpeta del proyecto.
# Nunca abre .env, llaves ni credenciales, y respeta la lista NO ABRIR del mapa.
# Cada consulta deja una línea en .token-architect/uso.jsonl con fecha, buscador y número de resultados (nunca lo
# que buscaste). Regenerar: skill crear-buscadores.
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import datetime

MODO = "__MODO__"
# 8 resultados de máximo 160 caracteres: unas 1,300 letras por consulta, muy debajo de un archivo abierto.
TOPE = 8
ANCHO = 160
# Archivos de más de 2 MB no se recorren en la búsqueda de texto sin rg: casi siempre son generados.
MAX_BYTES = 2 * 1024 * 1024
# Si la búsqueda sin rg se detiene antes de recorrer todo, el conteo de «y N más» es un mínimo, no el total.
CORTADA = [False]

AQUI = os.path.dirname(os.path.abspath(__file__))
DATOS = os.path.dirname(AQUI)
RAIZ = os.path.dirname(DATOS)
INDICE = os.path.join(DATOS, "indice")

AYUDA = {
    "donde": "donde <tema>: de un tema a los archivos más probables (usa el mapa y el índice).",
    "simbolo": "simbolo <nombre>: dónde se define una función, clase o tipo.",
    "texto": "texto <frase>: líneas que mencionan una frase exacta (sin distinguir mayúsculas).",
}[MODO]

RE_SECRETO = re.compile(
    r"(^|/)\.env(?!\.(example|sample|template)$)(\.[^/]*)?$"
    r"|(^|/)(id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|credentials\.json|\.npmrc|\.netrc|\.pypirc|\.git-credentials|[^/]*\.(pem|key|p12|pfx|keystore|jks))$"
    r"|(^|/)(\.ssh|\.aws|\.gnupg|secrets?)/",
    re.I,
)
RE_LLAVE = re.compile(
    r"sk-ant-[\w-]{20,}|sk-(?:proj-)?[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}"
    r"|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|xox[abpr]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----"
)
RE_INVISIBLE = re.compile("[​-‏‪-‮⁠-⁤﻿]")
SALTAR = {".git", ".token-architect", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", "coverage", "target", "vendor"}
BINARIOS = re.compile(
    r"\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|7z|rar|tar|jar|exe|dll|so|dylib|bin|class|pyc|wasm|woff2?|ttf|otf"
    r"|mp[34]|mov|avi|mkv|webm|wav|flac|docx?|xlsx?|pptx?|sqlite3?|db|parquet)$",
    re.I,
)


def sin_acentos(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


def limpiar(s):
    return RE_LLAVE.sub("[llave oculta]", RE_INVISIBLE.sub("", str(s)))


def corto(s):
    return s if len(s) <= ANCHO else s[: ANCHO - 1] + "…"


def leer_lineas(nombre):
    try:
        with open(os.path.join(INDICE, nombre), encoding="utf-8") as f:
            return [l.rstrip("\n") for l in f if l.strip()]
    except OSError:
        return None


NO_ABRIR = [l.strip() for l in (leer_lineas("no-abrir.txt") or []) if l.strip()]


# Entradas de NO ABRIR: «carpeta/» por prefijo, «carpeta/*.ext» por comodín, el resto exacto.
PATRONES = [re.compile("^" + "[^/]*".join(re.escape(s) for s in n.split("*")) + "$") for n in NO_ABRIR if "*" in n]


def bloqueada(rel):
    if RE_SECRETO.search(rel) or rel.startswith(".token-architect/"):
        return True
    if any(p.match(rel) for p in PATRONES):
        return True
    return any(rel.startswith(n) if n.endswith("/") else rel == n for n in NO_ABRIR)


def archivos():
    filas = leer_lineas("archivos.tsv")
    if filas is not None:
        return [r for r in (f.split("\t")[0] for f in filas) if r and not bloqueada(r)]
    res = []
    for base, dirs, nombres in os.walk(RAIZ):
        dirs[:] = [d for d in dirs if d not in SALTAR]
        for n in nombres:
            rel = os.path.relpath(os.path.join(base, n), RAIZ).replace(os.sep, "/")
            if not bloqueada(rel):
                res.append(rel)
        if len(res) >= 50000:
            break
    return res


def partes(ruta):
    con_espacios = re.sub(r"([a-z])([A-Z])", r"\1 \2", ruta)
    return [p for p in re.split(r"[/\-_. ]+", sin_acentos(con_espacios)) if p]


def donde(consulta):
    palabras = [p for p in re.split(r"[^a-z0-9ñ]+", sin_acentos(consulta)) if len(p) >= 2]
    if not palabras:
        return []
    puntos = {}

    def sumar(ruta, n, linea, pista):
        a = puntos.setdefault(ruta, {"ruta": ruta, "puntos": 0, "linea": 1, "pista": ""})
        a["puntos"] += n
        if linea and a["linea"] == 1:
            a["linea"] = linea
        if pista and not a["pista"]:
            a["pista"] = pista

    lista = archivos()
    for ruta in lista:
        ps = partes(ruta)
        for p in palabras:
            if p in ps:
                sumar(ruta, 3, 0, "carpeta o archivo «%s»" % p)
            elif any(p in x for x in ps):
                sumar(ruta, 1, 0, "")
    for fila in leer_lineas("temas.tsv") or []:
        campos = fila.split("\t")
        if len(campos) < 2:
            continue
        tema, carpeta = campos[0], campos[1]
        t = sin_acentos(tema)
        if any(p in t for p in palabras):
            for ruta in lista:
                if ruta.startswith(carpeta):
                    sumar(ruta, 2, 0, "tema «%s»" % tema)
    for fila in leer_lineas("simbolos.tsv") or []:
        campos = fila.split("\t")
        if len(campos) < 4 or bloqueada(campos[1]):
            continue
        nombre, ruta, linea, clase = campos[:4]
        if any(p in sin_acentos(nombre) for p in palabras):
            sumar(ruta, 2, int(linea) if linea.isdigit() else 1, "%s %s" % (clase or "símbolo", nombre))
    orden = sorted(puntos.values(), key=lambda a: (-a["puntos"], len(a["ruta"]), a["ruta"]))
    return ["%s:%d — %s" % (a["ruta"], a["linea"], a["pista"] or "coincide en la ruta") for a in orden]


DEFINE = [
    (re.compile(r"\.(m?[jt]sx?|cjs|mts|cts|vue|svelte)$"), r"^\s*(export\s+)?(default\s+)?(async\s+)?(function\*?|class|interface|type|enum|const|let|var)\s+%s\b"),
    (re.compile(r"\.pyi?$"), r"^\s*(async\s+)?(def|class)\s+%s\b"),
    (re.compile(r"\.go$"), r"^(func(\s*\([^)]*\))?|type)\s+%s\b"),
    (re.compile(r"\.rs$"), r"^\s*(pub(\([^)]*\))?\s+)?(fn|struct|enum|trait|type|mod)\s+%s\b"),
    (re.compile(r"\.(rb|php|java|kt|cs|swift|scala|dart|lua)$"), r"\b(def|class|module|function|interface|enum|struct|fun|func|object)\s+%s\b"),
]


def leer_texto(ruta):
    abs_ = os.path.join(RAIZ, ruta)
    try:
        if os.path.getsize(abs_) > MAX_BYTES:
            return None
        with open(abs_, encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return None


def simbolo(consulta):
    nombre = consulta.strip().split()[0]
    if not re.match(r"^[\w$.]+$", nombre):
        return []
    filas = [f.split("\t") for f in (leer_lineas("simbolos.tsv") or [])]
    filas = [f for f in filas if len(f) >= 4 and not bloqueada(f[1])]
    bajo = nombre.lower()
    capas = [lambda n: n == nombre, lambda n: n.lower() == bajo, lambda n: n.lower().startswith(bajo), lambda n: bajo in n.lower()]
    for prueba in capas:
        hits = [f for f in filas if prueba(f[0])]
        if hits:
            return ["%s:%s — %s %s" % (r, l or 1, c or "símbolo", n) for n, r, l, c in (h[:4] for h in hits)]
    res = []
    esc = re.escape(nombre)
    for ruta in archivos():
        regla = next((p for ext, p in DEFINE if ext.search(ruta)), None)
        if not regla:
            continue
        t = leer_texto(ruta)
        if t is None:
            continue
        rx = re.compile(regla % esc)
        for i, l in enumerate(t.split("\n")):
            if rx.search(l):
                res.append("%s:%d — definición de %s" % (ruta, i + 1, nombre))
        if len(res) > TOPE * 3:
            CORTADA[0] = True
            break
    return res


def texto(consulta):
    frase = consulta.strip()
    if not frase:
        return []
    rg = shutil.which("rg")
    if rg:
        args = [rg, "-n", "-F", "-i", "--no-heading", "--color", "never", "--max-count", "3", "--max-columns", str(ANCHO), "-g", "!.env*", "-g", "!.token-architect/**"]
        for n in NO_ABRIR:
            args += ["-g", "!/%s**" % n if n.endswith("/") else "!/%s" % n]
        args += ["--", frase, "."]
        try:
            r = subprocess.run(args, cwd=RAIZ, capture_output=True, text=True, timeout=20)
            if r.returncode in (0, 1):
                res = []
                for l in r.stdout.splitlines():
                    l = l[2:] if l.startswith("./") else l
                    campos = l.split(":", 2)
                    if len(campos) == 3 and not bloqueada(campos[0]):
                        res.append("%s:%s — %s" % (campos[0], campos[1], campos[2].strip()))
                return res
        except (OSError, subprocess.SubprocessError):
            pass
    res = []
    bajo = frase.lower()
    for ruta in archivos():
        if BINARIOS.search(ruta):
            continue
        t = leer_texto(ruta)
        if t is None:
            continue
        n = 0
        for i, l in enumerate(t.split("\n")):
            if bajo in l.lower():
                res.append("%s:%d — %s" % (ruta, i + 1, l.strip()))
                n += 1
                if n >= 3:
                    break
        if len(res) > TOPE * 3:
            CORTADA[0] = True
            break
    return res


def anotar(resultados):
    if os.environ.get("TOKEN_ARCHITECT_SIN_USO") == "1":
        return
    fecha = datetime.now().strftime("%Y-%m-%dT%H:%M")
    try:
        with open(os.path.join(DATOS, "uso.jsonl"), "a", encoding="utf-8") as f:
            f.write(json.dumps({"fecha": fecha, "buscador": MODO, "resultados": resultados}, ensure_ascii=False, separators=(",", ":")) + "\n")
    except OSError:
        pass


def main():
    args = sys.argv[1:]
    if "--help" in args or "-h" in args:
        print("%s\nDevuelve hasta %d resultados (archivo:línea — pista). Salida: 0 = hay resultados · 1 = nada · 2 = error de uso." % (AYUDA, TOPE))
        return 0
    consulta = " ".join(a for a in args if not a.startswith("--")).strip()
    if not consulta:
        sys.stderr.write("Falta qué buscar. %s\n" % AYUDA)
        return 2
    todos = {"donde": donde, "simbolo": simbolo, "texto": texto}[MODO](consulta)
    vistos = set()
    unicos = []
    for l in todos:
        if l not in vistos:
            vistos.add(l)
            unicos.append(l)
    salida = [corto(limpiar(l)) for l in unicos[:TOPE]]
    anotar(len(unicos))
    if not salida:
        print("Sin resultados para «%s». Prueba con otra palabra o revisa «Tema → dónde» en .token-architect/MAP.md." % corto(limpiar(consulta)))
        return 1
    print("\n".join(salida))
    if len(unicos) > TOPE:
        print("… y %s%d más; afina la búsqueda." % ("al menos " if CORTADA[0] else "", len(unicos) - TOPE))
    return 0


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, ValueError):
        pass
    sys.exit(main())
