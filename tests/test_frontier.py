"""Offline tests for the evidence crosswalk and v1 placement."""

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import frontier


class FrontierTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = frontier.build()
        cls.cells = cls.data["cells"]
        cls.by_id = {c["id"]: c for c in cls.cells}
        cls.series = frontier.read_json(frontier.ROOT / "data/epoch.json")["series"]

    def test_offline_cli(self):
        scratch = frontier.ROOT / ".temp/catalog"
        scratch.mkdir(exist_ok=True, parents=True)
        with tempfile.TemporaryDirectory(dir=scratch) as stage:
            result = subprocess.run(
                [sys.executable, frontier.__file__, "--output", stage],
                check=True, capture_output=True, cwd=stage,
            )
            status = json.loads(result.stdout)
            self.assertTrue(status["ok"])
            self.assertFalse(status["verifiedStudy"])
            self.assertEqual((Path(stage) / "frontier.json").read_bytes(),
                             (frontier.MAPS / "frontier.json").read_bytes())

    def test_fixed_layout_v1(self):
        self.assertEqual(self.data["metric"], "Evidence index")
        self.assertEqual(len(self.by_id), 256)
        counts = Counter(c["group"] for c in self.cells)
        self.assertEqual(len(counts), 16)
        self.assertEqual(set(counts.values()), {16})
        order = "\n".join(c["id"] for c in self.cells).encode()
        self.assertEqual(hashlib.sha256(order).hexdigest(),
                         "e80763d5347211e2a3a48986811079928183896398b0a1cde43cbba4840ef0df")
        for i, cell in enumerate(self.cells):
            self.assertEqual(cell["x"], ((i // 16 % 4) * 4 + i % 4) / 16)
            self.assertEqual(cell["y"], ((i // 64) * 4 + i // 4 % 4) / 16)
            self.assertEqual((cell["w"], cell["h"]), (1 / 16, 1 / 16))

    def test_no_synthetic_observations(self):
        direct = {c["direct"]: c["label"] for c in self.cells if "direct" in c}
        self.assertEqual(direct, {"benchmarks/" + k: v for k, v in self.series.items()})
        links = set()
        for cell in self.cells:
            self.assertTrue({"score", "events", "model"}.isdisjoint(cell))
            self.assertNotEqual("direct" in cell, bool(cell.get("links")))
            targets = cell.get("links", [])
            self.assertEqual(len(targets), len(set(targets)))
            links.update(targets)
        self.assertTrue(set(direct) <= links)
        self.assertEqual({s.split("/")[0] for s in links}, {
            "benchmarks", "onet", "demanding", "gdpval", "subjects",
            "embodied", "livebench", "engineering",
        })

    def test_boundary_and_timing(self):
        self.assertEqual(self.by_id["debugging"]["links"],
                         ["benchmarks/swe_bench_verified", "demanding/15-1251.00"])
        self.assertEqual(self.by_id["contract-review"]["links"],
                         ["demanding/11-9141.00", "gdpval/23-1011", "subjects/law"])
        for source in ("onet", "demanding", "gdpval"):
            rows = frontier.read_json(frontier.MAPS / (source + ".json"))["cells"]
            first = {row["id"]: min(e["date"] for e in row["events"]) for row in rows
                     if row.get("events")}
            for c in self.cells:
                for link in c.get("links", []):
                    name, key = link.split("/")
                    if name == source:
                        self.assertEqual(first[key], "2026-12-22")

    def test_bad_or_unsupported_links(self):
        for tokens in [["=math_level_5"], ["=math_level_5", "gpqa_diamond"],
                       ["gpqa_diamond"] * 2, ["onet/15-1251.00"], ["e1@15-0000.00"],
                       ["frontier/math-l5"], ["gdpval/00-0000"]]:
            with self.subTest(tokens=tokens), self.assertRaises(ValueError):
                frontier.evidence(tokens, "Generic task", self.series, {"onet/15-1251.00"}, set())
        self.assertEqual(frontier.evidence([], "Unlinked", self.series, set(), set()), {})

    def test_exercise_and_coverage_must_both_match(self):
        with patch.object(frontier, "study_rows", side_effect={
            "jobs.csv": [{"job_code": "15-1251.00", "everyday_done": "2", "demanding_done": "0"}],
            "assignments.csv": [
                {"job_code": "15-1251.00", "level": level, "onet_task_id": "1267"}
                for level in ("everyday", "demanding")
            ],
        }.get):
            frontier.verify_study({"e1267@15-1251.00"})
            for ref in ("d1267@15-1251.00", "e1268@15-1251.00", "e1267@15-1252.00"):
                with self.subTest(ref=ref), self.assertRaises(ValueError):
                    frontier.verify_study({ref})


if __name__ == "__main__":
    unittest.main()
