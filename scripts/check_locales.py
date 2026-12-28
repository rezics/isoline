"""Offline checks for the shipped interface, map navigation, and full label packs."""
import json
import sys
import unicodedata
from collections import Counter

import translate as tr
from data import ATLAS
from maps import compile_maps

SCRIPTS = {
    "ARABIC": "ar ckb fa kk-Arab ps sd ug ur",
    "CYRILLIC": "ba be bg kk-Cyrl ky mk mn-Cyrl ru sr tg tt uk",
    "DEVANAGARI": "hi mr ne sa",
    "ARMENIAN": "hy", "BENGALI": "as bn", "CJK": "yue zh-Hans zh-Hant",
    "ETHIOPIC": "am", "GEORGIAN": "ka", "GREEK": "el", "GUJARATI": "gu",
    "GURMUKHI": "pa", "HANGUL": "ko", "HEBREW": "he yi", "KANNADA": "kn",
    "KHMER": "km", "LAO": "lo", "MALAYALAM": "ml", "MONGOLIAN": "mn-Mong",
    "MYANMAR": "my", "ORIYA": "or", "SINHALA": "si", "TAMIL": "ta",
    "TELUGU": "te", "THAI": "th", "TIBETAN": "bo",
}


def script_check(locale, strings):
    """Flag packs in a different writing system even when their keys match."""
    expected = next((k for k, values in SCRIPTS.items() if locale in values.split()), "LATIN")
    accepted = {"CJK", "HIRAGANA", "KATAKANA"} if locale == "ja" else {expected}
    letters = Counter(unicodedata.name(c, "UNKNOWN").split()[0]
                      for s in strings for c in s if c.isalpha())
    if not letters or sum(letters[s] for s in accepted) < sum(letters.values()) * .55:
        return f"{locale} expected {'/'.join(sorted(accepted))}, found {letters.most_common(3)}"


def audit():
    maps = compile_maps(tr.read(ATLAS))
    required = {m[key] for m in maps for key in ("name", "metric")}
    required.update(cell["group"] for m in maps if m["id"] == "frontier" for cell in m["cells"])
    glossary = tr.read(tr.CONFIG / "glossary.json")["preserve"]
    labels = tr.labels(tr.ROOT)
    ui = tr.execute(["--check", "--ui-only", "--all"])
    errors = []
    for report in ui["locales"]:
        locale = report["locale"]
        if report["errorCount"]:
            errors.append([locale, "ui", report["errors"]])
        needed = labels.keys() if locale in tr.HUMAN else required
        path = tr.ROOT / "public/languages" / (locale + ".json")
        translations = tr.catalog(path) if path.is_file() else {}
        missing = needed - translations.keys()
        if missing:
            errors.append([locale, "missing labels", len(missing), sorted(missing)[:4]])
        for k, v in translations.items():
            error = tr.validate(k, v, glossary) if k in labels else "obsolete label"
            if error:
                errors.append([locale, error, k])
        for name, texts in (("labels", translations), ("ui", tr.catalog(
                tr.ROOT / "src/messages" / (locale + ".json")) if not report["errorCount"] else {})):
            problem = script_check(locale, texts.values())
            if texts and problem:
                errors.append([locale, name, problem])
    return dict(ok=not errors, locales=len(ui["locales"])+1, interface=ui["sources"]["ui"],
                navigation=len(required), fullLabels=len(labels), fullPacks=sorted(tr.HUMAN),
                errors=errors)


if __name__ == "__main__":
    try:
        result = audit()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        result = {"ok": False, "error": str(exc)}
    print(json.dumps(result, ensure_ascii=False))
    sys.exit(0 if result["ok"] else 1)
