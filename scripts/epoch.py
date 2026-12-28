"""Read just the reviewed, first-party Epoch AI tables. Never extract a ZIP to disk."""

import csv
import io
import json
import math
import re
import urllib.request
import zipfile
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = json.loads((ROOT / "data/epoch.json").read_bytes())
MAX_BYTES = 32 * 1024 * 1024


def digest(blob):
    return sha256(blob).hexdigest()


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()


def download():
    request = urllib.request.Request(SOURCE["url"], headers={"User-Agent": "ISOLINE/0.1"})
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise ValueError("Unexpectedly large Epoch download")
    return payload


def utc(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if stamp.tzinfo is None:
        raise ValueError(f"Missing time zone in {value}")
    return stamp.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def normalize(blob, collected_at=None):
    rows = []
    source = {
        "schema": 1, "url": SOURCE["url"], "sha256": digest(blob),
        "collectedAt": collected_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "metric": SOURCE["metric"], "time": SOURCE["time"],
    }
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        for key in SOURCE["series"]:
            name = key + ".csv"
            if key.endswith("_external") or archive.namelist().count(name) != 1:
                raise ValueError(f"Expected one first-party table for {key}")
            if archive.getinfo(name).file_size > MAX_BYTES:
                raise ValueError(f"Oversized table {key}")
            stream = io.StringIO(archive.read(name).decode("utf-8-sig"), newline="")
            reader = csv.DictReader(stream, strict=True)
            required = {"id", "Model version", SOURCE["metric"], SOURCE["time"]}
            fields = reader.fieldnames or []
            if not required.issubset(fields) or len(set(fields)) != len(fields):
                raise ValueError(f"Schema drift in {key}")
            for record in reader:
                if None in record or None in record.values():
                    raise ValueError(f"Invalid CSV row in {key}")
                stamp = record[SOURCE["time"]].strip()
                rows.append({
                    "series": key, "id": record["id"].strip(),
                    "model": record["Model version"].strip(),
                    "started": utc(stamp) if stamp else None,
                    "score": float(record[SOURCE["metric"]]),
                })
    return encode(source) + b"".join(encode(r) for r in sorted(rows, key=identity))


def identity(row):
    return row["series"], row["id"]


def read_snapshot(blob):
    header, *rows = map(json.loads, blob.splitlines())
    if (header["schema"] != 1 or header["url"] != SOURCE["url"]
            or header["time"] != SOURCE["time"] or header["metric"] != SOURCE["metric"]):
        raise ValueError("Unsupported source or schema")
    if not re.fullmatch("[0-9a-f]{64}", header["sha256"]):
        raise ValueError("Expected a source ZIP digest")
    utc(header["collectedAt"])
    unique = {}
    for row in rows:
        if set(row) != {"series", "id", "model", "started", "score"}:
            raise ValueError("Invalid run fields")
        key = identity(row)
        if key[0] not in SOURCE["series"] or not all(isinstance(s, str) and s.strip() for s in [key[1], row["model"]]):
            raise ValueError(f"Invalid run identity {key}")
        if key in unique:
            raise ValueError(f"Duplicate run {key}")
        if type(row["score"]) not in (float, int) or not math.isfinite(row["score"]) or not 0 <= row["score"] <= 1:
            raise ValueError(f"Invalid mean_score for {key}")
        if row["started"] is not None and utc(row["started"]) != row["started"]:
            raise ValueError(f"Invalid timestamp for {key}")
        unique[key] = row
    dated = {r["series"] for r in rows if r["started"]}
    if dated != set(SOURCE["series"]):
        raise ValueError(f"Missing dated runs for {set(SOURCE['series']) - dated}")
    return header, unique
