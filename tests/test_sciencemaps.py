"""Offline regression tests for the six science maps."""

import copy
import csv
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import sciencemaps as science


def submission(*rows):
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(["Models", "Data Source", *science.SUBJECTS])
    for name, origin, value in rows:
        writer.writerow([name, origin, *[value] * len(science.SUBJECTS)])
    return stream.getvalue()


class ScienceMapTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = json.loads(science.SOURCE.read_bytes())
        cls.maps = {view["id"]: view for view in science.build(cls.snapshot)}

    def test_reproducible_inputs_and_outputs(self):
        self.assertEqual(set(self.maps), {"research", "academic", "subjects", "engineering",
                                         "math", "livebench"})
        with tempfile.TemporaryDirectory() as tmp:
            for key, view in self.maps.items():
                path = Path(tmp) / f"{key}.json"
                self.assertTrue(science.save(path, view))
                self.assertFalse(science.save(path, view))
                self.assertEqual(path.read_bytes(), (science.ROOT / "data/maps" / path.name).read_bytes())
                cells = view["cells"]
                self.assertEqual(len({c["id"] for c in cells}), len(cells))
                for cell in cells:
                    for row in cell.get("events", []):
                        self.assertTrue(row["url"].startswith("https://"))
                        self.assertTrue(row["ref"] and row["model"])
                        self.assertTrue(0 <= row["score"] <= 1)

    def test_catalogs_preserve_missing_measurements(self):
        research, academic = (self.maps[k]["cells"] for k in ("research", "academic"))
        self.assertEqual((len(research), len(academic)), (149, 252))
        self.assertAlmostEqual(sum(c["weight"] for c in research), 1)
        self.assertAlmostEqual(sum(c["weight"] for c in academic), 26)
        for catalog in (research, academic):
            self.assertTrue(any("links" in c for c in catalog))
            self.assertTrue(any("links" not in c for c in catalog))
            self.assertFalse(any("events" in c for c in catalog))
        with self.assertRaises(ValueError):
            science.academic_map(self.snapshot["fields"][:-1])

    def test_mmlu_revision_and_withdrawal_handling(self):
        snapshots = [("2024-07-31", "a" * 40), ("2024-08-10", "b" * 40)]
        before = submission(("stable", "TIGER-Lab", 0), ("removed", "TIGER-Lab", 1),
                            ("edited", "TIGER-Lab", 0.9))
        after = submission(("stable", "TIGER-Lab", 0), ("edited", "TIGER-LAb", 0.7),
                           ("vendor", "Self-Reported", 1))
        with patch.object(science, "subject_snapshots", return_value=snapshots), \
                patch.object(science, "fetch", side_effect=[(before, "x", None), (after, "y", None)]):
            rows = science.collect_subjects()
        records = {ev["model"]: ev for ev in science.subjects_map(rows)["cells"][0]["events"]}
        self.assertEqual(set(records), {"stable", "edited"})
        self.assertEqual(records["stable"]["date"], snapshots[0][0])
        self.assertEqual(records["stable"]["score"], 0)
        self.assertEqual(records["edited"]["date"], snapshots[1][0])
        self.assertEqual(records["edited"]["score"], 0.7)
        self.assertIn("b" * 40, records["edited"]["url"])
        for text in (submission(("A", "TIGER-Lab", "NaN")), submission(("A", "vendor", 0.5)),
                     submission(("A", "TIGER-Lab", 0.3), ("A", "TIGER-Lab", 0.8))):
            with self.assertRaises(ValueError):
                science.subject_rows(text)

    def test_protocol_boundaries(self):
        splits = self.maps["engineering"]["cells"]
        self.assertEqual([c["id"] for c in splits], ["low", "medium", "high"])
        for cell in splits:
            self.assertEqual(len(cell["events"]), 28)
            self.assertFalse(any("LoongFlow" in e["model"] for e in cell["events"]))
        high = next(c for c in splits if c["id"] == "high")
        self.assertTrue(any(e["score"] == 0 for e in high["events"]))
        suites = {c["id"]: c for c in self.maps["livebench"]["cells"]}
        self.assertTrue({"coding", "coding-20261106", "design", "design-20261106"} <= suites.keys())
        for suite in suites.values():
            edition = suite["group"].split()[1]
            self.assertTrue(all(e["date"] >= edition for e in suite["events"]))
        old = [c for c in self.maps["math"]["cells"] if c["group"].endswith("2026-01-08")]
        self.assertFalse(any(e["model"] == "nemotron-3-super-120b-a12b"
                             for c in old for e in c["events"]))

    def test_livebench_timestamps_and_unknown_values(self):
        releases = {"Mathematics": ["AMPS_Hard", "math_comp"]}
        table = "model,AMPS_Hard,math_comp\nA,0,\nB,n/a,74\n"
        initial = {"sha256": "unmodified", "date": "2024-08-15"}
        with patch.object(science, "fetch", side_effect=[
            (json.dumps(releases), "a", None), (table, "unmodified", None)
        ]):
            result = science.collect_live("20240624", True, initial)
        self.assertEqual(result["date"], initial["date"])
        self.assertEqual(result["rows"], [["A", [0.0, None]], ["B", [None, 0.74]]])
        with patch.object(science, "fetch", side_effect=[
            (json.dumps(releases), "a", None), (table, "modified", None)
        ]), self.assertRaises(ValueError):
            science.collect_live("20240624", True, initial)
        damaged = copy.deepcopy(self.snapshot["live"])
        damaged["20260625"]["rows"][0][1][0] = -1
        with self.assertRaises(ValueError):
            science.live_map(damaged, True)


if __name__ == "__main__":
    unittest.main()
