"""Rebuild occupational evidence maps from a reviewed, immutable source revision."""

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import tempfile
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

from check import ATLAS, verify_archive

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data/work/observations.json"
REVISION = "9faa5f657fbe597959ca49daaea811200990ec55"
AS_OF = "2026-12-22"  # UTC commit day, never a claim about the time a task was run.
STUDY = "https://github.com/emollick/onet-tasks"
DIGESTS = {
    "jobs.csv": "f7a7ae4e345157a2213bc1b49af786d84a8d37d3034947145472d86379120471",
    "gdpval_side_by_side.csv": "68be0373dddcb4562a6a5ba63317b26a5723e2533c2e550f9c40d48f7d80ad3a",
}
LEVELS = ("everyday", "demanding")
MODELS = {
    "Claude Opus 4.5": "Claude Opus 4.5",
    "Claude Opus 4.7": "Claude Opus 4.7",
    "claude-opus-5-6": "Claude Opus 5.6",
}
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
BYLINE = (
    f"Claude, overseen by Ethan Mollick (Wharton), Computer tasks from every job, done by AI "
    f"(2026), {STUDY} revision {REVISION[:12]}. ISOLINE aggregated scores under CC BY 4.0 {LICENSE}"
)
ONET = (
    "Includes O*NET® 31.0 (study) and 31.1 (catalog) Database information from the U.S. "
    "Department of Labor, Employment and Training Administration (USDOL/ETA) "
    f"https://www.onetcenter.org/database.html under CC BY 4.0 {LICENSE} "
    "O*NET® is a trademark of USDOL/ETA. ISOLINE linked titles and codes to study grades. "
    "USDOL/ETA has not approved, endorsed, or tested these modifications."
)


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


def write_if_changed(path, data):
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(data)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    return True


def fetch(name):
    url = f"https://raw.githubusercontent.com/emollick/onet-tasks/{REVISION}/data/{name}"
    with urllib.request.urlopen(url, timeout=45) as response:
        content = response.read(4 * 1024 * 1024)
    if hashlib.sha256(content).hexdigest() != DIGESTS[name]:
        raise ValueError(f"Check revision or digest of {name}")
    return csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True)


def title(value):
    # Ignore case, whitespace and punctuation only. Do not match on prefixes.
    return re.sub("[^a-z0-9]", "", value.casefold())


def job_counts(rows, catalog):
    jobs, families = {}, {}
    for row in rows:
        code = row["job_code"]
        if code in jobs or code not in catalog or title(row["job"]) != title(catalog[code]):
            raise ValueError(f"Unknown, mismatched or duplicate occupation {code}")
        family = row["job_family"].strip()
        if not family or families.setdefault(code[:2], family) != family:
            raise ValueError(f"Unexpected occupation family {code}")
        result = {}
        for level in LEVELS:
            n = int(row[level + "_done"])
            value = row[level + "_no_human_effort_needed"]
            # A zero numerator is a genuine result. No attempts means no result.
            passed = int(value) if n else None
            if n < 0 or n > int(row["computer_tasks"]) or (n == 0 and value != ""):
                raise ValueError(f"Invalid {level} sample size for {code}")
            if n and not 0 <= passed <= n:
                raise ValueError(f"Invalid {level} passed count for {code}")
            if n:
                result[level] = [passed, n]
        jobs[code] = result
    if jobs.keys() != catalog.keys():
        raise ValueError("Incomplete occupation table")
    return families, jobs


def vote_counts(rows, labels):
    """Pool equal-sized, fully observed three-ballot panels for each occupation and system."""
    panels = defaultdict(dict)
    occupations = {}
    for row in rows:
        model = row["ai_work_by"]
        code = labels[title(row["occupation"])]
        task = row["gdpval_task_id"]
        if not task or occupations.setdefault(task, code) != code or model not in MODELS:
            raise ValueError("Unrecognized GDPval request, occupation or model")
        votes = panels[task, model]
        judge, preference = int(row["vote"]), int(row["preference"])
        if judge in votes or judge not in (1, 2, 3) or preference not in range(-2, 3):
            raise ValueError("Invalid or duplicate GDPval ballot")
        votes[judge] = preference
    results = {}
    for (task, model), votes in panels.items():
        if len(votes) != 3:
            raise ValueError(f"Incomplete panel for {task} and {model}")
        totals = results.setdefault(occupations[task], {}).setdefault(model, [0, 0, 0])
        for vote in votes.values():
            totals[0 if vote > 0 else 1 if vote == 0 else 2] += 1  # win, tie, loss
    return len(occupations), results


