"""Agent tools for reviewing evidence and publishing reproducible local releases."""

import argparse
import csv
import json
import os
import re
import sys
import tempfile
from collections import defaultdict
from datetime import date
from pathlib import Path
from zipfile import BadZipFile

from check import ATLAS as ATLAS_DIR, verify_archive
from epoch import ROOT, SOURCE, digest, download, encode, normalize, read_snapshot
from evidence import SCHEMA, claims, merge
from maps import MAPS, compile_maps, validate

CACHE = ROOT / ".isoline"
PUBLIC = ROOT / "public/data"
RUNS = ROOT / "data/runs.jsonl"
NOTES = ROOT / "data/evidence.jsonl"
ATLAS = ATLAS_DIR / "data/Human-AI-Baselines.json"
# Bump when changing how per-series rows become frontier events.
COMPILER = "max-mean-by-utc-start-v1"


def write(path, blob):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(blob)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def checked(path, expected):
    blob = path.read_bytes()
    if digest(blob) != expected:
        raise ValueError(f"Digest mismatch for {path}")
    return blob


def object_path(store, folder, key):
    if not re.fullmatch("[0-9a-f]{64}", key):
        raise ValueError("Expected a full SHA-256 digest")
    return store / folder / f"{key}.json"


def put(store, folder, blob):
    key = digest(blob)
    path = object_path(store, folder, key)
    if path.exists():
        checked(path, key)
    else:
        write(path, blob)
    return key


def frontier(rows):
    # A later backfill can invalidate subsequent records in this series only.
    events = []
    for row in sorted(rows, key=lambda r: (r["started"], r["id"])):
        if not events or row["score"] > events[-1]["score"]:
            events.append(row)
    return events


def partitions(rows):
    result = defaultdict(list)
    for row in rows.values():
        if row["started"]:
            result[row["series"]].append(row)
    return result


def build(runs=None, notes=None, maps=None):
    verify_archive()
    blob = RUNS.read_bytes() if runs is None else runs
    header, rows = read_snapshot(blob)
    extra = claims(NOTES.read_bytes() if notes is None else notes)
    grouped = partitions(rows)
    parts = []
    rebuilt = []
    for key, name in SOURCE["series"].items():
        items = sorted(grouped[key], key=lambda r: r["id"])
        fingerprint = digest(encode([COMPILER, items]))
        index = CACHE / "index" / fingerprint
        if index.exists():
            part = index.read_text(encoding="ascii")
            checked(object_path(CACHE, "parts", part), part)
        else:
            part = put(CACHE, "parts", encode(frontier(items)))
            write(index, part.encode("ascii"))
            rebuilt.append(key)
        parts.append({"key": key, "name": name, "count": len(items), "hash": part})
    dates = [r["started"][:10] for r in rows.values() if r["started"]]
    atlas = json.loads(ATLAS.read_bytes())
    evidence = {name: atlas[name] for name in ("imo", "phybench", "gdpval")}
    evidence["supplement"] = list(extra.values())
    context = put(CACHE, "parts", encode(evidence))
    source = {k: SOURCE[k] for k in ("credit", "source", "license")}
    observations = put(CACHE, "parts", encode(sorted((r for r in rows.values() if r["started"]),
                                                      key=lambda r:(r["series"],r["started"],r["id"]))))
    published_maps, map_changes = [], []
    calendar = list(dates)
    for atlas_map in compile_maps(atlas, maps):
        events = [e for c in atlas_map["cells"] for e in c.get("events", [])]
        calendar.extend(e["date"] for e in events)
        content = encode(atlas_map)
        if not object_path(CACHE, "parts", digest(content)).exists():
            map_changes.append(atlas_map["id"])
        part = put(CACHE, "parts", content)
        published_maps.append({"id":atlas_map["id"], "name":atlas_map["name"], "hash":part,
                               "count":len(atlas_map["cells"]), "observations":len(events)})
    manifest = {
        "schema": 2, "compiler": COMPILER, "maps":published_maps,
        "observations":{"hash":observations}, "mapCompiler":"evidence-v1",
        "source": {**header, **source, "input": digest(blob)},
        "from": min(calendar), "to": max(calendar), "count": len(dates), "undated": len(rows)-len(dates),
        "series": parts, "atlas": {"hash": context, "snapshot": atlas["snapshot"]},
    }
    release = put(CACHE, "releases", encode(manifest))
    return {"release": release, "rebuilt": rebuilt, "dated": len(dates),
            "undated": len(rows)-len(dates), "supplement": len(extra), "rebuiltMaps":map_changes}


