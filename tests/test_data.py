"""Offline end-to-end fixtures. No writes to the checkout's selected release."""

import io
import json
import sys
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import data
from epoch import SOURCE, encode, normalize, read_snapshot
from evidence import claims, merge


def archive(extra="", header="id,Model version,Started at,mean_score", missing=None):
    buf = io.BytesIO()
    with ZipFile(buf, "w") as out:
        for key in SOURCE["series"]:
            if key == missing:
                continue
            table = header + "\na,first,2025-03-02T00:15:00+01:00,0.20\nb,second,2025-03-12T12:00:00Z,0.60\n"
            out.writestr(key + ".csv", table + (extra if key == "gpqa_diamond" else ""))
        out.writestr("ignored_external.csv", "unrelated")
    return buf.getvalue()


class DataTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        folders = patch.multiple(data, CACHE=root / "cache", PUBLIC=root / "out",
                                 RUNS=root / "runs", NOTES=root / "notes")
        folders.start()
        self.addCleanup(folders.stop)
        data.RUNS.write_bytes(normalize(archive()))
        data.NOTES.write_bytes(b"")
        self.first = data.build()["release"]
        data.publish(self.first)

    def test_backfill_and_rollback(self):
        self.assertEqual(data.build()["rebuilt"], [])
        self.assertIsNone(data.explain("gpqa_diamond", "2025-02-28")["peak"])
        self.assertEqual(data.explain("gpqa_diamond", "2025-03-01")["peak"]["id"], "a")
        raw = archive("x,late,2025-03-05T00:00:00Z,0.90\ny,undated,,1.0\n")
        with patch.object(data, "download", return_value=raw):
            args = Namespace(command="update", file=None)
            candidate = data.execute(args)
            self.assertEqual(data.execute(args)["candidate"], candidate["candidate"])
        second = candidate["preview"]["release"]
        self.assertEqual(candidate["preview"]["rebuilt"], ["gpqa_diamond"])
        self.assertEqual(candidate["diff"]["peaks"]["gpqa_diamond"]["firstAffectedDay"], "2025-03-05")
        self.assertEqual(candidate["diff"]["undated"], 1)
        self.assertEqual(data.explain("gpqa_diamond", None, second)["peak"]["id"], "x")
        self.assertEqual(data.explain("gpqa_diamond", None)["peak"]["id"], "b")
        with self.assertRaisesRegex(ValueError, "approved"):
            data.publish(second)
        accepted = data.review(candidate["candidate"], apply=True)
        self.assertEqual(accepted["release"], second)
        data.publish(second)
        self.assertEqual(data.active(), second)
        self.assertFalse(data.publish(second)["changed"])
        self.assertEqual(data.explain("gpqa_diamond", "2025-03-04")["peak"]["id"], "a")
        self.assertEqual(data.explain("gpqa_diamond", None)["peak"]["id"], "x")
        self.assertEqual(data.explain("gpqa_diamond", None, self.first)["peak"]["id"], "b")
        data.publish(self.first, rollback=True)
        self.assertEqual(data.active(), self.first)

    def test_bad_batches_and_corrupt_outputs_do_not_publish(self):
        for bad in (
            archive(missing="gpqa_diamond"), archive(header="id,Model version,Started at,x"),
            archive("a,duplicate,,0.5\n"), archive("c,invalid,,1.1\n"), archive("d,invalid,,nan\n"),
            archive("e,invalid,2025-02-30T00:00:00Z,0.5\n"),
        ):
            with self.assertRaises(ValueError):
                data.stage("runs", normalize(bad))
        preview = data.stage("runs", normalize(archive("c,new,2025-04-01T00:00:00Z,1.0\n")))
        key = data.review(preview["candidate"], apply=True)["release"]
        manifest = json.loads(data.object_path(data.CACHE, "releases", key).read_bytes())
        part = next(p for p in manifest["series"] if p["key"] == "gpqa_diamond")
        data.object_path(data.CACHE, "parts", part["hash"]).write_bytes(b"[]")
        with self.assertRaisesRegex(ValueError, "Digest mismatch"):
            data.publish(key)
        self.assertEqual(data.active(), self.first)

    def test_corrections_and_removals_are_explicit(self):
        header, records = read_snapshot(data.RUNS.read_bytes())
        del records["gpqa_diamond", "b"]
        records["gpqa_diamond", "a"]["score"] = 0
        proposed = encode(header) + b"".join(map(encode, records.values()))
        key = data.stage("runs", proposed)["candidate"]
        with self.assertRaisesRegex(ValueError, "removals"):
            data.review(key, apply=True)
        with self.assertRaisesRegex(ValueError, "revisions"):
            data.review(key, apply=True, allow_removals=True)
        data.review(key, apply=True, allow_removals=True, allow_revisions=True)
        with self.assertRaisesRegex(ValueError, "Digest mismatch"):
            data.review(key, apply=True, allow_removals=True, allow_revisions=True)

    def test_manual_evidence_is_separate(self):
        row = {"id":"source-123", "series":"study", "metric":"rate", "value":70, "unit":"%",
               "subject":"students", "date":"2025-04", "dateBasis":"document",
               "url":"https://example.org/study", "locator":"Table 2", "scope":"sample mean"}
        draft = data.stage("notes", merge(b"", encode(row)))
        self.assertEqual(draft["preview"]["rebuilt"], [])
        self.assertNotEqual(self.first, draft["preview"]["release"])
        data.review(draft["candidate"], apply=True)
        self.assertFalse(data.stage("notes", merge(data.NOTES.read_bytes(), encode(row)))["changed"])
        for invalid in ({"value":101}, {"url":"javascript:void(0)"}, {"date":"2025-13"},
                        {"value":True}, {"scope":""}, {"other":"unknown"}):
            with self.assertRaises(ValueError):
                claims(encode({**row, **invalid}))
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            merge(data.NOTES.read_bytes(), encode({**row, "id":"another"}))
        self.assertEqual(data.active(), self.first)
