"""Validate versioned map inputs, group published results and pack stable rectangles."""
import calendar
import json
import math
import re
from collections import defaultdict
from datetime import date
from functools import lru_cache
from urllib.parse import urlsplit

from epoch import ROOT, SOURCE, encode

MAPS = ROOT / "data/maps"
ORDER = ["frontier", "benchmarks", "human", "research", "academic", "subjects", "math",
         "engineering", "livebench", "extended", "onet", "demanding", "employment", "skills",
         "gdpval", "economy", "education", "embodied"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def positive(number):
    return type(number) in (float, int) and math.isfinite(number) and number > 0


def pack(items, x=0., y=0., w=1., h=1.):
    """Binary treemap with fixed ordering; weights have no effect on scores."""
    if len(items) == 1:
        items[0].update(x=x, y=y, w=w, h=h)
        return
    total = sum(t.get("weight", 1) for t in items)
    running, best, split = 0, math.inf, 1
    for i, item in enumerate(items[:-1], 1):
        running += item.get("weight", 1)
        if abs(total / 2 - running) < best:
            best, split, ratio = abs(total / 2 - running), i, running / total
    if w * 1.18 >= h:
        pack(items[:split], x, y, w * ratio, h)
        pack(items[split:], x + w * ratio, y, w * (1 - ratio), h)
    else:
        pack(items[:split], x, y, w, h * ratio)
        pack(items[split:], x, y + h * ratio, w, h * (1 - ratio))


def layout(cells):
    if not any("x" in c for c in cells):
        groups = defaultdict(list)
        for c in cells:
            groups[c["group"]].append(c)
        boxes = [{"weight": sum(c.get("weight", 1) for c in group)} for group in groups.values()]
        pack(boxes)
        for group, box in zip(groups.values(), boxes):
            pack(group, **{k: box[k] for k in ("x", "y", "w", "h")})
    active = []
    for c in sorted(cells, key=lambda a: a["x"]):
        x, y, w, h = [c[k] for k in ("x", "y", "w", "h")]
        require(positive(w) and positive(h) and x >= 0 and y >= 0 and x+w <= 1.000001
                and y+h <= 1.000001, f"Invalid bounds for {c['id']}")
        active = [(r, t, b) for r, t, b in active if r > x + 1e-8]
        require(all(y+h <= t+1e-8 or y >= b-1e-8 for _, t, b in active), f"Overlap at {c['id']}")
        active.append((x+w, y, y+h))
    require(abs(sum(c['w']*c['h'] for c in cells) - 1) < 1e-5, "Incomplete map layout")


@lru_cache(maxsize=32)
def validate(blob):
    data = json.loads(blob)
    name, cells = data["id"], data["cells"]
    require(re.fullmatch("[a-z][a-z0-9-]*", name) and cells, "Invalid or empty map")
    for k in ("name", "metric", "source", "credit", "about"):
        require(isinstance(data[k], str) and data[k].strip(), f"Missing {k} on {name}")
    url = urlsplit(data["source"])
    require(url.scheme == "https" and url.hostname, f"Invalid source on {name}")
    seen = set()
    for cell in cells:
        key = cell["id"]
        require(isinstance(key, str) and key.strip() and not any(i in key for i in "/|")
                and key not in seen, f"Bad or duplicate cell in {name}: {key}")
        seen.add(key)
        require(cell["label"].strip() and cell["group"].strip() and positive(cell.get("weight", 1)),
                f"Missing metadata in {name}/{key}")
        require(all(isinstance(i, str) and i.count("/") == 1 for i in cell.get("links", [])),
                f"Invalid link in {name}/{key}")
        events = set()
        for e in cell.get("events", []):
            score = e["score"]
            require(date.fromisoformat(e["date"]).isoformat() == e["date"] and
                    e["model"].strip() and e["ref"].strip() and type(score) in (float, int)
                    and 0 <= score <= 1, f"Invalid observation for {name}/{key}")
            if "n" in e:
                require(type(e["n"]) is int and e["n"] > 0, "Invalid sample size")
            if "url" in e:
                require(urlsplit(e["url"]).scheme == "https", "Invalid evidence URL")
            identity = (e["model"], e["date"], e["ref"])
            require(identity not in events, f"Duplicate observation in {name}/{key}: {identity}")
            events.add(identity)
    layout(cells)
    return data


def month_end(month):
    year, n = map(int, month.split('-'))
    return month + '-' + str(calendar.monthrange(year, n)[1])


def references(atlas):
    # Keep the real population and the assessment denominator on the same record.
    math = atlas["imo"]
    cells = []
    for h in math["human"]:
        dist = next(t for t in h["distributions"] if t["item"] == "total")
        cells.append({
            "id": "imo-" + str(h["edition"]), "label": "IMO " + str(h["edition"]),
            "group": "Mathematical proofs", "unitMax": 42,
            "human": {k: dist[k]/42 for k in ("mean", "p50", "p90")},
            "population": "IMO contestants", "humanN": dist["n"], "humanUrl": h["source"],
            "events": [{"date": min(atlas["snapshot"],month_end(i["document_month"])), "model": i["system"],
                        "score": i["score"]/42, "ref": i["grading"], "url": i["source"]}
                       for i in math["ai"] if i["edition"] == h["edition"]]
        })
    physics = atlas["phybench"]
    cells += [{"id": "phybench", "label": "PHYBench", "group": "Physics",
               "human": {"mean": physics["human"]["mean_accuracy_pct"]/100},
               "humanN": physics["human"]["people"], "humanUrl": physics["source"],
               "population": "Peking University physics students",
               "detail": "Students attempted a sample of problems. Models attempted the full set.",
               "events": [{"date": month_end(physics["document_month"]), "model": i["system"],
                           "score": i["accuracy_pct"]/100, "ref": "PHYBench · Figure 1",
                           "url": physics["source"]} for i in physics["ai"]]}]
    gold = atlas["gdpval"]
    cells += [{"id":"gdpval-gold","label":"GDPval Gold","group":"Professional work",
               "detail":"Expert preference, wins plus full credit for ties. Pooled across occupations.",
               "events":[{"date":month_end(gold["document_month"]), "score":i["win_or_tie_pct"]/100,
                          "model":i["system"], "ref":"GDPval Gold · Figure 5","n":220,
                          "url":"https://arxiv.org/html/2510.04374v1"} for i in gold["ai"]]}]
    return {"id":"human","name":"Human comparisons","metric":"Original score",
            "source":"https://github.com/rezics/isoline/blob/main/research/atlas-2026-12-29/docs/02-Measurement.md",
            "credit":"IMO · PHYBench · OpenAI GDPval. Links to each study appear in the cell details.",
            "about":"Document months use month end, capped at the archive date. IMO scores are fractions of 42 points. PHYBench uses accuracy. GDPval uses expert preference. Only the IMO cohorts have complete percentiles.",
            "cells":cells}


def compile_maps(atlas, override=None):
    # Benchmark runs are stored once, separately, so layout can be reused on backfills.
    cells = [{"id": key, "label": label, "group": "Epoch AI"} for key, label in SOURCE["series"].items()]
    benchmarks = {"id":"benchmarks","name":"Benchmarks","cells":cells,
                  "metric":"Highest mean score","source":SOURCE["source"],
                  "credit":SOURCE["credit"]+" · CC BY 4.0 · "+SOURCE["license"],
                  "about":"First-party evaluations by UTC run start day. Each benchmark has its own protocol. Results may use different tools and budgets."}
    inputs = {p.stem: p.read_bytes() for p in sorted(MAPS.glob("*.json"))}
    if override:
        inputs.update(override)
    for d in (benchmarks, references(atlas)):
        inputs[d['id']] = encode(d)
    maps = {key: validate(blob) for key, blob in inputs.items()}
    keys = {key+'/'+c['id'] for key, m in maps.items() for c in m["cells"]}
    for key, m in maps.items():
        require(m["id"] == key, f"Mismatched map ID {key}")
        for c in m["cells"]:
            for link in c.get("links", []) + ([c["direct"]] if "direct" in c else []):
                require(link in keys, f"Unknown link {link} in {key}/{c['id']}")
    return [maps[i] for i in dict.fromkeys(ORDER+list(maps)) if i in maps]
