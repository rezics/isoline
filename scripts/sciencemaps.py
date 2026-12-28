"""Rebuild approved science maps offline or stage fresh public scoreboard aggregates."""

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.request
from collections import Counter
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

from check import verify_archive

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "research/atlas-2026-12-29/derived/layouts.json"
SOURCE = ROOT / "data/science/aggregates.json"
HF = "https://huggingface.co"
TIGER = "TIGER-Lab/mmlu_pro_leaderboard_submission"
MLE = "3f3a50b15ed3a7362562dd3153bae373dde8f4d5"
LIVE = "https://livebench.ai"
LIVE_CREDIT = ("LiveBench · https://livebench.ai/ · CC BY 4.0 "
               "https://creativecommons.org/licenses/by/4.0/ · Selected suite scores converted to fractions.")
SUBJECTS = {
    "Biology": "Life sciences", "Business": "Business and society",
    "Chemistry": "Physical sciences", "Computer Science": "Technology",
    "Economics": "Business and society", "Engineering": "Technology",
    "Health": "Life sciences", "History": "Humanities", "Law": "Business and society",
    "Math": "Formal sciences", "Philosophy": "Humanities", "Physics": "Physical sciences",
    "Psychology": "Business and society", "Other": "Other",
}
SPLITS = {"low": 22, "medium": 38, "high": 15}
# Each cohort is an independent question set. Preserve IDs when adding a release.
MATH_EDITIONS = ("20240624", "20241125", "20250530", "20251125", "20260108", "20260625")
V2_EDITIONS = ("20261014", "20261025", "20261106", "20261216")
MATH_NAMES = {"AMPS_Hard": "AMPS Hard", "integrals_with_game": "Integrals",
              "math_comp": "Competition math", "olympiad": "Olympiad"}
V2_NAMES = {"long_agentic": "Long agent tasks", "reasoning": "Reasoning", "coding": "Coding",
            "browser": "Browser use", "data_analysis": "Data analysis",
            "research": "Research", "design": "Design"}


def compact(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n"


def save(path, value):
    payload = compact(value).encode("utf-8")
    if path.exists() and path.read_bytes() == payload:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(payload)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)
    return True


def checked_day(value):
    if date.fromisoformat(value).isoformat() != value or value > datetime.now(timezone.utc).date().isoformat():
        raise ValueError(f"Unexpected UTC day {value}")
    return value


def score(value, percent=False):
    number = float(value)
    if not 0 <= number <= (100 if percent else 1):
        raise ValueError(f"Invalid score {value!r}")
    return round(number / 100, 8) if percent else number


def fetch(url):
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "ISOLINE/1.0 (scoreboard metadata)"})
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read(4_000_001)
                modified = response.headers.get("Last-Modified")
            if len(raw) > 4_000_000:
                raise ValueError(f"Unexpected response size for {url}")
            return raw.decode("utf-8-sig"), hashlib.sha256(raw).hexdigest(), modified
        except OSError:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def field_rows():
    # Fetch IDs and labels only. Sort locally so publication counts cannot rearrange cells.
    rows = []
    for page in (1, 2):
        url = f"https://api.openalex.org/subfields?page={page}&per_page=200&select=id,display_name,field,domain"
        result = json.loads(fetch(url)[0])
        if result["meta"]["count"] != 252:
            raise ValueError("OpenAlex hierarchy changed. Review links and version the layout.")
        for item in result["results"]:
            key = item["id"].rsplit("/", 1)[1]
            rows.append([key, item["display_name"], item["field"]["display_name"],
                         item["domain"]["display_name"]])
    return sorted(rows)


def subject_rows(table):
    reader = csv.DictReader(io.StringIO(table))
    fields = reader.fieldnames or []
    if not {"Data Source", "Models", *SUBJECTS}.issubset(fields) or len(set(fields)) != len(fields):
        raise ValueError("MMLU-Pro schema changed")
    data = {}
    for line, row in enumerate(reader, 2):
        if row["Data Source"].strip().casefold() != "tiger-lab":
            continue
        model = row["Models"].strip()
        if not model or model in data or None in row or None in row.values():
            raise ValueError(f"Invalid TIGER-Lab row {line}")
        data[model] = ([score(row[k]) for k in SUBJECTS], line)
    if not data:
        raise ValueError("No TIGER-Lab measurements")
    return data


