"""Build the fixed ISOLINE task map. Only --verify-study uses the network."""

import argparse
import csv
import hashlib
import io
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAPS = ROOT / "data/maps"
TASKS = ROOT / "data/frontier/tasks.txt"
ATLAS = ROOT / "research/atlas-2026-12-29/data/Capability-Maps.json"
REVISION = "9faa5f657fbe597959ca49daaea811200990ec55"
STUDY = f"https://github.com/emollick/onet-tasks/tree/{REVISION}/data"
HASHES = {
    "assignments.csv": "5720ddf89bb314dd8092b8ca0a08c3c4a60b357693d21a04bd0cd645e9fa4671",
    "jobs.csv": "f7a7ae4e345157a2213bc1b49af786d84a8d37d3034947145472d86379120471",
}
LEVELS = {"e": ("onet", "everyday"), "d": ("demanding", "demanding")}
ASSIGNMENT = re.compile(r"([ed])([0-9]+)@(\d{2}-\d{4}\.\d{2})")
SIDE = 4  # Four groups per row and four tasks per row within each group.


def study_rows(name):
    url = f"https://raw.githubusercontent.com/emollick/onet-tasks/{REVISION}/data/{name}"
    with urllib.request.urlopen(url, timeout=60) as response:
        raw = response.read(32 * 1024 * 1024)
    if hashlib.sha256(raw).hexdigest() != HASHES[name]:
        raise ValueError(f"Unexpected study file {name}")
    return csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)


def verify_study(references):
    """Cross-check the exercise locators without retaining prompts, results or titles."""
    jobs = {row["job_code"]: row for row in study_rows("jobs.csv")}
    exercises = {(row["level"], row["onet_task_id"]): row["job_code"]
                 for row in study_rows("assignments.csv")}
    for token in references:
        level, task, code = ASSIGNMENT.fullmatch(token).groups()
        column = LEVELS[level][1]
        if (exercises.get((column, task)) != code or code not in jobs
                or int(jobs[code][column + "_done"]) <= 0):
            raise ValueError(f"Unsupported study reference {token}")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def available_sources():
    """Require actual source observations, even if they start late in playback."""
    atlas = read_json(ATLAS)
    occupations = {r["onet_soc"] for r in atlas["onet"]["occupations"]}
    gdpval = {r["nem_code"] for r in atlas["gdpval"]["occupations"]}
    available = set()
    for name in ("onet", "demanding", "gdpval", "embodied", "subjects", "engineering", "livebench"):
        source = read_json(MAPS / (name + ".json"))
        if source["id"] != name:
            raise ValueError(f"Unexpected map ID for {name}")
        for cell in source["cells"]:
            key = cell["id"]
            if name in ("onet", "demanding") and key not in occupations:
                raise ValueError(f"Unknown O*NET occupation {key}")
            if name == "gdpval" and key not in gdpval:
                raise ValueError(f"Unknown GDPval occupation {key}")
            if any(not e.get("estimated") for e in cell.get("events", [])):
                available.add(f"{name}/{key}")
    return available


def evidence(tokens, label, series, available, references):
    if len(tokens) == 1 and tokens[0].startswith("="):
        key = tokens[0][1:]
        if series.get(key) != label:
            raise ValueError(f"Direct label must match the Epoch series for {label}")
        return {"direct": "benchmarks/" + key}

    links = []
    for token in tokens:
        match = ASSIGNMENT.fullmatch(token)
        if token in series:
            link = "benchmarks/" + token
        else:
            if match:
                level, _, code = match.groups()
                link = LEVELS[level][0] + "/" + code
                references.add(token)
            elif token.startswith(("onet/", "demanding/")):
                raise ValueError(f"Missing exercise ID for {label}")
            else:
                link = token
            if link not in available:
                raise ValueError(f"Unavailable source {link} for {label}")
        if link in links:
            raise ValueError(f"Repeated source {link} for {label}")
        links.append(link)
    return {"links": links} if links else {}


def compile_cells(lines, series, available):
    cells, groups, references = [], [], set()
    ids, labels, direct = set(), set(), set()
    size = SIDE ** 2
    for line in lines:
        if not line.strip():
            continue
        if line.startswith("# "):
            group = line[2:].strip()
            if not group or group in groups or len(cells) != len(groups) * size:
                raise ValueError(f"Invalid group or preceding group size at {group}")
            groups.append(group)
            continue
        key, label, sources, detail = line.split("|")
        if not groups or len(cells) >= len(groups) * size:
            raise ValueError(f"Task outside group at {key}")
        if not re.fullmatch("[a-z][a-z0-9-]*", key) or key in ids:
            raise ValueError(f"Invalid or duplicate ID {key}")
        if not label.strip() or label in labels or not detail.strip():
            raise ValueError(f"Missing detail or invalid label at {key}")
        ids.add(key)
        labels.add(label)
        block, offset = divmod(len(cells), size)
        group_y, group_x = divmod(block, SIDE)
        row, col = divmod(offset, SIDE)
        fields = evidence(sources.split(), label, series, available, references)
        if "direct" in fields:
            direct.add(fields["direct"])
        cells.append({
            "id": key, "label": label, "group": groups[-1],
            "x": (group_x * SIDE + col) / size, "y": (group_y * SIDE + row) / size,
            "w": 1 / size, "h": 1 / size, **fields, "detail": detail,
        })
    if len(groups) != size or len(cells) != size ** 2:
        raise ValueError("Incomplete frontier layout")
    if direct != {"benchmarks/" + key for key in series}:
        raise ValueError("Missing direct benchmark")
    return cells, references


def build(verify=False):
    epoch = read_json(ROOT / "data/epoch.json")
    cells, refs = compile_cells(TASKS.read_text(encoding="utf-8").splitlines(),
                                epoch["series"], available_sources())
    if verify:
        verify_study(refs)
    return {
        "id": "frontier", "name": "Capability frontier", "metric": "Evidence index",
        "about": (
            "Named benchmarks track Epoch AI runs by UTC start day. Other tasks use exploratory "
            "estimates from related results available by the selected date. Occupation simulations "
            "enter on 2026-12-22. Each source has its own scale. The index is neither a human "
            "performance multiple nor a probability of task success."
        ),
        "source": epoch["source"],
        "credit": (
            f"ISOLINE task map v1 · {epoch['credit']} · Claude, overseen by Ethan Mollick, "
            f"Computer tasks from every job, done by AI (2026), {STUDY} · O*NET® 31.0 and 31.1 "
            "Database, USDOL/ETA. ISOLINE linked occupation codes to original task labels. "
            "USDOL/ETA has not approved, endorsed, or tested these modifications. "
            f"CC BY 4.0 {epoch['license']} · OpenAI GDPval categories · "
            "SIMPLER, LIBERO, TIGER-Lab MMLU-Pro, OpenAI MLE-bench and LiveBench via linked maps."
        ),
        "cells": cells,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=MAPS, help="map output directory")
    parser.add_argument("--verify-study", action="store_true",
                        help="verify task IDs and coverage online against the pinned study")
    args = parser.parse_args()
    result = build(args.verify_study)
    body = json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    path = args.output / "frontier.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((body + "\n").encode("utf-8"))
    print(json.dumps({"ok": True, "file": str(path), "cells": len(result["cells"]),
                      "verifiedStudy": args.verify_study}))


if __name__ == "__main__":
    main()
