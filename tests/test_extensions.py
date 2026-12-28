"""Offline fixtures and reproducibility checks for the extension maps."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import extensions as ext


class ExtensionTests(unittest.TestCase):
    def test_rebuild_matches_reviewed_files(self):
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder)
            sizes = ext.build(dest)
            self.assertEqual(sizes, {"education": 48, "economy": 21, "embodied": 24})
            self.assertEqual(sorted(p.stem for p in dest.iterdir()), sorted(sizes))
            for path in dest.iterdir():
                self.assertEqual(path.read_bytes(), (ext.ROOT / "data/maps" / path.name).read_bytes())

    def test_crosswalk_shared_strings_and_layout_guard(self):
        with tempfile.TemporaryDirectory() as folder:
            for width in (4, 3):
                path = Path(folder) / "test.xlsx"
                with ZipFile(path, "w") as book:
                    book.writestr("xl/workbook.xml", '<sheets><sheet/><sheet name="CIP-SOC"/></sheets>')
                    book.writestr("xl/sharedStrings.xml", "<sst><si><t>01.0000</t></si>"
                                  "<si><t>19-1011</t></si><si><t>title</t></si></sst>")
                    cells = "".join(f'<c t="s"><v>{i}</v></c>' for i in [0, 2, 1, 2][:width])
                    book.writestr("xl/worksheets/sheet2.xml", f"<sheetData><row>{cells}</row></sheetData>")
                if width == 4:
                    self.assertEqual(list(ext.crosswalk_rows(path)), [["01.0000", "title", "19-1011", "title"]])
                else:
                    with self.assertRaises(ValueError):
                        list(ext.crosswalk_rows(path))

    def test_context_maps_have_no_direct_scores(self):
        nem = ext.occupations()
        education = {c["id"]: c for c in ext.education(nem)["cells"]}
        economy = {c["id"]: c for c in ext.economy(nem)["cells"]}
        for cell in [*education.values(), *economy.values()]:
            self.assertNotIn("events", cell)
            self.assertEqual(len(set(cell["links"])), len(cell["links"]))
            for link in cell["links"]:
                target, code = link.split("/")
                self.assertEqual(target, "employment")
                self.assertIn(code, nem)
        self.assertNotIn("21", education)
        self.assertNotIn("55", education)
        self.assertEqual(sum(c["weight"] for c in education.values()), 2143)
        self.assertEqual(education["01"]["weight"], 91)
        self.assertEqual(education["49"]["weight"], 20)
        self.assertIn("employment/15-1252", education["11"]["links"])
        self.assertEqual(sum(len(c["links"]) for c in education.values()), 1211)
        self.assertEqual({k for k, c in education.items() if not c["links"]},
                         {"28", "32", "33", "34", "35", "36", "37", "53"})
        self.assertEqual(economy["62"]["weight"], 23_290_000)
        self.assertEqual(economy["state-local"]["weight"], 20_605_500)
        self.assertEqual(sum(c["weight"] for c in economy.values()), 160_458_500)
        for codes in ["13-2011 13-2011", "99-9999"]:
            with self.assertRaises(ValueError):
                ext.links({"id": "test", "occupations": codes}, nem)

    def test_success_rates_keep_protocols_and_units_separate(self):
        cells = {c["id"]: c for c in ext.embodied()["cells"]}
        events = [e for c in cells.values() for e in c["events"]]
        self.assertEqual(len(events), 116)
        self.assertEqual(len({e["ref"] for e in events}), 116)
        self.assertTrue(all(0 <= e["score"] <= 1 and "estimated" not in e for e in events))

        def result(key, model):
            return next(e for e in cells[key]["events"] if e["model"] == model)

        self.assertEqual(result("google-real-can", "RT-2-X")["score"], 0.907)
        self.assertEqual(result("google-vm-can", "RT-2-X")["score"], 0.787)
        self.assertEqual(result("google-va-can", "RT-2-X")["score"], 0.823)
        self.assertEqual(result("widowx-real-spoon", "RT-1-X")["score"], 0)
        self.assertEqual(result("widowx-vm-spoon", "CogACT")["n"], 120)
        self.assertEqual(result("libero-long", "OpenVLA (fine-tuned)")["n"], 1500)
        self.assertEqual(result("libero-long", "OpenVLA-OFT")["score"], 0.945)
        self.assertEqual(result("libero-long", "OpenVLA-OFT")["url"],
                         "https://arxiv.org/pdf/2502.19645v1#page=6")
        self.assertNotIn("n", result("libero-long", "X-VLA (0.9B)"))
        self.assertEqual([e["date"] for e in cells["libero-long"]["events"]],
                         ["2024-09-05"] * 3 + ["2025-02-27"] * 4 + ["2025-10-11"])

    def test_reject_invalid_measurements(self):
        row = ["example", 0, 20, 40, 100]
        table = {"table": "I", "setup": "libero", "results": [row]}
        study = {"paper": "2502.19645v1", "page": 6, "date": "2025-02-27", "unit": "percent", "tables": [table]}
        for bad in [{"date": "2027-01-01"}, {"unit": "fraction"}, {"paper": "2502.19645"},
                    {"tables": [table, table]}, {"tables": [dict(table, n=[1, 1, 1, 0])]},
                    {"tables": [dict(table, results=[row[:-1]])]},
                    {"tables": [dict(table, results=[["example", 10, 20, None, 40]])]}]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                ext.robot_events([{**study, **bad}])


if __name__ == "__main__":
    unittest.main()
