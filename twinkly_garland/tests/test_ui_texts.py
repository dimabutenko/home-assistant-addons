"""The texts the page takes from app/static: every setting of every layer has a "?" text, and every text has its Russian one.

A text of the scan scripts goes through T('...') (or N('...') in a constant) and gets a line in ru.js, where the texts of
web/ may stand too (test_web_texts.py); a new
"?" text goes to help.js and ru-help.js; a new error message of the add-on to RU_SERVER / RU_PATTERNS in ru.js.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import harness  # noqa: E402,F401  (a temporary DATA_DIR)
from app import layered, palettes  # noqa: E402

STATIC = Path(__file__).resolve().parent.parent / "app" / "static"
APP = STATIC.parent
CODE = ("scanlib.js", "scanrun.js")
WEB = APP.parent / "web" / "src" / "app"


def read(name: str) -> str:
    return (STATIC / name).read_text(encoding="utf-8")


def table(name: str, const: str):
    """The strict JSON after `const <name> = `."""
    m = re.search(rf"^const {const} = (.*?)^[\]}}];$", read(name), re.S | re.M)
    assert m, f"{const} not found in {name}"
    body = m.group(1) + ("]" if m.group(1).lstrip().startswith("[") else "}")

    def no_twice(pairs):
        keys = [k for k, _ in pairs]
        assert len(keys) == len(set(keys)), f"{const}: twice: {sorted({k for k in keys if keys.count(k) > 1})}"
        return dict(pairs)

    return json.loads(body, object_pairs_hook=no_twice)


def literal(quoted: str) -> str:
    return quoted[1:-1].replace("\\'", "'").replace('\\"', '"').replace("\\n", "\n")


STR = r"""('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")"""


def used() -> set:
    keys = set()
    for name in CODE:
        src = read(name)
        keys |= {literal(m) for m in re.findall(r"\b[TN]\(\s*" + STR, src)}
    for t in layered.TYPES.values():  # what the add-on sends and the page translates
        keys.add(t["title"])
        keys |= {p["label"] for p in t["params"]}
        for c in t["choices"].values():
            keys |= {c["label"], *c["options"]}
        if t["jump"]:
            keys.add(t["jump"])
    keys |= set(palettes.BUILTIN)
    return keys


def used_by_web() -> set:
    """The texts web/ takes from ru.js; that none is missing is checked by test_web_texts.py."""
    keys = set()
    for p in [*WEB.glob("*.ts"), *WEB.glob("*.html")]:
        if p.name != "i18n.ts":  # holds only texts of its own
            src = p.read_text(encoding="utf-8")
            keys |= {literal(m) for m in re.findall(r"\b(?:t|n|plain)\(\s*" + STR, src)}
            keys |= set(re.findall(r'<app-help[^>]*?\stitle="([^"]*)"', src))
    return keys


def placeholders(s: str) -> set:
    return set(re.findall(r"\{(\w+)\}", s))


def main() -> None:
    ru = table("ru.js", "RU")
    keys = used()
    missing, stale = sorted(keys - set(ru)), sorted(set(ru) - keys - used_by_web())
    assert not missing, "no Russian text for:\n" + "\n".join(json.dumps(k) for k in missing)
    assert not stale, "not used any more:\n" + "\n".join(json.dumps(k) for k in stale)
    for k, v in ru.items():
        assert placeholders(k) == placeholders(v), f"placeholders differ: {k!r}"

    server = table("ru.js", "RU_SERVER")
    source = "".join(p.read_text(encoding="utf-8") for p in APP.glob("*.py")).replace('\\"', '"')
    gone = [k for k in server if k not in source]
    assert not gone, f"the add-on does not say this any more: {gone}"

    en, ru_help = table("help.js", "HELP_EN"), table("ru-help.js", "HELP_RU")
    assert set(en) == set(ru_help), f"help texts: {sorted(set(en) ^ set(ru_help))}"
    params = {f"param.{kind}.{p}": p for kind, t in layered.TYPES.items() for p in [q["key"] for q in t["params"]] + list(t["choices"])}
    bare = sorted(full for full, p in params.items() if full not in en and f"param.{p}" not in en)
    assert not bare, f"settings without a help text: {bare}"
    orphan = sorted(k for k in en if k.startswith("param.") and k not in params and k[6:] not in params.values())
    assert not orphan, f"help texts of settings that do not exist: {orphan}"
    print(f"ui texts ok: {len(ru)} texts, {len(server)} messages, {len(en)} help texts")


if __name__ == "__main__":
    main()
