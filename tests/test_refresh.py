"""Isolated map candidate lifecycle, including network-free acceptance and rollback."""

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import data
import extended
import maps
import refresh
from epoch import encode


class RefreshTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        folders = (
            patch.object(refresh, "DATA", self.root / "data"),
            patch.object(maps, "MAPS", self.root / "data/maps"),
            patch.multiple(data, CACHE=self.root / "cache", PUBLIC=self.root / "public"),
        )
        for mock in folders:
            mock.start()
            self.addCleanup(mock.stop)
        self.aggregate = "extended/precision-chess.json"
        self.view = "maps/extended.json"
        self.snapshot = json.loads(extended.SNAPSHOT.read_bytes())
        for path, value in self.files(self.snapshot).items():
            data.write(refresh.DATA / path, value)
        # Staging a change to the first system should report indirect effects too.
        first = self.snapshot["runs"][0]["model"]
        self.cell = "extended/" + first
        for key, link in (("frontier", self.cell), ("education", "frontier/test")):
            cell = {"id": "test", "label": "Sample", "group": "Example", "links": [link]}
            data.write(maps.MAPS / (key + ".json"), encode({
                "id": key, "name": key, "source": "https://example.org", "about": "fixture",
                "credit": "fixture", "metric": "fixture", "cells": [cell],
            }))
        self.initial = refresh.current(["extended"])

    def files(self, snapshot):
        return {self.aggregate: encode(snapshot), self.view: encode(extended.build(snapshot))}

    def stage(self, proposed):
        with patch.object(refresh, "collect", return_value=self.files(proposed)):
            return refresh.update("extended", refresh=True)

    def test_noop_then_addition_reproduces_preview_and_preserves_active(self):
        self.assertFalse(refresh.update("extended")["changed"])
        self.assertFalse((data.CACHE / refresh.STORE).exists())
        proposed = copy.deepcopy(self.snapshot)
        new = {**proposed["runs"][0], "id": "later", "cpl": 25, "started": "2026-12-24T01:00:00.000Z"}
        proposed["runs"].append(new)
        draft = self.stage(proposed)
        key = draft["candidate"]
        self.assertEqual(self.stage(proposed)["candidate"], key)
        self.assertEqual(refresh.current(["extended"]), self.initial)
        result = refresh.review(key)
        self.assertEqual(result["diff"]["added"], 1)
        self.assertEqual(result["diff"]["firstAffectedDay"], "2026-12-24")
        self.assertEqual(set(result["diff"]["affectedIDs"]), {self.cell, "frontier/test", "education/test"})
        self.assertEqual(result["diff"]["aggregates"][self.aggregate]["keys"], ["runs"])
        self.assertEqual(result["diff"]["maps"]["extended"]["rows"][0]["after"]["score"], 0.8)
        self.assertFalse(result["diff"]["requiresRevisions"])
        accepted = refresh.review(key, apply=True)
        self.assertEqual(accepted["release"], draft["preview"]["release"])
        self.assertEqual(refresh.current(["extended"]), self.files(proposed))
        self.assertIsNone(data.active())
        with self.assertRaisesRegex(ValueError, "base changed"):
            refresh.review(key, apply=True)

    def test_revisions_and_removals_are_separate_decisions(self):
        proposed = copy.deepcopy(self.snapshot)
        proposed["runs"][0]["cpl"] = 0
        proposed["runs"].pop()
        draft = self.stage(proposed)
        key, diff = draft["candidate"], draft["diff"]
        self.assertEqual((diff["revised"], diff["removed"]), (1, 1))
        self.assertEqual(len(diff["maps"]["extended"]["cells"]["removed"]), 1)
        with self.assertRaisesRegex(ValueError, "allow-removals"):
            refresh.review(key, apply=True)
        with self.assertRaisesRegex(ValueError, "allow-revisions"):
            refresh.review(key, apply=True, allow_removals=True)
        self.assertEqual(refresh.current(["extended"]), self.initial)
        refresh.review(key, apply=True, allow_removals=True, allow_revisions=True)
        self.assertEqual(refresh.current(["extended"]), self.files(proposed))

    def test_failed_second_write_restores_first_and_never_publishes(self):
        self.snapshot["runs"][0]["cpl"] = 15.5
        key = self.stage(self.snapshot)["candidate"]
        write = data.write

        def interrupted(path, blob):
            if path == refresh.DATA / self.view:
                raise OSError("write interrupted")
            write(path, blob)

        with patch.object(data, "write", side_effect=interrupted):
            with self.assertRaisesRegex(OSError, "interrupted"):
                refresh.review(key, apply=True, allow_revisions=True)
        self.assertEqual(refresh.current(["extended"]), self.initial)
        self.assertFalse((data.CACHE / refresh.STORE / "accept.lock").exists())
        self.assertIsNone(data.active())

    def test_refuses_tampering_unknown_outputs_and_unreproducible_changes(self):
        self.snapshot["runs"][0]["cpl"] = 50
        key = self.stage(self.snapshot)["candidate"]
        path = data.object_path(data.CACHE, refresh.STORE, key)
        draft = json.loads(path.read_bytes())
        path.write_bytes(b"{}")
        with self.assertRaisesRegex(ValueError, "Digest mismatch"):
            refresh.review(key)
        for key in ("../../escape", "maps/unknown.json", "runs.jsonl"):
            malformed = {**draft, "files": {key: "{}"}}
            bad = data.put(data.CACHE, refresh.STORE, encode(malformed))
            with self.assertRaisesRegex(ValueError, "Unapproved"):
                refresh.review(bad, apply=True)
        del draft["files"][self.aggregate]
        bad = data.put(data.CACHE, refresh.STORE, encode(draft))
        with self.assertRaisesRegex(ValueError, "does not reproduce"):
            refresh.review(bad)
        self.assertEqual(refresh.current(["extended"]), self.initial)

    def test_aggregate_only_changes_require_review(self):
        self.snapshot["sha256"] = "a" * 64
        draft = self.stage(self.snapshot)
        self.assertEqual(draft["diff"]["affectedMaps"], [])
        with self.assertRaisesRegex(ValueError, "allow-revisions"):
            refresh.review(draft["candidate"], apply=True)
        accepted = refresh.review(draft["candidate"], apply=True, allow_revisions=True)
        self.assertEqual(accepted["release"], draft["preview"]["release"])

    def test_unrelated_new_map_does_not_hide_source_only_revision(self):
        self.snapshot["sha256"] = "b" * 64
        base = {**self.initial, "maps/skills.json": None}
        fake = {"id": "skills", "name": "Skills", "source": "https://example.org",
                "metric": "example", "about": "example", "credit": "example",
                "cells": [{"id": "x", "label": "New", "group": "Example"}]}
        files = {self.aggregate: encode(self.snapshot), "maps/skills.json": encode(fake)}
        report, _ = refresh.compare(base, files)
        self.assertEqual(report["mapChanges"]["added"], ["skills"])
        self.assertTrue(report["requiresRevisions"])

    def test_empty_adapter_output_cannot_remove_a_map(self):
        with patch.object(refresh, "collect", return_value={}):
            with self.assertRaisesRegex(ValueError, "declared outputs"):
                refresh.update("extended")
        self.assertEqual(refresh.current(["extended"]), self.initial)

    def test_add_missing_map_without_changing_existing_aggregate(self):
        (refresh.DATA / self.view).unlink()
        draft = refresh.update("extended")
        self.assertEqual(draft["diff"]["mapChanges"]["added"], ["extended"])
        self.assertEqual(draft["diff"]["aggregates"], {})
        refresh.review(draft["candidate"], apply=True)
        self.assertEqual(refresh.current(["extended"]), self.initial)

    def test_map_validation_rejects_bad_score_and_broken_reference(self):
        for invalid in ({"links": ["extended/unknown"]}, {"events": [{"date": "2025-01-01",
                         "model": "x", "score": 42, "ref": "example"}]}):
            proposed = self.files(self.snapshot)
            view = json.loads(proposed[self.view])
            view["cells"][0].update(invalid)
            proposed[self.view] = encode(view)
            with patch.object(refresh, "collect", return_value=proposed):
                with self.assertRaises(ValueError):
                    refresh.update("extended")
        self.assertEqual(refresh.current(["extended"]), self.initial)


if __name__ == "__main__":
    unittest.main()