def diff(kind, before, after, full=False):
    if kind == "runs":
        old = read_snapshot(before)[1]
        new = read_snapshot(after)[1]
    else:
        old, new = claims(before), claims(after)
    added = sorted(new.keys() - old.keys())
    removed = sorted(old.keys() - new.keys())
    revised = sorted(k for k in old.keys() & new.keys() if old[k] != new[k])
    report = {"added": len(added), "removed": len(removed), "revised": len(revised)}
    if kind == "runs":
        previous, current = partitions(old), partitions(new)
        report["undated"] = sum(r["started"] is None for r in new.values())
        report["peaks"] = {}
        for series in sorted({key[0] for key in added + removed + revised}):
            a, b = frontier(previous[series]), frontier(current[series])
            if a != b:
                times = [r["started"] for r in a+b if r not in a or r not in b]
                report["peaks"][series] = {
                    "firstAffectedDay": min(times)[:10],
                    "previous": a[-1], "proposed": b[-1],
                }
    if full or kind == "notes":
        report["rows"] = [{"before": old.get(k), "after": new.get(k)}
                          for k in added + revised + removed]
    return report


def owner(kind):
    return {"notes": NOTES, "runs": RUNS}[kind]


def stage(kind, after):
    before = owner(kind).read_bytes()
    report = diff(kind, before, after)
    if not any(report[k] for k in ("added", "removed", "revised")):
        return {"changed": False, "kind": kind, "diff": report}
    # Bind the proposed edit to the exact revision that was reviewed.
    header = {"kind": kind, "base": digest(before)}
    key = put(CACHE, "candidates", encode({**header, "content": after.decode()}))
    preview = build(**{kind: after})
    return {"changed": True, "kind": kind, "candidate": key, "diff": report, "preview": preview,
            "next": f"./isoline review {key}"}


def review(key, apply=False, allow_revisions=False, allow_removals=False):
    draft = json.loads(checked(object_path(CACHE, "candidates", key), key))
    kind = draft["kind"]
    before = checked(owner(kind), draft["base"])
    after = draft["content"].encode()
    report = diff(kind, before, after, full=not apply)
    if not apply:
        return {"candidate": key, "kind": kind, "diff": report}
    if report["removed"] and not allow_removals:
        raise ValueError("Upstream removals require review and --allow-removals")
    if report["revised"] and not allow_revisions:
        raise ValueError("Corrections require review and --allow-revisions")
    result = build(**{kind: after})
    write(owner(kind), after)
    return {**result, "accepted": key, "next": f"./isoline publish {result['release']}"}


def active():
    path = PUBLIC / "latest.json"
    return json.loads(path.read_bytes())["release"] if path.exists() else None


def publish(key, rollback=False):
    # Only the last pointer write is visible to readers following latest.
    store = PUBLIC if rollback else CACHE
    blob = checked(object_path(store, "releases", key), key)
    manifest = json.loads(blob)
    if manifest["schema"] not in (1,2) or not manifest["series"]:
        raise ValueError("Invalid release")
    if not rollback and build()["release"] != key:
        raise ValueError("Release does not match the approved inputs. Review before publishing.")
    extra = [*manifest["maps"], manifest["observations"]] if manifest["schema"]==2 else []
    for item in [*manifest["series"], manifest["atlas"], *extra]:
        part = checked(object_path(store, "parts", item["hash"]), item["hash"])
        if not rollback:
            put(PUBLIC, "parts", part)
    if not rollback:
        put(PUBLIC, "releases", blob)
    previous = active()
    if previous != key:
        write(PUBLIC / "latest.json", encode({"release": key}))
    return {"release": key, "previous": previous, "changed": previous != key, "target": "local"}


def explain(series, day, key=None):
    key = key or active()
    if not key:
        raise ValueError("No release selected. Run ./isoline build and pass --release.")
    store = PUBLIC if object_path(PUBLIC, "releases", key).exists() else CACHE
    data = json.loads(checked(object_path(store, "releases", key), key))
    day = day or data["to"]
    if date.fromisoformat(day).isoformat() != day:
        raise ValueError("Use YYYY-MM-DD")
    part = next((s for s in data["series"] if s["key"] == series), None)
    if not part:
        raise ValueError("Unknown series. See ./isoline sources")
    key_hash = part["hash"]
    peaks = json.loads(checked(object_path(store, "parts", key_hash), key_hash))
    records = [r for r in peaks if r["started"][:10] <= day]
    return {"release": key, "series": series, "through": day, "rule": data["compiler"],
            "source": data["source"], "table": series + ".csv",
            "peak": records[-1] if records else None,
            "previous": records[-2] if len(records) >= 2 else None}


