"""Exercise the release graph and publication order with no account or network."""

from argparse import Namespace
import hashlib
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import release


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        scratch = release.ROOT / ".temp/deploy"
        scratch.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.work = self.root / "stage"
        self.dist = self.root / "dist"
        for name in ["data/parts", "data/releases", "assets", "languages"]:
            (self.dist / name).mkdir(parents=True)
        (self.root / "public/data").mkdir(parents=True)
        for name in ["index.html", "assets/app.js", "languages/en.json", "assets/app.js.map",
                     "data/runs.jsonl", "data/candidates.json", ".env", "notes.zip"]:
            (self.dist / name).write_text("fixture")
        self.parts = [self.put("parts", [i]) for i in range(4)]
        self.manifest = {
            "schema": 2,
            "series": [{"hash": self.parts[0]}] * 2,
            "maps": [{"hash": self.parts[1]}],
            "atlas": {"hash": self.parts[2]},
            "observations": {"hash": self.parts[3]},
        }
        self.put("parts", ["unused"])
        self.put("releases", {"schema": 1})
        self.select()

    def put(self, kind, value):
        blob = (json.dumps(value) + "\n").encode()
        digest = hashlib.sha256(blob).hexdigest()
        (self.dist / f"data/{kind}/{digest}.json").write_bytes(blob)
        return digest

    def select(self):
        self.digest = self.put("releases", self.manifest)
        for folder in ["public", "dist"]:
            (self.root / folder / "data/latest.json").write_text(json.dumps({"release": self.digest}))

    def test_only_published_graph_and_allowlisted_site_files(self):
        digest, keys = release.stage(self.root, self.work, self.digest)
        self.assertEqual(digest, self.digest)
        self.assertEqual(keys, [f"data/parts/{part}.json" for part in self.parts] +
                         [f"data/releases/{digest}.json"])
        site = self.work / "site"
        self.assertEqual({str(p.relative_to(site)) for p in site.rglob("*") if p.is_file()},
                         {"index.html", "assets/app.js", "languages/en.json", "data/latest.json"})

    def test_reject_stale_or_corrupt_inputs(self):
        with self.assertRaisesRegex(ValueError, "Unexpected release"):
            release.stage(self.root, self.work, "0" * 64)
        (self.dist / f"data/parts/{self.parts[1]}.json").write_text("[]")
        with self.assertRaisesRegex(ValueError, "Digest mismatch"):
            release.stage(self.root, self.work)
        (self.dist / f"data/releases/{self.digest}.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "Digest mismatch"):
            release.stage(self.root, self.work)
        (self.dist / "data/latest.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "Stale"):
            release.stage(self.root, self.work)

    def test_reject_invalid_references_and_symlinks(self):
        (self.dist / "assets/secret.js").symlink_to(self.dist / ".env")
        with self.assertRaisesRegex(ValueError, "symlink"):
            release.stage(self.root, self.work)
        self.manifest["observations"]["hash"] = "../../runs"
        self.select()
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            release.stage(self.root, self.work)

    def test_incremental_with_short_pages_and_readback(self):
        _, keys = release.stage(self.root, self.work)
        remote = {key: (self.work / key).read_bytes() for key in keys[:2]}
        writes = []

        def cf(_, resource, action, *args):
            self.assertEqual(resource, "objects")
            if action == "list":
                after = args[-1] if "--start-after" in args else ""
                return json.dumps([{"key": k} for k in sorted(remote) if k > after][:1]).encode()
            key = args[0]
            if action == "put":
                self.assertNotIn(key, remote)
                writes.append(key)
                remote[key] = Path(args[args.index("--file") + 1]).read_bytes()
            else:
                self.assertEqual(action, "get")
                return remote[key]

        self.assertEqual(release.upload(cf, self.work, keys), 3)
        self.assertEqual(writes, keys[2:])
        self.assertEqual(release.upload(cf, self.work, keys), 0)
        remote[keys[0]] = b"damaged"
        with self.assertRaisesRegex(ValueError, "R2 digest mismatch"):
            release.upload(cf, self.work, keys)
        self.assertEqual(writes, keys[2:])

    def test_deploy_only_after_successful_upload(self):
        order = []
        args = Namespace(profile="fixture", deploy=True, verify=False, expect_release=None)

        def run(command, **kwargs):
            if command[0] == "node":
                order.append("build")
                return
            self.assertEqual(command[1:4], ["--profile", "fixture", "deploy"])
            self.assertIn("--prebuilt", command)
            order.append("dry" if "--dry-run" in command else "deploy")
            return Namespace(stdout=b"")

        with patch.object(release.subprocess, "run", run), patch.object(release, "upload") as upload:
            upload.side_effect = lambda *_: order.append("upload") or 5
            release.publish(self.root, self.work, args)
            self.assertEqual(order, ["build", "dry", "upload", "deploy"])
            order.clear()
            upload.side_effect = ValueError("failed")
            with self.assertRaisesRegex(ValueError, "failed"):
                release.publish(self.root, self.root / "failure", args)
            self.assertEqual(order, ["build", "dry"])
            args.deploy = False
            self.assertFalse(release.publish(self.root, self.root / "dry", args)["deployed"])
            self.assertEqual(upload.call_count, 2)

    def test_live_verifier_checks_bytes_and_headers(self):
        digest, keys = release.stage(self.root, self.work)
        objects = {key: (self.work / key).read_bytes() for key in keys}
        objects["data/latest.json"] = (self.dist / "data/latest.json").read_bytes()
        objects[""] = objects["en"] = b"<html>ISOLINE</html>"

        def fetch(request, timeout):
            self.assertIn("ISOLINE/", request.get_header("User-agent"))
            url = request.full_url
            key = url.removeprefix(f"https://{release.HOST}/")
            if key not in objects:
                raise HTTPError(url, 404, "Not Found", {}, None)
            response = BytesIO(objects[key])
            response.status = 200
            response.headers = {"Cache-Control": "immutable" if key in keys else "no-store"}
            return response

        with patch.object(release, "urlopen", fetch):
            release.verify(digest, keys)
            objects[keys[1]] = b"corrupt"
            with self.assertRaisesRegex(ValueError, "Public digest mismatch"):
                release.verify(digest, keys)