def subject_snapshots():
    # Last upstream commit in each UTC month. Do not invent benchmark execution dates.
    monthly = {}
    for page in range(20):
        url = f"{HF}/api/datasets/{TIGER}/commits/main?p={page}&limit=100"
        commits = json.loads(fetch(url)[0])
        for commit in commits:
            day = checked_day(commit["date"][:10])
            if day >= "2024-07-01":  # first sampled version carrying the source column
                monthly.setdefault(day[:7], [day, commit["id"]])
        if len(commits) < 100 or commits[-1]["date"] < "2024-07":
            break
    else:
        raise ValueError("Missing early MMLU-Pro history")
    return [monthly[k] for k in sorted(monthly)]


def collect_subjects():
    releases, seen = [], {}
    releases_to_check = subject_snapshots()
    if not releases_to_check:
        raise ValueError("Missing MMLU-Pro releases")
    for day, rev in releases_to_check:
        text, digest, _ = fetch(f"{HF}/datasets/{TIGER}/raw/{rev}/results.csv")
        releases.append([day, rev, digest])
        latest = subject_rows(text)
        for model, (values, line) in latest.items():
            seen.setdefault((model, tuple(values)), [day, rev[:12], line])
    # Only current rows survive corrections and withdrawals. For an exact
    # model and score vector use its earliest publication in the sampled history.
    rows = [[model, *seen[(model, tuple(vals))], vals]
            for model, (vals, _) in sorted(latest.items())]
    return {"columns": list(SUBJECTS), "versions": releases, "rows": rows}


def plain(text):
    text = re.sub(r"\[\^\d+\]", "", text)
    text = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", text)
    return " ".join(text.replace("<br>", " ").split())


def collect_engineering():
    text, digest, _ = fetch(f"https://raw.githubusercontent.com/openai/mle-bench/{MLE}/README.md")
    main = text.split("## Leaderboard\n", 1)[1].split("### Additional Leaderboard Submissions")[0]
    if "| Low == Lite (%) | Medium (%) | High (%) | All (%) |" not in main:
        raise ValueError("Upstream MLE-Bench header changed")
    rows = []
    for row in main.splitlines():
        if not row.startswith("| ") or row.startswith("| Agent"):
            continue
        agent, model, low, medium, high, _, hours, day, _, _ = map(plain, row.strip("|").split("|"))
        system = f"{agent} · {model} · {int(hours)}h"
        splits = [score(v.split("±")[0], True) for v in (low, medium, high)]
        rows.append([system, checked_day(day), splits])
    if len(rows) != 28:
        raise ValueError("Unexpected MLE-bench main table size")
    return {"version": MLE, "sha256": digest, "rows": rows}


def collect_live(edition, math, previous):
    if math:
        key = datetime.strptime(edition, "%Y%m%d").strftime("%Y_%m_%d")
        table = f"/v1/table_{key}.csv"
        categories = f"/v1/categories_{key}.json"
    else:
        table, categories = f"/data/{edition}/table.csv", f"/data/{edition}/categories.json"
    groups = json.loads(fetch(LIVE + categories)[0])
    keys = groups["Mathematics"] if math else list(V2_NAMES)
    if math and (not keys or not set(keys) <= set(MATH_NAMES)):
        raise ValueError("Unexpected mathematics tasks")
    if not math and sorted(x for g, names in groups.items() if not g.startswith("_") for x in names) != sorted(keys):
        raise ValueError("Review the changed LiveBench v2 suites")
    body, digest, modified = fetch(LIVE + table)
    # A question-set release can contain later backfills. Bind publication to the
    # aggregate file, preserving its earlier timestamp if only HTTP metadata changed.
    if previous and previous["sha256"] == digest:
        day = previous["date"]
    else:
        if not modified:
            raise ValueError(f"No verifiable date for LiveBench edition {edition}")
        day = parsedate_to_datetime(modified).astimezone(timezone.utc).date().isoformat()
    if checked_day(day).replace("-", "") < edition:
        raise ValueError("Scoreboard predates its benchmark edition")
    reader = csv.DictReader(io.StringIO(body))
    if not {"model", *keys}.issubset(reader.fieldnames or []):
        raise ValueError("Unexpected LiveBench columns")
    rows = []
    for row in reader:
        model = row["model"].strip()
        # This published row is short by three fields. Its score alignment is uncertain.
        if edition == "20260108" and model == "nemotron-3-super-120b-a12b" and None in row.values():
            continue
        if not model or None in row or None in row.values():
            raise ValueError("Invalid LiveBench row")
        values = [None if row[k].strip().lower() in ("", "n/a") else score(row[k], True)
                  for k in keys]
        rows.append([model, values])
    if not rows or len({name for name, _ in rows}) != len(rows):
        raise ValueError("Invalid LiveBench model list")
    return {"file": table, "sha256": digest, "date": day, "columns": keys, "rows": rows}


