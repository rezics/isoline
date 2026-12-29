"""Stage, inspect and accept reproducible map inputs without publishing."""

import argparse
import json
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import data
from epoch import ROOT, digest, encode
from maps import validate

DATA = ROOT / "data"
# Every adapter owns a finite set of map outputs and at most one writable input.
ADAPTERS = {
    "human": (("human",), None),
    "professions": (("professions",), None),
    "workmaps": (("onet", "demanding", "employment", "skills", "gdpval"), "work/observations.json"),
    "sciencemaps": (("research", "academic", "subjects", "engineering", "math", "livebench"),
                    "science/aggregates.json"),
    "extended": (("extended",), "extended/precision-chess.json"),
    "extensions": (("education", "economy", "embodied"), None),
    "frontier": (("frontier",), None),
}
SOURCES = tuple(ADAPTERS)
STORE = "map-candidates"


def targets(sources):
    if not sources or any(name not in ADAPTERS for name in sources):
        raise ValueError("Unknown map source")
    paths = set()
    for name in sources:
        keys, aggregate = ADAPTERS[name]
        paths.update(f"maps/{key}.json" for key in keys)
        if aggregate:
            paths.add(aggregate)
    return sorted(paths)


def path_for(name):
    # Call only with paths from targets(), never with arbitrary adapter output.
    path = DATA / name
    if path.resolve() != path:
        raise ValueError(f"Refusing a redirected data path: {name}")
    return path


def current(sources):
    result = {}
    for name in targets(sources):
        path = path_for(name)
        result[name] = path.read_bytes() if path.exists() else None
    return result


def hashes(files):
    return {name: digest(blob) if blob is not None else None for name, blob in files.items()}


def collect(name, refresh=False, supplied=None):
    """Use the same adapter offline again at review and acceptance, including its source checks."""
    keys, aggregate = ADAPTERS[name]
    data.CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="map-stage-", dir=data.CACHE) as work:
        temp = Path(work)
        output = temp / "maps"
        cmd = [sys.executable, str(ROOT / "scripts" / (name + ".py")), "--output", str(output)]
        if aggregate:
            cmd.extend(["--save-snapshot", str(temp / "normalized.json")])
            if supplied is not None:
                (temp / "input.json").write_bytes(supplied[aggregate])
                cmd.extend(["--snapshot", str(temp / "input.json")])
            if refresh:
                cmd.append("--refresh")
        elif refresh and name == "frontier":
            cmd.append("--verify-study")
        result = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
        if result.returncode:
            reason = (result.stdout or result.stderr).strip()[-800:]
            raise ValueError(f"{name} failed: {reason}")
        expected = {key + ".json" for key in keys}
        actual = {p.name for p in output.iterdir()} if output.is_dir() else set()
        if json.loads(result.stdout).get("ok") is not True or actual != expected:
            raise ValueError(f"Unexpected output from {name}. Missing {sorted(expected - actual)}, "
                             f"extra {sorted(actual - expected)}.")
        files = {f"maps/{key}.json": (output / (key + ".json")).read_bytes() for key in keys}
        if aggregate:
            files[aggregate] = (temp / "normalized.json").read_bytes()
        return files


def event_index(key, cell):
    events = {}
    for event in cell.get("events", []):
        # The source row number or human-readable vote counts can change on correction.
        # Precision Chess additionally supports multiple run IDs per model and day.
        run = event["ref"].rsplit(" · ", 1)[-1] if key == "extended" else ""
        identity = (event["model"], run)
        if identity in events:
            raise ValueError(f"Ambiguous event identity in {key}/{cell['id']}")
        events[identity] = event
    return events


def delta(before, after):
    for key in sorted(before.keys() | after.keys()):
        if key not in before:
            yield "added", key
        elif key not in after:
            yield "removed", key
        elif before[key] != after[key]:
            yield "revised", key


