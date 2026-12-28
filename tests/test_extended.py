"""Offline Precision Chess score and data-contract tests."""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import extended


def sample(body="run-1,engine/a,Research,2025-06-01T00:15:00+01:00,100,scratch\n",
           name=extended.FILE):
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        archive.writestr(name, "id,Model version,Organization,Started at,mean_score,Logs\n" + body)
        archive.writestr("precision_chess_external.csv", "not part of this benchmark")
    return stream.getvalue()


class ExtendedTest(unittest.TestCase):
    def test_inverts_loss_and_preserves_original_evidence(self):
        self.assertEqual(extended.normalize_loss(0), 1)
        self.assertGreater(extended.normalize_loss(61), extended.normalize_loss(67.3))
        for v in [True, -1, float("nan"), float("inf")]:
            with self.assertRaises(ValueError):
                extended.normalize_loss(v)
        snapshot = extended.extract(sample())
        self.assertNotIn("scratch", json.dumps(snapshot))
        cell = extended.build(snapshot)["cells"][0]
        self.assertEqual(cell["id"], "engine%2Fa")
        event = cell["events"][0]
        self.assertEqual(event["date"], "2025-05-31")
        self.assertEqual(event["score"], 0.5)
        self.assertEqual(event["ref"], "100.0 CPL · run-1")

    def test_repeated_runs_link_to_one_tile(self):
        raw = sample("b,model,Research,2025-07-01T00:00:00Z,61,unused\n"
                     "a,model,Research,2025-06-01T00:00:00Z,82,unused\n")
        tiles = extended.build(extended.extract(raw))["cells"]
        self.assertEqual(len(tiles), 1)
        self.assertEqual([e["date"] for e in tiles[0]["events"]], ["2025-06-01", "2025-07-01"])

    def test_rejects_missing_duplicate_and_bad_data(self):
        for raw in (
            sample(name="precision_chess_missing.csv"), sample(""),
            sample("a,x,y,2025-01-01T00:00:00Z,13,ignore\n" * 2),
            sample("a,x,y,2025-01-01T00:00:00,13,ignore\n"),
            sample("a,x,y,2099-01-01T00:00:00Z,13,ignore\n"),
            sample("a,x,y,2025-01-01T00:00:00Z,NaN,ignore\n"),
            sample("a,x,y,2025-01-01T00:00:00Z,13\n"),
        ):
            with self.assertRaises(ValueError):
                extended.build(extended.extract(raw))

    def test_offline_snapshot_rebuild(self):
        snapshot = json.loads(extended.SNAPSHOT.read_bytes())
        obj = extended.build(snapshot)
        self.assertEqual(len(obj["cells"]), 31)
        self.assertEqual(len({c["group"] for c in obj["cells"]}), 9)
        base_ids = {json.loads(row).get("id") for row in
                    (extended.ROOT / "data/runs.jsonl").read_bytes().splitlines()}
        self.assertFalse(base_ids.intersection(row["id"] for row in snapshot["runs"]))
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "extended.json"
            self.assertTrue(extended.stage(target, obj))
            self.assertFalse(extended.stage(target, obj))
            self.assertEqual(target.read_bytes(), (extended.ROOT / "data/maps/extended.json").read_bytes())


if __name__ == "__main__":
    unittest.main()