def refresh(previous):
    live = {k: collect_live(k, k in MATH_EDITIONS, previous.get("live", {}).get(k))
            for k in (*MATH_EDITIONS, *V2_EDITIONS)}
    return {"fields": field_rows(), "tiger": collect_subjects(),
            "mle": collect_engineering(), "live": live}


# These are editorial task analogues, used only by the estimate layer.
# Group membership by itself (e.g. all of physics) is insufficient.
ACADEMIC_LINKS = {
    "subjects/history": "1202 1207",
    "subjects/philosophy": "1207 1211",
    "subjects/biology": "1100 1103 1105 1110 1307 1309 1311 1312 1314 2303",
    "subjects/business": "1402 1403 1404 1405 1406 1407 1408 1802 1803 2003",
    "subjects/chemistry": "1303 1503 1508 1602 1603 1604 1605 1606 1607 2304 2505",
    "subjects/physics": "1304 1507 1606 1607 1908 2206 2211 2610 3102 3103 3104 3106 3107 3109",
    "subjects/computer-science": "1404 1702 1703 1705 1706 1708 1710 1712 1802 2614",
    "subjects/economics": "1402 1410 2000 2002 2003",
    "subjects/engineering": "2102 2200 2202 2203 2205 2206 2207 2208 2209 2210 2211 2215 2305 2500",
    "subjects/health": "2702 2713 2714 2737 2739 3600 3608",
    "subjects/law": "3308",
    "subjects/math": "1703 1804 2602 2604 2605 2607 2608 2610 2611 2612 2613 2614",
    "subjects/psychology": "1407 2805 3200 3202 3204 3205 3206 3207",
    "benchmarks/math_level_5": "2602 2607 2608",
    "benchmarks/swe_bench_verified": "1712",
    "engineering/low": "1702 1706 1707",
    "livebench/coding": "1712",
    "livebench/data_analysis": "1804 2613",
}
RESEARCH_LINKS = {
    "subjects/computer-science": "cs.AI cs.AR cs.CC cs.CE cs.DB cs.DC cs.DM cs.DS cs.FL cs.IR cs.LG cs.LO cs.NI cs.OS cs.PL cs.SE",
    "subjects/economics": "econ.EM econ.GN econ.TH q-fin.GN q-fin.MF q-fin.ST",
    "subjects/business": "q-fin.GN q-fin.PM q-fin.RM",
    "subjects/physics": "math-ph cond-mat.stat-mech physics.app-ph physics.atom-ph physics.bio-ph physics.chem-ph physics.class-ph physics.flu-dyn physics.gen-ph physics.optics quant-ph",
    "subjects/engineering": "eess.SP eess.SY physics.app-ph physics.flu-dyn",
    "subjects/chemistry": "physics.chem-ph physics.atom-ph q-bio.BM",
    "subjects/biology": "q-bio.BM q-bio.CB q-bio.GN q-bio.PE q-bio.SC q-bio.TO",
    "subjects/math": "cs.DM cs.LO math.CA math.CO math.GM math.GR math.LO math.NA math.NT math.OC math.PR math.ST q-fin.MF stat.AP stat.CO stat.ME",
    "benchmarks/math_level_5": "math.CO math.GM math.NT math.PR",
    "benchmarks/swe_bench_verified": "cs.SE",
    "engineering/low": "cs.LG cs.CV stat.ML",
    "engineering/medium": "cs.LG stat.ML",
    "livebench/coding": "cs.SE cs.PL",
    "livebench/data_analysis": "cs.DB physics.data-an stat.AP stat.CO",
    "human/phybench": "physics.class-ph physics.gen-ph physics.optics",
}