def extract(catalog, gdp):
    families, jobs = job_counts(fetch("jobs.csv"), catalog)
    labels = {title(row["label"]): row["id"] for row in gdp}
    if len(labels) != len(gdp):
        raise ValueError("Ambiguous GDPval titles")
    requests, votes = vote_counts(fetch("gdpval_side_by_side.csv"), labels)
    return {
        "schema": 1, "source": STUDY, "revision": REVISION, "commitDay": AS_OF,
        "sha256": DIGESTS, "credit": BYLINE + " " + ONET,
        "families": families, "jobs": jobs, "requests": requests, "votes": votes,
    }


def check(data, catalog, gdp):
    if (data["schema"] != 1 or data["source"] != STUDY or data["revision"] != REVISION
            or data["commitDay"] != AS_OF or data["sha256"] != DIGESTS):
        raise ValueError("Unrecognized work snapshot")
    jobs = data["jobs"]
    if jobs.keys() != catalog.keys() or not data["votes"].keys() <= {row["id"] for row in gdp}:
        raise ValueError("Snapshot keys differ from the reviewed catalogs")
    completed, observed, passed = Counter(), Counter(), Counter()
    for fields in jobs.values():
        for level, (yes, n) in fields.items():
            if (level not in LEVELS or type(yes) != int or type(n) != int
                    or not 0 <= yes <= n or n == 0):
                raise ValueError("Invalid occupation counts")
            passed[level] += yes
            completed[level] += n
            observed[level] += 1
    # Pinned source-specific controls protect against partial refreshes and metric drift.
    if [(observed[k], completed[k], passed[k]) for k in LEVELS] != [(806, 5324, 2766), (806, 5319, 605)]:
        raise ValueError("Unexpected completion totals")
    totals = Counter()
    for panel in data["votes"].values():
        for model, counts in panel.items():
            if (model not in MODELS or len(counts) != 3
                    or not all(type(x) == int and x >= 0 for x in counts)
                    or sum(counts) == 0 or sum(counts) % 3):
                raise ValueError("Invalid GDPval panel")
            totals[model] += sum(counts)
    if (data["requests"] != 98 or len(data["votes"]) != 36
            or [totals[m] for m in MODELS] != [294, 285, 279]):
        raise ValueError("Unexpected GDPval totals")


def match(employment, catalog):
    """Conservative proxies. Neither SOC suffix removal nor text similarity alone suffices."""
    names = Counter(title(name) for name in catalog.values())
    origins = Counter(title(o["label"]) for o in employment)
    result = {}
    for row in employment:
        code = row["nem_code"]
        name = title(row["label"])
        target = code + ".00"
        if names[name] == origins[name] == 1 and title(catalog.get(target, "")) == name:
            result[code] = target
    return result


def assignment_map(data, catalog, level):
    cells = []
    for code in sorted(catalog):
        cell = {"id": code, "label": catalog[code], "group": data["families"][code[:2]]}
        if level in data["jobs"][code]:
            passed, n = data["jobs"][code][level]
            cell["events"] = [{
                "date": AS_OF, "score": passed / n, "model": "Claude Opus 5.6", "n": n,
                "ref": f"jobs.csv · {code} · {level} · {passed}/{n}",
            }]
        cells.append(cell)
    return {
        "id": "onet" if level == "everyday" else "demanding",
        "name": f"{level.capitalize()} computer tasks",
        "about": (
            f"Share of completed {level} simulations judged to need no further human effort. "
            "Claude Opus 5.6 designed, attempted and graded this computer-only sample. "
            "Small samples can produce extreme values. Dates follow the study commit."
        ),
        "metric": "AI-graded pass rate",
        "source": f"{STUDY}/blob/{REVISION}/data/jobs.csv",
        "credit": BYLINE + " " + ONET,
        "cells": cells,
    }


