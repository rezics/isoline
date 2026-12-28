"""Offline translation tests. All output and caches stay in a disposable project."""

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import translate as tr


def values(prompt):
    return json.loads(prompt.split("### Source Data\n")[1])


def fake_model(prompt):
    return json.dumps({k: "✓ " + v for k, v in values(prompt).items()})


class TranslationTest(unittest.TestCase):
    def setUp(self):
        scratch = tr.ROOT / ".temp/translator"
        scratch.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.ui = self.root / "src/messages"
        self.labels = self.root / "public/languages"
        self.map = self.root / "data/maps/test.json"
        self.source = {"name": "Scores", "about": "View 42 scores.", "metric": "Median",
                       "credit": "Do not translate", "source": "https://example.org",
                       "cells": [{"label": "Cells", "group": "Tasks", "detail": "Read more",
                                  "events": [{"model": "Example", "score": 0.42}]},
                                 {"label": "Cells", "group": "Tasks"}]}
        tr.save(self.map, self.source)
        tr.save(self.ui / "en.json", {"one": "Cells", "two": "View {count}", "three": "Cells"})
        self.complete = tr.complete
        model = patch.object(tr, "complete", side_effect=fake_model)
        self.model = model.start()
        self.addCleanup(model.stop)

    def run_cli(self, command):
        return tr.execute(command.split(), self.root)

    def test_languages_and_json_cli(self):
        result = self.run_cli("--list")
        rows = result["languages"]
        self.assertEqual(len(rows), 102)
        self.assertEqual(len({item["locale"] for item in rows}), 102)
        codes = {i["code"]: i["locale"] for i in rows}
        self.assertEqual(len(codes), 102)
        self.assertEqual([codes[k] for k in ("zh", "zh-TR", "tl", "mn", "kk")],
                         ["zh-Hans", "zh-Hant", "fil", "mn-Mong", "kk-Arab"])
        self.assertEqual({i["locale"] for i in rows if i["dir"] == "rtl"},
                         {"ar", "fa", "he", "ur", "yi", "ug", "kk-Arab", "ckb", "sd", "ps"})
        for args, status in [(["--help"], 0), (["--bad"], 1), (["--jobs", "NaN"], 1),
                             (["--changed", "--locale", "../en"], 1)]:
            out = io.StringIO()
            with redirect_stdout(out):
                self.assertEqual(tr.main(args), status)
            self.assertEqual(json.loads(out.getvalue())["ok"], not status)
        self.model.assert_not_called()

    def test_map_allowlist_dedup_and_scope(self):
        expected = {"Scores", "Median", "View 42 scores.", "Tasks", "Cells", "Read more"}
        self.assertEqual(set(tr.labels(self.root)), expected)
        result = self.run_cli("--changed --labels-only --locale kk,ar --locale kk-Arab")
        self.assertEqual([r["locale"] for r in result["locales"]], ["kk-Arab", "ar"])
        self.assertEqual(self.model.call_count, 2)
        self.assertIn("Arabic Kazakh", self.model.call_args_list[0].args[0])
        self.assertFalse((self.ui / "ar.json").exists())
        self.assertEqual(set(tr.read(self.labels / "ar.json")), expected)
        self.assertTrue(self.run_cli("--check --labels-only")["ok"])

    def test_offline_and_incremental(self):
        self.assertFalse(self.run_cli("--check --changed --locale it")["ok"])
        self.model.assert_not_called()
        self.assertFalse((self.root / ".isoline").exists())
        result = self.run_cli("--changed --locale it")
        self.assertEqual(result["locales"][0]["generated"], 7)
        self.assertEqual(self.model.call_count, 1)
        self.assertTrue(self.run_cli("--check")["ok"])
        self.assertEqual(self.run_cli("--changed")["locales"][0]["written"], [])
        self.model.assert_called_once()
        receipt = self.root / "data/translation/generated/it.json"
        self.assertTrue(tr.read(receipt)["machineTranslated"])
        tr.save(self.ui / "en.json", {"one": "Cell", "two": "View {count}"})
        self.source["cells"][0]["detail"] = "Read less"
        tr.save(self.map, self.source)
        self.assertFalse(self.run_cli("--check")["ok"])
        report = self.run_cli("--changed")["locales"][0]
        self.assertEqual(report["removed"], 2)
        self.assertEqual(set(values(self.model.call_args.args[0]).values()), {"Cell", "Read less"})
        self.assertEqual(tr.read(self.ui / "it.json"), {"one": "✓ Cell", "two": "✓ View {count}"})
        self.assertNotIn("Read more", tr.read(self.labels / "it.json"))
        self.assertTrue(self.run_cli("--check")["ok"])

    def test_human_packs_and_overrides(self):
        manual = self.ui / "es.json"
        tr.save(manual, {"one": "Celdas"})
        original = manual.read_bytes()
        tr.save(self.labels / "es.json", {"Scores": "Puntuaciones"})
        self.run_cli("--changed --locale es,pt")
        self.assertEqual(manual.read_bytes(), original)
        self.assertEqual(tr.read(self.labels / "es.json")["Scores"], "Puntuaciones")
        self.assertFalse(self.run_cli("--check --locale es")["ok"])
        other = self.ui / "pt.json"
        tr.save(other, dict(tr.read(other), one="Células"))
        tr.save(self.ui / "en.json", {"one": "New label"})
        self.run_cli("--changed --locale pt")
        self.assertEqual(tr.read(other), {"one": "Células"})
        self.assertEqual(self.run_cli("--check --locale pt")["locales"][0]["machine"]["ui"], 0)

    def test_limit_concurrency_and_resume(self):
        result = self.run_cli("--changed --locale it,ar --limit 2 --batch-size 1 --jobs 2")
        self.assertEqual([r["generated"] for r in result["locales"]], [2, 0])
        self.assertFalse((self.labels / "ar.json").exists())
        self.assertEqual(self.model.call_count, 2)
        (self.ui / "it.json").unlink()
        report = self.run_cli("--changed --locale it --ui-only")["locales"][0]
        self.assertEqual(report["cached"], 2)
        self.assertEqual(self.model.call_count, 2)
        self.assertTrue(self.run_cli("--check --locale it --ui-only")["ok"])

    def test_recovery_after_server_failure(self):
        command = "--changed --locale it --ui-only --batch-size 1 --jobs 1 --retries 0"
        self.model.side_effect = ['{"0":"Celle"}', OSError("offline")]
        # Simulate the server going away after the first checkpoint, in order.
        with patch.object(tr, "as_completed", side_effect=iter):
            with self.assertRaisesRegex(OSError, "127.0.0.1"):
                self.run_cli(command)
        self.assertFalse((self.ui / "it.json").exists())
        self.model.side_effect = ['{"0":"Vedi {count}"}']
        result = self.run_cli(command)
        self.assertEqual(result["locales"][0]["cached"], 1)
        self.assertEqual(tr.read(self.ui / "it.json")["one"], "Celle")

    def test_concurrent_edit_aborts_before_writes(self):
        def edit(message):
            tr.save(self.labels / "it.json", {"Cells": "Celle"})
            return fake_model(message)

        self.model.side_effect = edit
        with self.assertRaisesRegex(ValueError, "changed during translation"):
            self.run_cli("--changed --locale it")
        self.assertFalse((self.ui / "it.json").exists())
        self.assertEqual(tr.read(self.labels / "it.json"), {"Cells": "Celle"})
        self.model.reset_mock()
        report = self.run_cli("--changed --locale it")["locales"][0]
        self.assertEqual(report["cached"], 7)
        self.model.assert_not_called()

    def test_chat_contract_and_truncation(self):
        with patch.object(tr.http.client, "HTTPConnection") as http:
            conn = http.return_value
            response = conn.getresponse.return_value
            response.status = 200
            response.read.return_value = b'{"choices":[{"finish_reason":"length"}]}'
            with self.assertRaisesRegex(ValueError, "incomplete"):
                self.complete("Example")
            http.assert_called_once_with("127.0.0.1", 8797, timeout=180)
            method, route, body, _ = conn.request.call_args.args
            self.assertEqual((method, route), ("POST", "/v1/chat/completions"))
            self.assertEqual(json.loads(body)["messages"], [{"role": "user", "content": "Example"}])

    def test_partial_batch_and_invalid_responses(self):
        self.model.side_effect = ['{"0":"Celle","1":"Vedi"}', '{"0":"Vedi {count}"}']
        self.assertTrue(self.run_cli("--changed --locale it --ui-only")["ok"])
        self.assertEqual(values(self.model.call_args.args[0]), {"0": "View {count}"})
        for response in ['{"0":"A","0":"B"}', '{"0":"A","1":"B","2":"C"}', '{"0":', '[]']:
            self.model.side_effect = [response]
            result = self.run_cli("--changed --locale nl --ui-only --retries 0")
            self.assertFalse(result["ok"])
            self.assertFalse((self.ui / "nl.json").exists())
        self.model.side_effect = [ValueError("incomplete completion"), '{"0":"Cellen"}',
                                  '{"0":"Bekijk {count}"}']
        self.assertTrue(self.run_cli("--changed --locale nl --ui-only --retries 1")["ok"])

    def test_validation_and_glossary(self):
        text = "ISOLINE {{n}} <b>{foo}</b> ${id} %s +3.5%\n2026"
        self.assertIsNone(tr.validate(text, text.replace("{{n}}", "").replace("%s", "%s {{n}}"),
                                      ["ISOLINE"]))
        for part in ["ISOLINE", "{{n}}", "<b>", "{foo}", "${id}", "%s", "+", ".", "%\n", "2026"]:
            self.assertTrue(tr.validate(text, text.replace(part, ""), ["ISOLINE"]), part)
        for target in ["", None, {}, "Hi \u202e", "Hi <script>", "Translation: Hi"]:
            self.assertTrue(tr.validate("Hi", target, []))
        glossary = tr.read(tr.CONFIG / "glossary.json")
        prompt = tr.prompt({"0": "Switch map"}, {"locale": "es", "name": "Spanish"}, glossary)
        self.assertIn("Cambiar de mapa", prompt)

    def test_duplicate_source_keys_rejected(self):
        (self.ui / "en.json").write_text('{"ok":"OK","ok":"Overwritten"}', encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Duplicate key"):
            self.run_cli("--changed --locale ar")
        self.model.assert_not_called()


if __name__ == "__main__":
    unittest.main()