def link_cells(cells, associations):
    index = {cell["id"]: cell for cell in cells}
    for target, keys in associations.items():
        for key in keys.split():
            index[key].setdefault("links", []).append(target)
    return cells


def academic_map(rows):
    if (len(rows) != 252 or len({r[0] for r in rows}) != 252
            or len({r[2] for r in rows}) != 26 or len({r[3] for r in rows}) != 4):
        raise ValueError("Incomplete OpenAlex taxonomy")
    counts = Counter(r[2] for r in rows)
    cells = [{"id": key, "label": name, "group": field, "detail": domain,
              "weight": 1 / counts[field]} for key, name, field, domain in rows]
    return {
        "id": "academic", "name": "Academic fields",
        "about": "Equal area for each OpenAlex field, divided among its subfields. "
                 "Links suggest related tests for estimates only. They do not measure research ability.",
        "source": "https://help.openalex.org/data/subfields/",
        "credit": "OpenAlex · CC0 · 252 subfields, 26 fields and four domains. ISOLINE selected the analogues.",
        "metric": "Related test score", "cells": link_cells(cells, ACADEMIC_LINKS),
    }


def research_map():
    verify_archive()
    cells = json.loads(ARCHIVE.read_bytes())["research"]["cells"]
    if len(cells) != 149:
        raise ValueError("Unexpected arXiv layout")
    for cell in cells:
        cell["weight"] = cell["w"] * cell["h"]
    return {
        "id": "research", "name": "Research areas",
        "about": "Equal area for each of eight arXiv groups, divided among unique categories. "
                 "The estimates describe related tests. Unmapped categories remain unknown.",
        "source": "https://arxiv.org/category_taxonomy",
        "credit": "arXiv taxonomy · Atlas 2026-12-29 · Six aliases merged. ISOLINE selected the analogues.",
        "metric": "Related test score", "cells": link_cells(cells, RESEARCH_LINKS),
    }


def event(day, model, value, locator, url):
    return {"date": checked_day(day), "score": score(value), "model": model,
            "ref": locator, "url": url}


def subjects_map(data):
    if data["columns"] != list(SUBJECTS) or not data["versions"]:
        raise ValueError("MMLU-Pro topic mismatch")
    revisions = {(d, rev[:12]): rev for d, rev, _ in data["versions"]}
    cells = [{"id": label.lower().replace(" ", "-"), "label": label,
              "group": group, "events": []} for label, group in SUBJECTS.items()]
    for model, day, tag, line, scores in data["rows"]:
        if len(scores) != len(cells):
            raise ValueError(f"Missing MMLU-Pro topics for {model}")
        rev = revisions[day, tag]
        url = f"{HF}/datasets/{TIGER}/blob/{rev}/results.csv"
        for cell, value in zip(cells, scores):
            locator = f"results.csv · {tag} · row {line} · {cell['label']}"
            cell["events"].append(event(day, model, value, locator, url))
    return {
        "id": "subjects", "name": "Subject knowledge",
        "about": "MMLU-Pro multiple-choice accuracy. Includes current TIGER-Lab rows only. "
                 "Dates mark the earliest matching monthly leaderboard sample, from July 2024 onward.",
        "metric": "Subject accuracy", "source": f"{HF}/datasets/{TIGER}",
        "credit": "TIGER-Lab · MMLU-Pro · Apache-2.0 https://www.apache.org/licenses/LICENSE-2.0 "
                  "· Subject columns extracted and dated by revision.",
        "cells": cells,
    }