def gdpval_map(data, layout):
    cells = []
    for item in layout:
        code = item["id"]
        events = []
        for model, (wins, ties, losses) in sorted(data["votes"].get(code, {}).items()):
            ballots = wins + ties + losses
            events.append({
                "date": AS_OF, "score": (wins + 0.5 * ties) / ballots,
                "model": MODELS[model], "n": ballots // 3,
                "ref": f"gdpval_side_by_side.csv · {item['label']} · {model} · {wins}W {ties}T {losses}L",
            })
        cells.append({**item, **({"events": events} if events else {})})
    return {
        "id": "gdpval", "name": "Professional work",
        "about": (
            "AI judges compared model outputs with professional work on a subset of GDPval. "
            "Each request received three votes, with half credit for ties. System samples differ. "
            "Dates follow the secondary study commit. Official expert scores are separate."
        ),
        "metric": "AI-judged pairwise preference",
        "source": f"{STUDY}/blob/{REVISION}/data/gdpval_side_by_side.csv",
        "credit": (BYLINE + " Occupational categories from OpenAI GDPval "
                   "https://openai.com/index/gdpval/ and U.S. Bureau of Labor Statistics codes."),
        "cells": cells,
    }


def linked_maps(data, catalog, source, layout):
    roles = {row["nem_code"]: row for row in source["occupations"]}
    matched = match(roles.values(), catalog)
    credit = f"U.S. Bureau of Labor Statistics, {source['vintage']}. {BYLINE} {ONET}"
    employment = []
    for item in layout:
        code = item["id"]
        cell = {**item, "group": data["families"][code[:2]],
                "weight": roles[code]["employment_thousands"]}
        if code in matched:
            cell["links"] = ["onet/" + matched[code]]
        employment.append(cell)
    yield {
        "id": "employment", "name": "US employment",
        "about": (
            "Area represents 2025 employment in thousands. Estimates link matching codes and "
            "titles to AI-graded everyday computer simulations. They cover only the sampled "
            "tasks and cannot measure job displacement."
        ),
        "metric": "Estimated computer task pass rate", "source": source["employment_source"],
        "credit": credit, "cells": employment,
    }
    skills = []
    for i, skill in enumerate(source["skills"]):
        links = [
            "onet/" + target for code, target in sorted(matched.items())
            if not roles[code]["imputed"] and roles[code]["importance"][i] >= 4
            and "everyday" in data["jobs"][target]
        ]
        skills.append({"id": skill["id"], "label": skill["label"],
                       "group": "Occupational skills", "links": links})
    yield {
        "id": "skills", "name": "Occupational skills",
        "about": (
            "Estimates describe everyday computer simulations in occupations where BLS rates "
            "the skill at least 4 out of 5. Imputed ratings are excluded. These tasks do not "
            "test the skill itself or measure time spent on it."
        ),
        "metric": "Related computer task pass rate", "source": source["source"],
        "credit": credit, "cells": skills,
    }


def compile_maps(output, refresh=False, save_snapshot=None, snapshot=SNAPSHOT):
    verify_archive()
    sources = json.loads((ATLAS / "data/Capability-Maps.json").read_bytes())
    layouts = json.loads((ATLAS / "derived/layouts.json").read_bytes())
    catalog = {row["onet_soc"]: row["label"] for row in sources["onet"]["occupations"]}
    gdp = layouts["gdpval"]["cells"]
    data = extract(catalog, gdp) if refresh else json.loads(snapshot.read_bytes())
    check(data, catalog, gdp)
    maps = [assignment_map(data, catalog, level) for level in LEVELS]
    maps += [gdpval_map(data, gdp)]
    maps += list(linked_maps(data, catalog, sources["employment"], layouts["employment"]["cells"]))
    if save_snapshot:
        write_if_changed(save_snapshot, encode(data))
    report = {}
    for obj in maps:
        path = output / (obj["id"] + ".json")
        report[obj["id"]] = {
            "cells": len(obj["cells"]),
            "observed": sum(bool(c.get("events")) for c in obj["cells"]),
            "linked": sum(bool(c.get("links")) for c in obj["cells"]),
            "changed": write_if_changed(path, encode(obj)),
        }
    return {"revision": REVISION, "maps": report}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / ".temp/work/maps",
                        help="Directory for the five map JSON files")
    parser.add_argument("--refresh", action="store_true",
                        help="Fetch two verified CSVs from the pinned public study")
    parser.add_argument("--snapshot", type=Path, default=SNAPSHOT,
                        help="Read the normalized counts from an alternate path")
    parser.add_argument("--save-snapshot", type=Path,
                        help="Explicit destination for the normalized count snapshot")
    args = parser.parse_args()
    try:
        result = compile_maps(args.output, args.refresh, args.save_snapshot, args.snapshot)
        print(json.dumps({"ok": True, **result}))
    except (OSError, KeyError, TypeError, ValueError, csv.Error) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
