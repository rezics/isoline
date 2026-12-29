"""Paired comparisons preserve both the original test and the opponent."""
import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import professions
from epoch import encode
from maps import MAPS, validate


class ProfessionsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = professions.build()
        cls.cells = {c["id"]: c for c in cls.data["cells"]}

    def test_reproduce(self):
        blob = encode(self.data)
        self.assertEqual(blob, (MAPS / "professions.json").read_bytes())
        self.assertEqual(len(validate(blob)["cells"]), 78)
        self.assertEqual(sum(len(c["events"]) for c in self.cells.values()), 402)
        self.assertEqual(self.cells["gpqa-diamond"]["series"], "benchmarks/gpqa_diamond")
        science = self.cells["gpqa-diamond"]["events"]
        self.assertEqual(len(science), 22)
        self.assertTrue(all(e["n"] == 198 for e in science))
        self.assertEqual([round(max(e["score"] for e in science if e["date"] == day), 3)
                          for day in sorted({e["date"] for e in science})],
                         [.393, .533, .594, .773])
        self.assertTrue(all(c["humanUrl"] and c["population"] for c in self.cells.values()))

    def test_team_comparison_uses_one_coherent_team_per_subset(self):
        mit = self.cells["mit"]
        tiers = [self.cells[f"mit-{i}"] for i in range(1, 4)]
        self.assertEqual(mit["teamScores"], list(map(sum, zip(*(t["teamScores"] for t in tiers)))))
        self.assertEqual(mit["events"][0]["score"], 5/23)
        self.assertEqual(mit["opponent"], {"kind": "team", "value": 4.25/23, "best": 6/23})
        self.assertGreater(sum(max(t["teamScores"]) for t in tiers), 6)
        self.assertEqual(self.cells["geometry-30"]["opponent"]["kind"], "contest")
        self.assertNotIn("best", self.cells["geometry-30"]["opponent"])
        self.assertEqual(self.cells["nda"]["opponent"]["best"], .95)

    def test_only_pooled_preference_is_measured(self):
        jobs = [c for k, c in self.cells.items() if k.startswith("job-")]
        self.assertEqual(len(jobs), 44)
        for job in jobs:
            self.assertEqual(job["opponent"], {"kind": "pro", "value": .5})
            self.assertEqual({e["model"] for e in job["events"]}, set(professions.MODELS))
            for e in job["events"]:
                self.assertTrue(e["estimated"])
                self.assertEqual(e["n"], 5)
                self.assertAlmostEqual(e["score"], e["win"] + .5*e["tie"], delta=.013)
        pooled = self.cells["gdpval"]["events"]
        self.assertEqual([e["score"] for e in pooled], [.3715, .6035, .6705])
        self.assertFalse(any(e.get("estimated") for e in pooled))

    def test_reject_unreviewed_series_or_comparisons(self):
        for field, value in [("population", ""), ("series", "benchmarks/gpqa_diamond"),
                             ("opponent", {"kind": "pro", "value": .6, "best": .4}),
                             ("opponent", {"kind": "sample", "value": .6})]:
            bad = copy.deepcopy(self.data)
            bad["cells"][0][field] = value
            with self.assertRaises(ValueError):
                validate(encode(bad))
        bad = copy.deepcopy(self.data)
        bad["cells"][-1]["events"][0]["tie"] = 1
        with self.assertRaisesRegex(ValueError, "preference"):
            validate(encode(bad))
