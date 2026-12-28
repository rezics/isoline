"""Validate one published snapshot and deploy its Worker after its R2 objects."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BUCKET = "isoline-releases"
HOST = "isoline.telic.cc"
CF = ROOT / "node_modules/.bin/cf"
HASH = re.compile(r"[0-9a-f]{64}")
STATIC = re.compile(
    r"index\.html|atlas\.png|isoline\.svg|favicon\.ico|robots\.txt|site\.webmanifest|"
    r"assets/[\w-][\w.-]*\.(?:js|css|woff2?|svg|webp|png|jpg|avif|wasm)|"
    r"languages/[a-z]{2,3}(?:-[A-Za-z]{2,8})*\.json"
)


def check_hash(value):
    if not isinstance(value, str) or not HASH.fullmatch(value):
        raise ValueError("Expected a full lowercase SHA-256 digest")
    return value


def read_json(blob):
    return json.loads(blob.decode("utf-8"))


def checked_file(base, key):
    path = base / key
    if path.resolve() != path or not path.is_file():
        raise ValueError(f"Missing file or symlink: {key}")
    return path


def stage(root, work, expected=None):
    """Snapshot all bytes before any remote operation. Return parts before manifest."""
    dist = root / "dist"
    latest = "data/latest.json"
    pointer = checked_file(dist, latest).read_bytes()
    if pointer != checked_file(root / "public", latest).read_bytes():
        raise ValueError("Stale dist/data/latest.json. Rebuild the site.")
    data = read_json(pointer)
    release = check_hash(data["release"])
    if data != {"release": release} or (expected is not None and expected != release):
        raise ValueError("Unexpected release pointer")

    def snapshot(kind, digest):
        key = f"data/{kind}/{check_hash(digest)}.json"
        blob = checked_file(dist, key).read_bytes()
        if hashlib.sha256(blob).hexdigest() != digest:
            raise ValueError(f"Digest mismatch: {key}")
        value = read_json(blob)
        path = work / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(blob)
        return key, value

    manifest_key, manifest = snapshot("releases", release)
    if manifest["schema"] != 2:
        raise ValueError("Expected a schema 2 release. Publish an approved build and rebuild.")
    for field in ("series", "maps"):
        if not isinstance(manifest[field], list) or not manifest[field]:
            raise ValueError(f"Missing or invalid {field}")
    refs = [*manifest["series"], *manifest["maps"], manifest["atlas"], manifest["observations"]]
    hashes = dict.fromkeys(check_hash(ref["hash"]) for ref in refs)
    keys = [snapshot("parts", digest)[0] for digest in hashes]
    keys.append(manifest_key)

    site = work / "site"
    (site / "data").mkdir(parents=True)
    (site / latest).write_bytes(pointer)
    index = checked_file(dist, "index.html").read_text(encoding="utf-8")
    for path in dist.rglob("*"):
        name = path.relative_to(dist).as_posix()
        if STATIC.fullmatch(name):
            target = site / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(checked_file(dist, name), target)
    for name in re.findall(r'(?:src|href)="/(assets/[^"]+)"', index):
        checked_file(site, name)
    return release, keys


def existing_keys(cf):
    # cf returns one page on stdout and pagination metadata on stderr.
    # Advance by key, including after a short page.
    keys = set()
    after = []
    while True:
        page = read_json(cf("r2", "objects", "list", "--bucket-name", BUCKET,
                            "--prefix", "data/", "--per-page", "1000", *after))
        if not isinstance(page, list):
            raise ValueError("Unexpected R2 list response")
        if not page:
            return keys
        for item in page:
            key = item["key"]
            if not isinstance(key, str) or not key.startswith("data/") or key in keys:
                raise ValueError("Unexpected R2 key or pagination did not advance")
            keys.add(key)
        after = ["--start-after", key]


def upload(cf, work, keys):
    existing = existing_keys(cf)
    uploaded = 0
    for key in keys:
        if key not in existing:
            cf("r2", "objects", "put", key, "--bucket-name", BUCKET,
               "--file", str(work / key), "--content-type", "application/json")
            uploaded += 1
        blob = cf("r2", "objects", "get", key, "--bucket-name", BUCKET)
        if hashlib.sha256(blob).hexdigest() != Path(key).stem:
            raise ValueError(f"R2 digest mismatch: {key}. Stopping without overwriting.")
    return uploaded


def verify(release, keys):
    """Check the public host without using cf or passing account credentials."""
    def fetch(path, policy=None):
        request = Request(f"https://{HOST}/{path}", headers={
            "User-Agent": "ISOLINE/1.0 (+https://github.com/rezics/isoline)"
        })
        with urlopen(request, timeout=20) as response:
            cache = response.headers.get("Cache-Control", "")
            if response.status != 200 or (policy and policy not in cache):
                raise ValueError(f"Unexpected status or cache policy: /{path}")
            return response.read()

    if read_json(fetch("data/latest.json", "no-store")) != {"release": release}:
        raise ValueError("Live release differs from the local build")
    for key in keys:
        if hashlib.sha256(fetch(key, "immutable")).hexdigest() != Path(key).stem:
            raise ValueError(f"Public digest mismatch: {key}")
    if fetch("") != fetch("en"):
        raise ValueError("Locale route differs from the homepage")
    try:
        fetch("data/parts/missing.json")
    except HTTPError as exc:
        exc.close()
        if exc.code != 404:
            raise
    else:
        raise ValueError("Expected a data 404")


def publish(root, work, args):
    release, keys = stage(root, work, args.expect_release)
    report = {"release": release, "bucket": BUCKET, "objects": len(keys),
              "target": HOST, "deployed": False}
    if args.verify:
        verify(release, keys)
        return {**report, "verified": True}
    subprocess.run(["node", "scripts/release-build.mjs", work], cwd=root, check=True)
    profile = ["--profile", args.profile] if args.profile else []

    def cf(*command):
        result = subprocess.run(
            [CF, *profile, *command], cwd=work, check=True,
            env={**os.environ, "CF_SEND_TELEMETRY": "false"},
            stdout=subprocess.PIPE if command[0] == "r2" else sys.stderr,
        )
        return result.stdout

    deploy = ("deploy", "--prebuilt", "--no-provision", "--message", f"ISOLINE {release}")
    cf(*deploy, "--dry-run")
    if args.deploy:
        report["uploaded"] = upload(cf, work, keys)
        report["reused"] = len(keys) - report["uploaded"]
        cf(*deploy)
        report["deployed"] = True
    else:
        report["keys"] = keys
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--dry-run", action="store_true", help="validate offline (default)")
    action.add_argument("--deploy", action="store_true", help="upload objects and deploy")
    action.add_argument("--verify", action="store_true", help="check the live site against dist/")
    parser.add_argument("--profile", help="cf profile for local deployment")
    parser.add_argument("--expect-release", help="abort if latest differs from this release")
    args = parser.parse_args()
    scratch = ROOT / ".temp/deploy"
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as tmp:
        return publish(ROOT, Path(tmp), args)


if __name__ == "__main__":
    try:
        print(json.dumps({"ok": True, **main()}))
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        sys.exit(1)