def map_diff(old, new, full):
    key = new["id"]
    a = {c["id"]: c for c in old.get("cells", [])}
    b = {c["id"]: c for c in new["cells"]}
    metadata = [k for _, k in delta(old, new) if k != "cells"]
    counts = Counter(added=0, revised=0, removed=0)
    cells = {"added": [], "revised": [], "removed": []}
    days, rows, changed = set(), [], set()
    for kind, identifier in delta(a, b):
        previous, proposed = a.get(identifier, {}), b.get(identifier, {})
        if kind != "revised" or any(k != "events" for _, k in delta(previous, proposed)):
            cells[kind].append(identifier)
            if full:
                rows.append({"cell": identifier, "kind": "cell",
                             "before": {k: v for k, v in previous.items() if k != "events"} or None,
                             "after": {k: v for k, v in proposed.items() if k != "events"} or None})
        changed.add(identifier)
        prior, current_events = event_index(key, previous), event_index(key, proposed)
        for action, eid in delta(prior, current_events):
            counts[action] += 1
            before, after = prior.get(eid), current_events.get(eid)
            days.update(e["date"] for e in (before, after) if e)
            if full:
                rows.append({"cell": identifier, "kind": "event", "before": before, "after": after})
    common = a.keys() & b.keys()
    reordered = [k for k in a if k in common] != [k for k in b if k in common]
    if old and (metadata or reordered):
        changed.update(a.keys() | b.keys())
    report = {"metadata": metadata, "reordered": reordered, "cells": cells,
              "events": dict(counts), "dates": sorted(days)}
    if full:
        report["rows"] = rows
        report["headers"] = {k: {"before": old.get(k), "after": new.get(k)} for k in metadata}
    return report, changed


def affected(changed, staged):
    """Include maps that use a changed cell as a direct source or an estimate input."""
    consumers = defaultdict(set)
    active = {p.stem: p.read_bytes() for p in (DATA / "maps").glob("*.json")}
    active.update(staged)
    for key, blob in active.items():
        for cell in json.loads(blob)["cells"]:
            for origin in cell.get("links", []) + [cell[k] for k in ("direct", "series") if k in cell]:
                consumers[origin].add(key + "/" + cell["id"])
    queue = list(changed)
    while queue:
        for ref in consumers[queue.pop()] - changed:
            changed.add(ref)
            queue.append(ref)
    return sorted(changed)


def compare(base, files, full=False):
    maps, aggregates, staged = {}, {}, {}
    changed = set()
    summary = Counter(added=0, revised=0, removed=0)
    additions, edits = [], []
    requires_edit = requires_loss = False
    for name, blob in sorted(files.items()):
        before = base[name]
        old = json.loads(before) if before else {}
        new = json.loads(blob)
        if name.startswith("maps/"):
            key = Path(name).stem
            if validate(blob)["id"] != key:
                raise ValueError(f"Unexpected map identifier in {name}")
            (edits if before else additions).append(key)
            staged[key] = blob
            detail, touched = map_diff(old, new, full)
            maps[key] = detail
            changed.update(key + "/" + c for c in touched)
            summary.update(detail["events"])
            if before and (detail["metadata"] or detail["cells"]["revised"]
                           or detail["reordered"] or not touched):
                requires_edit = True
            if detail["cells"]["removed"]:
                requires_loss = True
        else:
            keys = [k for _, k in delta(old, new)]
            aggregates[name] = {"before": digest(before) if before else None,
                                "after": digest(blob), "keys": keys}
            if full:
                aggregates[name]["sections"] = {
                    k: {"before": old.get(k), "after": new.get(k)} for k in keys
                }
    dependencies = affected(changed, staged)
    # A changed snapshot with no resulting map change still needs human review,
    # even when an unrelated adapter also contributes new observations.
    source_only = any(input_path in aggregates and not maps.keys() & set(keys)
                      for keys, input_path in ADAPTERS.values())
    report = {
        **summary, "mapChanges": {"added": additions, "revised": edits, "removed": []},
        "maps": maps, "aggregates": aggregates,
        "firstAffectedDay": min((d for r in maps.values() for d in r["dates"]), default=None),
        "affectedMaps": sorted({k.split("/", 1)[0] for k in dependencies} | maps.keys()),
        "affectedCells": len(dependencies),
        "requiresRevisions": bool(summary["revised"] or requires_edit or source_only),
        "requiresRemovals": bool(summary["removed"] or requires_loss),
    }
    if full:
        report["affectedIDs"] = dependencies
    return report, staged


