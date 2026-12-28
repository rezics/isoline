"""Offline checks of the occupational study, published maps and estimation links."""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import workmaps as work


def task_row(**fields):
    return {
        "job_code": "11-1011.00", "job": "Chief executives", "job_family": "Management",
        "computer_tasks": "6", "everyday_done": "6", "everyday_no_human_effort_needed": "1",
        "demanding_done": "6", "demanding_no_human_effort_needed": "0", **fields,
    }


def ballots():
    return [
        {"gdpval_task_id": "request-1", "occupation": "Layout Designers",
         "ai_work_by": "Claude Opus 4.5", "vote": str(i), "preference": str(score)}
        for i, score in enumerate((2, 0, -2), 1)
    ]


class WorkMapsTest(unittest.TestCase):
    def test_passes_are_counts_and_missing_is_distinct_from_zero(self):
        names = {"11-1011.00": "Chief Executives"}
        groups, counts = work.job_counts([task_row()], names)
        state = {"jobs": counts, "families": groups}
        actual = work.assignment_map(state, names, "everyday")["cells"][0]["events"][0]
        self.assertEqual((actual["n"], actual["score"]), (6, 1 / 6))
        self.assertEqual(work.assignment_map(state, names, "demanding")["cells"][0]["events"][0]["score"], 0)
        row = task_row(demanding_done="0", demanding_no_human_effort_needed="")
        state["jobs"] = work.job_counts([row], names)[1]
        self.assertNotIn("events", work.assignment_map(state, names, "demanding")["cells"][0])
        for rows in ([task_row(everyday_no_human_effort_needed="7")],
                     [task_row(demanding_done="0")], [task_row(), task_row()], [],
                     [task_row(job="Computer Programmers")]):
            with self.assertRaises(ValueError):
                work.job_counts(rows, names)

    def test_pairwise_panel_counts_independent_requests(self):
        titles = {"layoutdesigners": "x"}
        count, votes = work.vote_counts(ballots(), titles)
        self.assertEqual(count, 1)
        result = work.gdpval_map(
            {"votes": votes}, [{"id": "x", "label": "Layout Designers"}, {"id": "y"}]
        )
        event = result["cells"][0]["events"][0]
        self.assertEqual((event["n"], event["score"]), (1, 0.5))
        self.assertNotIn("events", result["cells"][1])
        for rows in (ballots()[:2], ballots() + ballots()[:1], [{**ballots()[0], "preference": "9"}]):
            with self.assertRaises(ValueError):
                work.vote_counts(rows, titles)

    def test_links_require_unique_titles_and_full_code_agreement(self):
        record = {"nem_code": "11-1011", "label": "Chief executives"}
        catalog = {"11-1011.00": "Chief Executives"}
        self.assertEqual(work.match([record], catalog), {"11-1011": "11-1011.00"})
        self.assertEqual(work.match([record], {"11-1011.03": "Chief Executives"}), {})
        self.assertEqual(work.match([record], {"11-1011.00": "Chief Architects"}), {})
        self.assertEqual(work.match([record], {**catalog, "11-2000.00": "Chief Executives"}), {})
        self.assertEqual(work.match([record, record], catalog), {})

    def test_pinned_rebuild_and_projections(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(work, "fetch", side_effect=AssertionError):
            output = Path(folder)
            info = work.compile_maps(output)
            self.assertEqual(set(info["maps"]), {"onet", "demanding", "employment", "skills", "gdpval"})
            self.assertFalse(any(c["changed"] for c in work.compile_maps(output)["maps"].values()))
            maps = {}
            for key in info["maps"]:
                path = output / (key + ".json")
                self.assertEqual(path.read_bytes(), (work.ROOT / "data/maps" / path.name).read_bytes())
                maps[key] = json.loads(path.read_bytes())["cells"]
        onet = {c["id"]: c for c in maps["onet"]}
        self.assertEqual(len(onet), 1016)
        self.assertEqual([c["id"] for c in maps["demanding"]], list(onet))
        self.assertEqual(sum(bool(c.get("events")) for c in maps["gdpval"]), 36)
        models = {v: [e for c in maps["gdpval"] for e in c.get("events", []) if e["model"] == v]
                  for v in work.MODELS.values()}
        self.assertEqual([sum(e["n"] for e in records) for records in models.values()], [98, 95, 93])
        for key in ("employment", "skills"):
            for cell in maps[key]:
                self.assertNotIn("events", cell)
                for ref in cell.get("links", []):
                    self.assertIn(ref.removeprefix("onet/"), onet)
        self.assertEqual(info["maps"]["employment"]["linked"], 819)
        self.assertEqual(sum("events" in onet[ref.split("/")[1]] for c in maps["employment"]
                             for ref in c.get("links", [])), 639)
        items = maps["employment"]
        total = sum(c["weight"] for c in items)
        self.assertAlmostEqual(total, 170267.2)
        for cell in items:
            self.assertAlmostEqual(cell["w"] * cell["h"], cell["weight"] / total)
        self.assertEqual(len(maps["skills"]), 17)
        self.assertEqual(sum(len(c["links"]) for c in maps["skills"]), 832)

    def test_source_hash_mismatch_keeps_existing_files(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            existing = output / "onet.json"
            existing.write_bytes(b"previous")
            with patch.object(work.urllib.request, "urlopen", return_value=io.BytesIO(b"incomplete")):
                with self.assertRaisesRegex(ValueError, "digest"):
                    work.compile_maps(output, refresh=True)
            self.assertEqual(existing.read_bytes(), b"previous")


if __name__ == "__main__":
    unittest.main()