def execute(args):
    cmd = args.command
    if cmd == "sources":
        return {"maps":[{k:m[k] for k in ("id","name","source","credit","metric")}
                        for m in compile_maps(json.loads(ATLAS.read_bytes()))], "epoch": SOURCE, "atlas": {"snapshot": "2026-12-29",
                "catalog": str(ATLAS.parent.parent.relative_to(ROOT) / "docs/01-Sources.md")},
                "evidence": list(claims(NOTES.read_bytes()).values())}
    if cmd == "schema":
        return SCHEMA
    if cmd == "status":
        return {"active": active(), "approved": read_snapshot(RUNS.read_bytes())[0],
                "localReleases": sorted(p.stem for p in (PUBLIC / "releases").glob("*.json"))}
    if cmd == "update" and getattr(args, "all", False):
        import refresh
        if args.file:
            raise ValueError("For saved Epoch downloads use update --file without --all")
        epoch_result = execute(argparse.Namespace(command="update",file=None))
        maps_result = refresh.update(refresh=True)
        return {"epoch":epoch_result, "maps":maps_result,
                "changed":epoch_result["changed"] or maps_result["changed"]}
    if cmd == "update":
        raw = args.file.read_bytes() if args.file else download()
        header, _ = read_snapshot(RUNS.read_bytes())
        if header["sha256"] == digest(raw):
            return {"changed": False, "sha256": header["sha256"], "active": active()}
        # Re-running an unapproved import must keep its original collection time.
        stamp = CACHE / "first-seen" / digest(raw)
        candidate = normalize(raw, stamp.read_text() if stamp.exists() else None)
        report = stage("runs", candidate)
        if not stamp.exists():
            write(stamp, read_snapshot(candidate)[0]["collectedAt"].encode("ascii"))
        return {**report, "sha256": digest(raw)}
    if cmd == "ingest":
        incoming = sys.stdin.buffer.read() if args.file == "-" else Path(args.file).read_bytes()
        return stage("notes", merge(NOTES.read_bytes(), incoming))
    if cmd == "review":
        return review(args.key)
    if cmd == "accept":
        return review(args.key, True, args.allow_revisions, args.allow_removals)
    if cmd == "build":
        return build()
    if cmd == "explain":
        return explain(args.series, args.at, args.release)
    if cmd == "ensure":
        current = active()
        return publish(current, rollback=True) if current else publish(build()["release"])
    return publish(args.key, cmd == "rollback")


def main():
    parser = argparse.ArgumentParser(prog="isoline", description=__doc__, epilog=(
        "Also available via ./isoline: maps list | maps update [--refresh] | maps review ID | "
        "maps accept ID | coverage [MAP] | estimate --missing | estimate --validate | "
        "explain MAP/CELL [--at DATE] | history MAP/CELL | match [--search TEXT] [--target MAP/CELL] | diff OLD_HASH | model --help | translate audit | translate --help | release --help"))
    commands = parser.add_subparsers(dest="command", required=True)
    for cmd, help_text in (
        ("sources", "List sources, allowed series and supplemental evidence"),
        ("schema", "Print the JSON Schema for one evidence row"),
        ("status", "Show the approved input and local releases"),
        ("build", "Compile approved inputs without moving the public pointer"),
        ("ensure", "Verify the current local release or bootstrap the first one"),
    ):
        commands.add_parser(cmd, help=help_text)
    update = commands.add_parser("update", help="Fetch Epoch and stage a diff and build")
    update.add_argument("--all",action="store_true",help="Also collect and stage map adapters")
    update.add_argument(
        "--file", type=Path, help="Use a local ZIP instead of the network")
    commands.add_parser("ingest", help="Stage supplemental evidence").add_argument(
        "file", help="JSONL file or - for stdin")
    commands.add_parser("review", help="Inspect every pending change").add_argument("key")
    accept = commands.add_parser("accept", help="Apply the reviewed candidate to the working tree")
    accept.add_argument("key")
    accept.add_argument("--allow-revisions", action="store_true")
    accept.add_argument("--allow-removals", action="store_true")
    for cmd in ("publish", "rollback"):
        commands.add_parser(cmd, help=f"{cmd.capitalize()} a local release by full ID").add_argument("key")
    query = commands.add_parser("explain", help="Trace a peak to its source run")
    query.add_argument("series")
    query.add_argument("--at", help="UTC day, YYYY-MM-DD")
    query.add_argument("--release", help="Full release ID, including a staged preview")
    args = parser.parse_args()
    try:
        result = execute(args)
        sys.stdout.buffer.write(encode({"ok": True, **result}))
    except (ValueError, KeyError, OSError, TypeError, OverflowError, BadZipFile, csv.Error) as exc:
        sys.stdout.buffer.write(encode({"ok": False, "error": type(exc).__name__, "message": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
