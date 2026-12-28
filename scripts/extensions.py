"""Build ISOLINE extension maps offline. See docs/extensions.md for source review."""

import argparse
import csv
import html
import json
import re
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "data/extensions"
ATLAS = ROOT / "research/atlas-2026-12-29/data/Capability-Maps.json"
CIP = "https://nces.ed.gov/ipeds/cipcode/browse.aspx?y=56"
CROSSWALK = "CIP2020_SOC2018_Crosswalk.xlsx"
BLS = "https://www.bls.gov/emp/tables/employment-by-major-industry-sector.htm"

# Editorial navigation groups above the official two-digit series.
FIELDS = {
    "Science and mathematics": "01 03 26 27 40 41",
    "Engineering and computing": "04 10 11 14 15",
    "Arts and humanities": "05 09 16 23 24 38 39 50 54",
    "Education and society": "13 19 25 30 42 45 53",
    "Business and public service": "22 28 29 43 44 52",
    "Trades and services": "12 46 47 48 49",
    "Health and recreation": "31 51 60 61",
    "Personal development": "32 33 34 35 36 37",
}


def occupations():
    source = json.loads(ATLAS.read_text(encoding="utf-8"))["employment"]
    return {r["nem_code"]: r["label"] for r in source["occupations"]}


def crosswalk_rows(path):
    """Read the four shared-string columns of the NCES CIP-SOC worksheet."""
    with ZipFile(path) as book:
        sheets = ElementTree.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        if sheets[1].get("name") != "CIP-SOC":
            raise ValueError("Expected CIP-SOC as worksheet 2")
        strings = ["".join(s.itertext()) for s in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ElementTree.fromstring(book.read("xl/worksheets/sheet2.xml"))
        for row in sheet.findall(".//{*}row"):
            cells = row.findall("{*}c")
            if len(cells) != 4 or any(c.get("t") != "s" for c in cells):
                raise ValueError("Expected four text columns in CIP-SOC")
            yield [strings[int(c.findtext("{*}v"))] for c in cells]


def extract_nces(directory, output):
    """Refresh the compact input from the saved CIP 2020 tree and workbook."""
    page = (directory / "browse.html").read_text(encoding="utf-8")
    entries = re.findall(r'title="View this CIP">(\d{2}(?:\.\d{4})?)\) ([^<]+)<', page)
    names = {k: html.unescape(v).strip().rstrip(".") for k, v in entries}
    if len(names) != len(entries):
        raise ValueError("Duplicate CIP codes")
    active = {k for k, v in names.items() if v.lower() != "reserved"}
    programs = {k for k in active if len(k) == 7}
    counts = Counter(k[:2] for k in programs)
    if len(programs) != 2143 or counts.keys() != {k for k in active if len(k) == 2}:
        raise ValueError("Review changed CIP 2020 tree")
    rows = crosswalk_rows(directory / CROSSWALK)
    if next(rows) != ["CIP2020Code", "CIP2020Title", "SOC2018Code", "SOC2018Title"]:
        raise ValueError("CIP-SOC header changed")
    nem = occupations()
    seen = set()
    matches = defaultdict(set)
    for code, _, soc, title in rows:
        if code == "99.9999":  # no matching program
            continue
        if code not in programs or (code, soc) in seen or not re.fullmatch(r"\d\d-\d{4}", soc):
            raise ValueError(f"Unexpected CIP-SOC pair {code} {soc}")
        seen.add((code, soc))
        if soc in nem:
            if re.sub("[^a-z]", "", title.lower()) != re.sub("[^a-z]", "", nem[soc].lower()):
                raise ValueError(f"Review different titles for {soc}")
            matches[code[:2]].add(soc)
    if programs - {k for k, _ in seen} != {"49.0109"} or sum(map(len, matches.values())) != 1211:
        raise ValueError("Review changed CIP-SOC coverage")
    output.mkdir(parents=True, exist_ok=True)
    with (output / "cip.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["id", "title", "programs", "occupations"])
        for code in sorted(counts):
            writer.writerow([code, names[code].capitalize(), counts[code], " ".join(sorted(matches[code]))])


def read_csv(name):
    with (INPUT / name).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def links(row, nem):
    codes = row["occupations"].split()
    if len(set(codes)) != len(codes) or set(codes) - nem.keys():
        raise ValueError(f"Unknown or repeated employment code for {row['id']}")
    return ["employment/" + code for code in codes]


def education(nem):
    groups = {code: group for group, ids in FIELDS.items() for code in ids.split()}
    cells = []
    for row in read_csv("cip.csv"):
        code, count = row["id"], int(row["programs"])
        related = links(row, nem)
        cells.append({
            "id": code, "label": row["title"], "group": groups[code], "weight": count,
            "links": related,
            "detail": f"CIP {code} includes {count} six-digit programs. "
                      f"{len(related)} related occupations match the employment map.",
        })
    if {c["id"] for c in cells} != groups.keys() or sum(c["weight"] for c in cells) != 2143:
        raise ValueError("Incomplete CIP 2020 coverage")
    return {
        "id": "education", "name": "Fields of study",
        "about": "U.S. CIP 2020 series weighted by counts of non-reserved six-digit programs. "
                 "Occupational links describe related skills only. No enrollment, placement or student performance data.",
        "metric": "Related occupational tasks", "source": CIP,
        "credit": "NCES, CIP 2020. NCES and BLS, CIP 2020 to SOC 2018 crosswalk. "
                  "ISOLINE groups series and retains exact matches to the BLS 2025 employment map.",
        "cells": cells,
    }


def economy(nem):
    cells = []
    for row in read_csv("economy.csv"):
        jobs = Decimal(row["jobs_thousands"]) * 1000
        if jobs != int(jobs) or not row["occupations"].strip():
            raise ValueError(f"Invalid industry row {row['id']}")
        basis = f"NAICS {row['naics']}" if row["naics"] else row["sector"]
        cells.append({
            "id": row["id"], "label": row["sector"], "group": row["group"], "weight": int(jobs),
            "links": links(row, nem),
            "detail": f"{basis} had {jobs:,.0f} U.S. wage and salary jobs in 2025. "
                      "Linked occupations illustrate work in this sector.",
        })
    if len(cells) != 21 or sum(c["weight"] for c in cells) != 160_458_500:
        raise ValueError("Review BLS Table 2.1 coverage or units")
    return {
        "id": "economy", "name": "Economic activity",
        "about": "Area reflects U.S. wage and salary jobs in 2025. Public schools and public healthcare "
                 "are in government. Occupational examples support task estimates only. "
                 "They do not measure sector output or jobs at risk.",
        "metric": "Related occupational tasks", "source": BLS,
        "credit": "U.S. Bureau of Labor Statistics, Employment Projections 2025–35, Table 2.1 "
                  "(September 8, 2026). ISOLINE selected illustrative occupations and groups.",
        "cells": cells,
    }


# Keys and column order correspond to the selected tables in robotics.json.
GOOGLE = [("can", "Can pickup"), ("near", "Object proximity"),
          ("drawer", "Drawer opening and closing"), ("apple", "Apple placement in drawer")]
WIDOWX = [("spoon", "Spoon placement"), ("carrot", "Carrot placement"),
          ("blocks", "Block stacking"), ("eggplant", "Eggplant transfer")]
LIBERO = [("spatial", "LIBERO-Spatial"), ("object", "LIBERO-Object"),
          ("goal", "LIBERO-Goal"), ("long", "LIBERO-Long")]
SETUPS = {
    "google-real": ("Google Robot · physical", GOOGLE),
    "widowx-real": ("WidowX · physical", WIDOWX),
    "google-vm": ("Google Robot · visual matching", GOOGLE),
    "google-va": ("Google Robot · variant aggregation", GOOGLE),
    "widowx-vm": ("WidowX · visual matching", WIDOWX),
    "libero": ("LIBERO · simulation", LIBERO),
}


def robot_events(studies):
    events = defaultdict(list)
    seen = set()
    for study in studies:
        paper, day = study["paper"], study["date"]
        if (not re.fullmatch(r"\d{4}\.\d{5}v[1-9]\d*", paper)
                or type(study["page"]) is not int or study["page"] < 1
                or date.fromisoformat(day).isoformat() != day or day > "2026-12-29"):
            raise ValueError(f"Invalid paper version, page or date for {paper}")
        scale = {"fraction": 1, "percent": 100}[study["unit"]]
        for table in study["tables"]:
            setup = table["setup"]
            columns = SETUPS[setup][1]
            counts = table.get("n")
            if counts is not None and (len(counts) != len(columns) or
                                       any(type(n) is not int or n <= 0 for n in counts)):
                raise ValueError(f"Invalid trial counts for {paper}")
            for model, *scores in table["results"]:
                if len(scores) != len(columns) or not model.strip() or (setup, paper, model) in seen:
                    raise ValueError(f"Invalid or duplicate results for {paper} {setup} {model}")
                seen.add((setup, paper, model))
                for i, (key, _) in enumerate(columns):
                    value = scores[i]
                    if type(value) not in (float, int) or not 0 <= value <= scale:
                        raise ValueError(f"Invalid success rate for {paper} {model}")
                    cell = f"{setup}-{key}"
                    event = {
                        "date": day, "score": float(Decimal(str(value)) / scale), "model": model,
                        "ref": f"arXiv:{paper} Table {table['table']} / {cell} / {model}",
                        "url": f"https://arxiv.org/pdf/{paper}#page={study['page']}",
                    }
                    if counts is not None:
                        event["n"] = counts[i]
                    events[cell].append(event)
    return events


def embodied():
    studies = json.loads((INPUT / "robotics.json").read_text(encoding="utf-8"))
    events = robot_events(studies)
    cells = []
    for setup, (group, columns) in SETUPS.items():
        for key, label in columns:
            code = f"{setup}-{key}"
            if not events[code]:
                raise ValueError(f"Missing results for {code}")
            if setup == "libero":
                detail = "Mean success over ten simulated manipulation tasks in this suite."
            elif setup.endswith("-real"):
                detail = "Physical robot trials in the SIMPLER study. Only final success counts."
            else:
                detail = "SIMPLER simulation. Only final success counts. Trial counts can vary by study."
            cells.append({
                "id": code, "label": label, "group": group, "weight": 1, "detail": detail,
                "events": sorted(events[code], key=lambda e: (e["date"], e["ref"])),
            })
    return {
        "id": "embodied", "name": "Robot manipulation",
        "about": "Dates mark the cited arXiv versions. Compare within a task and setup. "
                 "SIMPLER separates hardware from simulation. LIBERO reports simulated suite means. "
                 "Training, sensors and trial counts vary across policies.",
        "metric": "Reported success rate", "source": "https://arxiv.org/abs/2405.05941v1",
        "credit": "X. Li et al. (SIMPLER), Q. Li et al. (CogACT), Kim et al. (OpenVLA and OpenVLA-OFT) "
                  "and Zheng et al. (X-VLA). Selected aggregate results converted to fractions.",
        "papers": [f"https://arxiv.org/abs/{s['paper']}" for s in studies],
        "cells": cells,
    }


def build(output):
    nem = occupations()
    maps = [education(nem), economy(nem), embodied()]
    for view in maps:
        cells = view["cells"]
        if len({c["id"] for c in cells}) != len(cells) or any(
            not re.fullmatch(r"[a-z0-9-]+", c["id"]) or c["weight"] <= 0
            or not c["label"].strip() or not c["group"].strip() for c in cells
        ):
            raise ValueError(f"Invalid or duplicate cells in {view['id']}")
    output.mkdir(parents=True, exist_ok=True)
    for view in maps:
        blob = json.dumps(view, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        (output / (view["id"] + ".json")).write_bytes((blob + "\n").encode("utf-8"))
    return {view["id"]: len(view["cells"]) for view in maps}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="Destination directory (default data/maps for map builds)")
    parser.add_argument("--extract-nces", type=Path, metavar="DIR",
                        help="Extract cip.csv only from saved NCES files. Requires --output.")
    args = parser.parse_args()
    if args.extract_nces:
        if not args.output:
            parser.error("--extract-nces requires --output")
        extract_nces(args.extract_nces, args.output)
        print(json.dumps({"ok": True, "file": str(args.output / "cip.csv")}))
    else:
        print(json.dumps({"ok": True, "cells": build(args.output or ROOT / "data/maps")}))


if __name__ == "__main__":
    main()
