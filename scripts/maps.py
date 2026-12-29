"""Validate versioned map inputs, group published results and pack stable rectangles."""
import json
import math
import re
from collections import defaultdict
from datetime import date
from functools import lru_cache
from urllib.parse import urlsplit

from epoch import ROOT, SOURCE, encode

MAPS = ROOT / "data/maps"
ORDER = ["frontier", "benchmarks", "human", "professions", "research", "academic", "subjects", "math",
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
        if "series" in cell:
            require(name in ("human", "professions")
                    and (key, cell["series"]) == ("gpqa-diamond", "benchmarks/gpqa_diamond")
                    and ("human" in cell or "opponent" in cell) and not cell.get("direct") and not cell.get("links"),
                    f"Unreviewed measurement series in {name}/{key}")
        if name == "professions" or "opponent" in cell:
            ref = cell.get("opponent", {})
            require(name == "professions" and "human" not in cell
                    and isinstance(ref, dict) and ref.get("kind") in {"pro", "elite", "team", "contest", "assisted"}
                    and type(ref.get("value")) in (int, float)
                    and type(ref.get("best", 1)) in (int, float)
                    and 0 <= ref["value"] <= ref.get("best", 1) <= 1
                    and cell.get("population", "").strip() and cell.get("humanRef", "").strip()
                    and urlsplit(cell.get("humanUrl", "")).scheme == "https"
                    and ("humanN" not in cell or type(cell["humanN"]) is int and cell["humanN"] > 0),
                    f"Invalid opponent in {name}/{key}")
        if "human" in cell:
            stats = cell["human"]
            require(isinstance(stats, dict) and "mean" in stats and stats.keys() <= {"mean", "p50", "p90"}
                    and all(type(v) in (int, float) and 0 <= v <= 1 for v in stats.values())
                    and stats.get("p50", 0) <= stats.get("p90", 1), f"Invalid human reference for {key}")
            require(cell.get("population", "").strip() and urlsplit(cell.get("humanUrl", "")).scheme == "https"
                    and ("humanN" not in cell or type(cell["humanN"]) is int and cell["humanN"] > 0),
                    f"Missing or invalid reference group for {key}")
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
            if name == "professions":
                require("estimated" not in e or type(e["estimated"]) is bool,
                        f"Invalid estimate flag for {key}")
                if "win" in e or "tie" in e:
                    require(all(type(e.get(k)) in (int, float) and 0 <= e[k] <= 1
                                for k in ("win", "tie")) and e["win"] + e["tie"] <= 1
                            and cell["opponent"]["value"] == .5
                            and math.isclose(score, e["win"] + .5 * e["tie"],
                                             abs_tol=.013 if e.get("estimated") else 1e-8),
                            f"Invalid preference for {key}")
            identity = (e["model"], e["date"], e["ref"])
            require(identity not in events, f"Duplicate observation in {name}/{key}: {identity}")
            events.add(identity)
    layout(cells)
    return data


def compile_maps(override=None):
    # Benchmark runs are stored once, separately, so layout can be reused on backfills.
    cells = [{"id": key, "label": label, "group": "Epoch AI"} for key, label in SOURCE["series"].items()]
    benchmarks = {"id":"benchmarks","name":"Benchmarks","cells":cells,
                  "metric":"Highest mean score","source":SOURCE["source"],
                  "credit":SOURCE["credit"]+" · CC BY 4.0 · "+SOURCE["license"],
                  "about":"First-party evaluations by UTC run start day. Each benchmark has its own protocol. Results may use different tools and budgets."}
    inputs = {p.stem: p.read_bytes() for p in sorted(MAPS.glob("*.json"))}
    if override:
        inputs.update(override)
    inputs["benchmarks"] = encode(benchmarks)
    maps = {key: validate(blob) for key, blob in inputs.items()}
    keys = {key+'/'+c['id'] for key, m in maps.items() for c in m["cells"]}
    for key, m in maps.items():
        require(m["id"] == key, f"Mismatched map ID {key}")
        for c in m["cells"]:
            for link in c.get("links", []) + [c[k] for k in ("direct", "series") if k in c]:
                require(link in keys, f"Unknown link {link} in {key}/{c['id']}")
    return [maps[i] for i in dict.fromkeys(ORDER+list(maps)) if i in maps]