def update(source=None, refresh=False):
    sources = (source,) if source is not None else SOURCES
    base = current(sources)
    generated = {}
    for name in sources:
        generated.update(collect(name, refresh=refresh))
    if generated.keys() != base.keys():
        raise ValueError("Adapter did not produce its declared outputs")
    files = {name: blob for name, blob in sorted(generated.items()) if base[name] != blob}
    if base != current(sources):
        raise ValueError("Map inputs changed during collection. Restage the update.")
    result = {"kind": "maps", "changed": bool(files), "sources": list(sources)}
    if not files:
        return result
    report, staged = compare(base, files)
    preview = data.build(maps=staged)
    draft = {"schema": 1, "sources": list(sources), "base": hashes(base),
             "files": {name: blob.decode("utf-8") for name, blob in files.items()}}
    key = data.put(data.CACHE, STORE, encode(draft))
    return {**result, "candidate": key, "diff": report, "preview": preview,
            "next": f"./isoline maps review {key}"}


def apply_files(base, files, release):
    """Replace individual files atomically. Restore earlier inputs if a write or rebuild fails."""
    lock = data.CACHE / STORE / "accept.lock"
    try:
        lock.mkdir()
    except FileExistsError as exc:
        raise ValueError(f"Map acceptance already in progress. Check {lock}") from exc
    written = []
    try:
        for name in base:
            path = path_for(name)
            if (path.read_bytes() if path.exists() else None) != base[name]:
                raise ValueError(f"Base changed for {name}. Restage the update.")
        for name, blob in files.items():
            data.write(path_for(name), blob)
            written.append(name)
        built = data.build()
        if built["release"] != release:
            raise ValueError("Accepted data differs from its preview")
        return built
    except BaseException:
        for name in reversed(written):
            path = path_for(name)
            if base[name] is None:
                path.unlink(missing_ok=True)
            else:
                data.write(path, base[name])
        raise
    finally:
        lock.rmdir()


def review(key, apply=False, allow_revisions=False, allow_removals=False):
    draft = json.loads(data.checked(data.object_path(data.CACHE, STORE, key), key))
    sources = draft["sources"]
    if (draft["schema"] != 1 or not isinstance(sources, list)
            or (len(sources) != 1 and tuple(sources) != SOURCES)):
        raise ValueError("Unexpected candidate sources or schema")
    base = current(sources)
    if hashes(base) != draft["base"]:
        raise ValueError("Candidate base changed. Restage the update.")
    supplied = draft["files"]
    if (not isinstance(supplied, dict) or not supplied or not supplied.keys() <= base.keys()
            or not all(isinstance(v, str) for v in supplied.values())):
        raise ValueError("Unapproved candidate targets")
    files = {name: value.encode("utf-8") for name, value in supplied.items()}
    if any(base[name] == value for name, value in files.items()):
        raise ValueError("Candidate contains unchanged inputs")
    expected = {**base, **files}
    for name in sources:
        if files.keys() & set(targets([name])):
            outputs = collect(name, supplied=expected)
            if any(blob != expected[path] for path, blob in outputs.items()):
                raise ValueError(f"Candidate does not reproduce from {name}")
    report, staged = compare(base, files, full=not apply)
    preview = data.build(maps=staged)
    if not apply:
        return {"candidate": key, "kind": "maps", "sources": sources, "diff": report,
                "preview": preview}
    if report["requiresRemovals"] and not allow_removals:
        raise ValueError("Removed observations or cells need --allow-removals")
    if report["requiresRevisions"] and not allow_revisions:
        raise ValueError("Corrections need --allow-revisions")
    result = apply_files(base, files, preview["release"])
    return {**result, "accepted": key, "kind": "maps", "diff": report,
            "next": f"./isoline publish {result['release']}"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", nargs="?", choices=("update", "review", "accept"), default="update")
    parser.add_argument("key", nargs="?")
    parser.add_argument("--source", choices=SOURCES)
    parser.add_argument("--refresh", action="store_true", help="Use the adapters' online collection modes")
    parser.add_argument("--allow-revisions", action="store_true")
    parser.add_argument("--allow-removals", action="store_true")
    args = parser.parse_args()
    try:
        if args.command != "accept" and (args.allow_revisions or args.allow_removals):
            raise ValueError("Correction and removal flags only apply to accept")
        if args.command == "update":
            if args.key:
                raise ValueError("An update does not take a candidate ID")
            result = update(args.source, args.refresh)
        else:
            if args.source or args.refresh:
                raise ValueError("Scope and network options only apply to update")
            if not args.key:
                raise ValueError("Use a full map candidate ID")
            result = review(args.key, args.command == "accept", args.allow_revisions, args.allow_removals)
        sys.stdout.buffer.write(encode({"ok": True, **result}))
    except (ValueError, OSError, KeyError, TypeError, AttributeError) as exc:
        sys.stdout.buffer.write(encode({"ok": False, "error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
