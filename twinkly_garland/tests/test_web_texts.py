"""The texts of the new page (web/): every one has its Russian text, every "?" has its help.

A text of the page goes through t('...') (or n('...') in a constant, or the title of <app-help>); the Russian one is in
OWN_RU of web/src/app/i18n.ts, or in app/static/ru.js while both pages share it. The names the add-on sends (patterns,
settings, palettes) are in ru.js and are checked by test_ui_texts.py.
"""
import re
from pathlib import Path

from test_ui_texts import STR, literal, placeholders, table  # also sets the temporary DATA_DIR

SRC = Path(__file__).resolve().parent.parent / "web" / "src" / "app"


def main() -> None:
    i18n = (SRC / "i18n.ts").read_text(encoding="utf-8")

    def own(const: str) -> dict:
        body = re.search(rf"^const {const}\b[^=]*= \{{(.*?)^\}};", i18n, re.S | re.M).group(1)
        pairs = [(literal(k), literal(v)) for k, v in re.findall(STR + r"\s*:\s*" + STR, body)]
        keys = [k for k, _ in pairs]
        assert len(keys) == len(set(keys)), f"{const}: twice: {sorted({k for k in keys if keys.count(k) > 1})}"
        return dict(pairs)

    own_ru, own_en = own("OWN_RU"), own("OWN_EN")
    files = [p for p in sorted(SRC.glob("*.ts")) + sorted(SRC.glob("*.html")) if p.name != "i18n.ts"]
    code = "\n".join(p.read_text(encoding="utf-8") for p in files)

    used, prefixes = set(), set()
    for m in re.finditer(r"\b[tn]\(\s*" + STR + r"(\s*\+)?", code):
        (prefixes if m.group(2) else used).add(literal(m.group(1)))
    used |= set(re.findall(r'<app-help[^>]*?\stitle="([^"]*)"', code))
    # t('mode ' + m) and the like: the values are the constants of theme.ts
    theme = (SRC / "theme.ts").read_text(encoding="utf-8")
    families = {"mode ": "MODES", "color ": "PALETTES", "density ": "DENSITIES"}
    assert prefixes == set(families), f"texts put together in the code: {sorted(prefixes ^ set(families))}"
    for prefix, const in families.items():
        values = re.search(rf"export const {const} = \[(.*?)\]", theme, re.S).group(1)
        used |= {prefix + v.strip().strip("'") for v in values.split(",") if v.strip()}

    ru = {**table("ru.js", "RU"), **own_ru}
    missing, stale = sorted(used - set(ru)), sorted(set(own_ru) - used)
    assert not missing, "no Russian text for:\n" + "\n".join(missing)
    assert not stale, "not used any more (OWN_RU):\n" + "\n".join(stale)
    assert set(own_en) <= set(own_ru), f"no Russian text for: {sorted(set(own_en) - set(own_ru))}"
    for k, v in own_ru.items():
        assert placeholders(k) == placeholders(v), f"placeholders differ: {k!r}"

    helps = set(table("help.js", "HELP_EN"))
    asked = set(re.findall(r'(?<![\[\w])(?:keys|help)="([a-z_]+)"', code))
    assert not asked - helps, f"\"?\" without a text: {sorted(asked - helps)}"
    print(f"web texts ok: {len(used)} texts, {len(own_ru)} of them the new page's own, {len(asked)} help texts")


if __name__ == "__main__":
    main()