def engineering_map(data):
    url = f"https://github.com/openai/mle-bench/blob/{data['version']}/README.md#leaderboard"
    cells = [{"id": split, "label": split.title() + " complexity", "group": "MLE-bench",
              "detail": f"{n} competitions in this split.", "events": []}
             for split, n in SPLITS.items()]
    for system, day, scores in data["rows"]:
        if len(scores) != len(cells):
            raise ValueError("Malformed MLE-bench split row")
        for cell, value in zip(cells, scores):
            ref = f"Main leaderboard · {cell['id']} · {system}"
            cell["events"].append(event(day, system, value, ref, url))
    return {
        "id": "engineering", "name": "ML engineering",
        "metric": "Competition medal rate", "source": url,
        "credit": f"OpenAI · MLE-bench · MIT https://github.com/openai/mle-bench/blob/{data['version']}/LICENSE "
                  "· Main leaderboard split means converted to fractions.",
        "about": "Share of competitions reaching a medal threshold, averaged across runs. "
                 "Dates follow the main leaderboard. Agents, budgets and seed handling vary.",
        "cells": cells,
    }


def live_map(versions, math):
    editions = MATH_EDITIONS if math else V2_EDITIONS
    names = MATH_NAMES if math else V2_NAMES
    initial_latest = "20260625" if math else "20261216"
    cells = []
    for edition in reversed(editions):
        table = versions[edition]
        label = datetime.strptime(edition, "%Y%m%d").date().isoformat()
        for i, column in enumerate(table["columns"]):
            # One fixed cell per suite and question-set edition. In particular, the
            # design rubric and coding suite changed for LiveBench 2 on 2026-12-16.
            key = column if edition == initial_latest else f"{column}-{edition}"
            url = LIVE + table["file"]
            events = []
            for row, (model, values) in enumerate(table["rows"], 2):
                if len(values) != len(table["columns"]):
                    raise ValueError("Missing LiveBench field")
                if values[i] is not None:
                    ref = f"{edition} · {column} · row {row}"
                    events.append(event(table["date"], model, values[i], ref, url))
            cells.append({"id": key, "label": names[column] + " · " + label[2:].replace("-", "."),
                          "group": "Edition " + label, "events": events})
    about = ("LiveBench v1 mathematics." if math else
             "LiveBench v2. A failed measurement can receive zero under the published rules.")
    return {
        "id": "math" if math else "livebench",
        "name": "Math challenges" if math else "LiveBench 2",
        "metric": "Suite score", "source": LIVE + "/", "credit": LIVE_CREDIT,
        "about": about + " Labels identify test editions. Backfills can be newer than the questions. "
                 "The timeline uses the dated score file. Compare systems within one edition.",
        "cells": cells,
    }


def build(data):
    maps = [research_map(), academic_map(data["fields"]), subjects_map(data["tiger"]),
            engineering_map(data["mle"]), live_map(data["live"], True), live_map(data["live"], False)]
    for view in maps:
        for cell in view["cells"]:
            if "events" not in cell:
                continue
            events = cell["events"]
            if not events or len({e["model"] for e in events}) != len(events):
                raise ValueError(f"Missing or duplicate model for {view['id']}/{cell['id']}")
            events.sort(key=lambda e: (e["date"], e["model"]))
    return maps


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="Directory for staged map JSON")
    parser.add_argument("--snapshot", type=Path, default=SOURCE, help="Reviewed aggregates file")
    parser.add_argument("--refresh", action="store_true", help="Fetch current approved score tables")
    parser.add_argument("--save-source", "--save-snapshot", type=Path,
                        help="Write compact aggregate inputs for review")
    args = parser.parse_args()
    try:
        data = json.loads(args.snapshot.read_bytes())
        if args.refresh:
            data = refresh(data)
        maps = build(data)
        args.output.mkdir(parents=True, exist_ok=True)
        if args.save_source:
            save(args.save_source, data)
        report = {}
        for view in maps:
            dest = args.output / (view["id"] + ".json")
            changed = save(dest, view)
            report[view["id"]] = {"cells": len(view["cells"]), "changed": changed,
                                  "events": sum(len(c.get("events", [])) for c in view["cells"])}
        print(compact({"ok": True, "maps": report}), end="")
    except (ValueError, OSError, TypeError, KeyError, IndexError, csv.Error) as exc:
        print(compact({"ok": False, "error": str(exc)}), end="")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
