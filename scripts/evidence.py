"""Supplementary source claims never participate in Epoch AI maxima."""

import json
import math
import re
from datetime import date
from urllib.parse import urlsplit

from epoch import ROOT, encode

SCHEMA = json.loads((ROOT / "data/evidence.schema.json").read_bytes())


def check_claim(row):
    if not isinstance(row, dict) or set(row) != set(SCHEMA["required"]):
        raise ValueError("Expected exactly the fields in ./isoline schema")
    for key, rule in SCHEMA["properties"].items():
        field = row[key]
        if key == "value":
            if type(field) not in (int, float) or not math.isfinite(field):
                raise ValueError("Expected a finite number")
        elif not isinstance(field, str) or not field.strip() or len(field) > 1000:
            raise ValueError(f"Invalid {key}")
        if "enum" in rule and field not in rule["enum"]:
            raise ValueError(f"Unknown {key} {field}")
        if "pattern" in rule and not re.fullmatch(rule["pattern"], field):
            raise ValueError(f"Invalid {key} {field}")
    date.fromisoformat(row["date"] + ("-01" if len(row["date"]) == 7 else ""))
    url = urlsplit(row["url"])
    if not url.hostname or url.username is not None or url.password is not None:
        raise ValueError("Expected an attributable HTTPS source")
    value = row["value"]
    if (row["unit"] == "%" and not 0 <= value <= 100
            or row["unit"] == "pp" and not -100 <= value <= 100
            or row["unit"] == "count" and (value < 0 or type(value) is not int)):
        raise ValueError(f"Invalid {row['unit']} value")


def claims(blob):
    result = {}
    seen = {}
    for line, raw in enumerate(blob.splitlines(), 1):
        try:
            row = json.loads(raw)
            check_claim(row)
            key = row["id"]
            identity = tuple(row[k] for k in ("series", "subject", "metric", "date", "dateBasis"))
            if key in result or identity in seen:
                raise ValueError(f"Duplicate observation {key}, already present as {seen.get(identity, key)}")
            result[key] = row
            seen[identity] = key
        except ValueError as exc:
            raise ValueError(f"Evidence line {line}. {exc}") from exc
    return result


def merge(existing, incoming):
    if not incoming.strip():
        raise ValueError("No evidence to import")
    rows = {**claims(existing), **claims(incoming)}
    combined = b"".join(encode({k: rows[key][k] for k in SCHEMA["required"]}) for key in sorted(rows))
    claims(combined)
    return combined
