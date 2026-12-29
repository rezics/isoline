"""Human references must refer to the same task and scale as the model."""
import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import human
from epoch import encode
from maps import MAPS, validate


class HumanTest(unittest.TestCase):
    def test_mean_and_inverse_cdf_with_ties(self):
        row = {"maximum": 3, "people": 10, "frequencies": [1, 4, 4, 1], "reportedMean": 1.5}
        self.assertEqual(human.distribution(row), {"mean": .5, "p50": 1/3, "p90": 2/3})
        for bad in ({"people": 11}, {"reportedMean": 1.6}, {"frequencies": [-1, 6, 4, 1]},
                    {"maximum": 4}, {"frequencies": [1., 4, 4, 1]}):
            with self.assertRaises(ValueError):
                human.distribution({**row, **bad})

    def test_zero_shot_scores_are_fractions_but_human_scores_are_percentages(self):
        row = {"task": "fixture", "label": "Test", "group": "Group",
               "metric": "exact_str_match", "meanPct": 25, "zeroShot": {"PaLM_535b": .3}}
        cell = human.bigbench(row)
        self.assertEqual(cell["human"], {"mean": .25})
        self.assertNotIn("humanN", cell)
        self.assertEqual(cell["events"][0]["score"], .3)
        for bad in ({"metric": "normalized_aggregate_score"}, {"meanPct": True},
                    {"zeroShot": {"PaLM_535b": 30}}, {"zeroShot": {}}):
            with self.assertRaises(ValueError):
                human.bigbench({**row, **bad})

    def test_reproduction_and_populations(self):
        obj = human.build()
        self.assertEqual(encode(obj), (MAPS / "human.json").read_bytes())
        by_id = {c["id"]: c for c in validate(encode(obj))["cells"]}
        self.assertEqual(len(by_id), 181)
        self.assertEqual(sum("mean" in c.get("human", {}) for c in by_id.values()), 180)
        self.assertEqual(sum("p90" in c.get("human", {}) for c in by_id.values()), 17)
        self.assertNotIn("human", by_id["gdpval-gold"])
        self.assertEqual(by_id["phybench"]["human"], {"mean": .619})
        self.assertEqual(by_id["osworld-calc"]["events"][0]["n"], 47)
        self.assertNotIn("humanN", by_id["osworld-calc"])
        self.assertEqual(by_id["blink-counting"]["humanN"], 2)
        self.assertEqual(by_id["manbench-spatial"]["human"], {"mean": .5456})
        self.assertEqual(by_id["manbench-spatial"]["events"][0]["date"], "2025-07-31")
        self.assertAlmostEqual(by_id["dnc-2026-japanese"]["events"][0]["score"], .9)
        self.assertEqual(by_id["dnc-2026-geography"]["humanN"], 143237)
        self.assertEqual(by_id["dnc-2026-geography"]["human"]["p90"], .81)
        self.assertNotIn("dnc-2026-listening", by_id)
        for bad in ({"human": {"mean": 2}}, {"human": {"mean": .5, "p50": .7, "p90": .2}},
                    {"humanN": 0}, {"population": " "}, {"humanUrl": "no"}):
            fixture = copy.deepcopy(obj["cells"][0])
            fixture.update(bad)
            with self.assertRaises(ValueError):
                validate(encode({**obj, "cells": [fixture]}))

    def test_matched_report_dates_and_protocols(self):
        tasks = {c['id']: c for c in human.build()['cells']}

        def peaks(key):
            days = {}
            for e in tasks[key]['events']:
                days[e['date']] = max(e['score'], days.get(e['date'], 0))
            return days

        self.assertEqual(peaks('big-emoji_movie'), {
            '2022-06-06': .32, '2022-06-08': .12, '2022-06-15': .34,
        })
        self.assertEqual(list(peaks('blink-counting')), ['2024-04-18', '2024-07-03'])
        for key, cell in tasks.items():
            events = cell['events']
            self.assertEqual(len({e['model'] for e in events}), len(events))
            if key.startswith('osworld-'):
                self.assertEqual(len(events), 27)
                self.assertEqual(len({e['n'] for e in events}), 1)
                self.assertEqual(sum(e['date'] == '2024-04-11' for e in events), 16)
                self.assertTrue(events[-1]['url'].endswith('2410.08164v1#A2.T8'))
            if key.startswith('blink-'):
                self.assertEqual(sum(e['date'] == '2024-04-18' for e in events), 17)
        self.assertAlmostEqual(peaks('osworld-vscode')['2024-10-10'], .5217)
        self.assertAlmostEqual(peaks('gpqa-diamond')['2023-11-20'], .393)
        self.assertAlmostEqual(peaks('gpqa-diamond')['2024-06-20'], .594)
        self.assertEqual(sum(len(peaks(k)) > 1 for k in tasks), 150)
        for bad in ({'id': 'chrome'}, {'n': 5}, {'agentPct': -1}):
            row = {'id': 'vscode', 'n': 23, 'agentPct': 52.17}
            with self.assertRaises(ValueError):
                human.agent_s(row, {**row, **bad})

    def test_gpqa_pass_one_and_pool_are_explicit(self):
        row, = human.rows('gpqa')
        c = human.gpqa(row)
        self.assertEqual(c['series'], 'benchmarks/gpqa_diamond')
        self.assertAlmostEqual(c['human']['mean'], .697)
        self.assertNotIn('humanN', c)
        self.assertEqual(max(e['score'] for e in c['events']), .773)
        with self.assertRaises(ValueError):
            human.gpqa({**row, 'questions': 546})
        with self.assertRaisesRegex(ValueError, 'Unreviewed'):
            validate(encode({**human.build(), 'cells': [{**c,'series':'benchmarks/math_level_5'}]}))
