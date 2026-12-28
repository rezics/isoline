"""Build the Precision Chess map from reviewed first-party Epoch AI results."""

import argparse
import csv
import io
import json
import math
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote
from zipfile import BadZipFile, ZipFile

from epoch import MAX_BYTES, ROOT, SOURCE, digest, download, encode, utc

FILE = "precision_chess.csv"
SNAPSHOT = ROOT / "data/extended/precision-chess.json"
BENCHMARK = "https://epoch.ai/benchmarks/precision-chess"
CREDIT = (f"Epoch AI, Capabilities & benchmarking {SOURCE['source']} "
          f"CC BY 4.0 {SOURCE['license']} ISOLINE normalized UTC dates and centipawn loss.")
FIELDS = {"id", "Model version", "Organization", "Started at", "mean_score"}


def extract(raw):
    with ZipFile(io.BytesIO(raw)) as archive:
        if archive.namelist().count(FILE) != 1 or archive.getinfo(FILE).file_size > MAX_BYTES:
            raise ValueError(f"Expected one bounded first-party table {FILE}")
        content = archive.read(FILE)
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
    fields = reader.fieldnames or []
    if not FIELDS <= set(fields) or len(fields) != len(set(fields)):
        raise ValueError(f"Schema drift in {FILE}")
    runs = []
    for record in reader:
        if None in record or None in record.values():
            raise ValueError("Incomplete or malformed chess row")
        started = utc(record["Started at"].strip())
        runs.append({
            "id": record["id"].strip(), "model": record["Model version"].strip(),
            "organization": record["Organization"].strip(), "started": started,
            "cpl": float(record["mean_score"]),
        })
    # Pin the selected member. Changes to unrelated tables do not change this input.
    return {
        "schema": 1, "source": SOURCE["url"], "file": FILE, "sha256": digest(content),
        "credit": CREDIT, "runs": sorted(runs, key=lambda r: (r["started"], r["id"])),
    }


def normalize_loss(cpl):
    """A one-pawn loss per move maps to one half, perfect play to one."""
    if type(cpl) not in (int, float) or not math.isfinite(cpl) or cpl < 0:
        raise ValueError("Expected a finite, nonnegative mean centipawn loss")
    return 100 / (100 + cpl)


def build(snapshot):
    if (snapshot["schema"] != 1 or snapshot["source"] != SOURCE["url"] or snapshot["file"] != FILE
            or not re.fullmatch("[0-9a-f]{64}", snapshot["sha256"]) or not snapshot["runs"]
            or FILE[:-4] in SOURCE["series"]):
        raise ValueError("Unrecognized, empty or overlapping Precision Chess snapshot")
    events = defaultdict(list)
    seen, groups = set(), {}
    today = datetime.now(timezone.utc).date().isoformat()
    for run in snapshot["runs"]:
        if set(run) != {"id", "model", "organization", "started", "cpl"}:
            raise ValueError("Unexpected fields in chess result")
        model, org, key = run["model"], run["organization"], run["id"]
        started = run["started"]
        if not all(isinstance(v, str) and v.strip() for v in (model, org, key, started)):
            raise ValueError("Missing chess result identity or start")
        if key in seen or groups.setdefault(model, org) != org:
            raise ValueError("Duplicate chess run or inconsistent organization")
        if utc(started) != started or started[:10] > today:
            raise ValueError("Invalid UTC evaluation time")
        seen.add(key)
        events[model].append({
            "date": started[:10], "model": model, "score": normalize_loss(run["cpl"]),
            "ref": f"{run['cpl']} CPL · {key}",
        })
    return {
        "id": "extended", "name": "Precision Chess", "metric": "Inverse loss index",
        "source": BENCHMARK, "credit": CREDIT,
        "about": (
            "Each tile is a model configuration. Lower average centipawn loss per move (CPL) "
            "is better. ISOLINE displays 100 / (100 + CPL) as a percentage, with 50% at one "
            "pawn lost per move. Dates are UTC run starts. The index is not a win rate."
        ),
        "cells": [
            {"id": quote(model, safe=""), "label": model, "group": groups[model], "events": events[model]}
            for model in sorted(events, key=lambda m: (groups[m], m))
        ],
    }


def stage(path, value):
    blob = encode(value)
    if path.is_file() and path.read_bytes() == blob:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(blob)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--refresh", action="store_true", help="Read the official Epoch AI ZIP")
    mode.add_argument("--file", type=Path, help="Parse a saved Epoch AI ZIP")
    mode.add_argument("--snapshot", type=Path, default=SNAPSHOT,
                      help="Read normalized results from an alternate path")
    parser.add_argument("--output", type=Path, default=ROOT / ".temp/work/extended")
    parser.add_argument("--save-snapshot", type=Path, help="Path to stage the aggregate input")
    args = parser.parse_args()
    try:
        if args.refresh or args.file:
            snapshot = extract(download() if args.refresh else args.file.read_bytes())
        else:
            snapshot = json.loads(args.snapshot.read_bytes())
        result = build(snapshot)
        changed = stage(args.output / "extended.json", result)
        if args.save_snapshot:
            stage(args.save_snapshot, snapshot)
        print(json.dumps({"ok": True, "cells": len(result["cells"]), "runs": len(snapshot["runs"]),
                          "sha256": snapshot["sha256"], "changed": changed}))
    except (OSError, KeyError, TypeError, ValueError, OverflowError, csv.Error, BadZipFile) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
