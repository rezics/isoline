"""Human comparisons v2. Rebuild from reviewed aggregate facts and the frozen Atlas."""

import argparse
import calendar
import json
from pathlib import Path

from check import ATLAS
from epoch import ROOT, encode
from maps import require, validate

INPUT = ROOT / "data/human"
BIG = "https://github.com/google/BIG-bench/blob/{}/bigbench/benchmark_tasks/"
# Earliest reviewed snapshots with identical score files AND the final rater file.
# These are archive dates. Never infer a run date from a model's launch.
BIG_BATCHES = {
    "2022-06-06": "74b8876d5a95a29524592f94084694bbc6ad8a5c",
    "2022-06-08": "a74a59595c8fe9409b510378c0d4bda2ca035b84",
    "2022-06-15": "0ba0b5087c69982a9ef17cecf92f7f114ee2f83f",
}
SYSTEMS = {"BIG-G_128b_T=0": "Google BIG-G 128B T=0", "GPT_GPT-3-200B": "GPT-3 200B",
           "PaLM_535b": "Google PaLM 535B"}
DNC = "https://www.dnc.ac.jp/kyotsu/hyouka/r8_hyouka/r8_data.html"
LIFEPROMPT = "https://note.com/lifeprompt/n/nb87edfb2e7ca"


def month_end(month):
    year, n = map(int, month.split('-'))
    return month + '-' + str(calendar.monthrange(year, n)[1])


def original_cells(atlas):
    # Keep the real population and the assessment denominator on the same record.
    math = atlas["imo"]
    cells = []
    for h in math["human"]:
        dist = next(t for t in h["distributions"] if t["item"] == "total")
        cells.append({
            "id": "imo-" + str(h["edition"]), "label": "IMO " + str(h["edition"]),
            "group": "Mathematical proofs", "unitMax": 42,
            "human": {k: dist[k]/42 for k in ("mean", "p50", "p90")},
            "population": "IMO contestants", "humanN": dist["n"], "humanUrl": h["source"],
            "events": [{"date": min(atlas["snapshot"],month_end(i["document_month"])), "model": i["system"],
                        "score": i["score"]/42, "ref": i["grading"], "url": i["source"]}
                       for i in math["ai"] if i["edition"] == h["edition"]]
        })
    physics = atlas["phybench"]
    cells += [{"id": "phybench", "label": "PHYBench", "group": "Physics",
               "human": {"mean": physics["human"]["mean_accuracy_pct"]/100},
               "humanN": physics["human"]["people"], "humanUrl": physics["source"],
               "population": "Peking University physics students",
               "detail": "Students attempted a sample of problems. Models attempted the full set.",
               "events": [{"date": month_end(physics["document_month"]), "model": i["system"],
                           "score": i["accuracy_pct"]/100, "ref": "PHYBench · Figure 1",
                           "url": physics["source"]} for i in physics["ai"]]}]
    gold = atlas["gdpval"]
    cells += [{"id":"gdpval-gold","label":"GDPval Gold","group":"Professional work",
               "detail":"Expert preference, wins plus full credit for ties. Pooled across occupations.",
               "events":[{"date":month_end(gold["document_month"]), "score":i["win_or_tie_pct"]/100,
                          "model":i["system"], "ref":"GDPval Gold · Figure 5","n":220,
                          "url":"https://arxiv.org/html/2510.04374v1"} for i in gold["ai"]]}]
    return cells


def rows(name):
    for line in (INPUT / (name + ".jsonl")).read_text(encoding="utf-8").splitlines():
        yield json.loads(line)


def fraction(value, maximum=100):
    require(type(value) in (int, float) and 0 <= value <= maximum, "Score out of range")
    return value / maximum


def big_event(key, metric, system, value):
    day = "2022-06-06"
    if system == "PaLM_535b":
        day = "2022-06-15"
    elif system == "GPT_GPT-3-200B" and key in {"emoji_movie", "strategyqa"}:
        day = "2022-06-08"
    return {"date": day, "model": SYSTEMS[system], "score": fraction(value, 1),
            "ref": f"BIG-bench · {key} · {metric} · 0-shot",
            "url": BIG.format(BIG_BATCHES[day]) + f"{key}/results/scores_{system}.json"}


def bigbench(row):
    key, metric = row["task"], row["metric"]
    require(metric in {"multiple_choice_grade", "exact_str_match"}, "Unsupported BIG-bench metric")
    require(row["zeroShot"] and row["zeroShot"].keys() <= SYSTEMS.keys(), "Unknown zero-shot run")
    detail = ("Multiple-choice score." if metric == "multiple_choice_grade" else "Exact match rate.")
    return {
        "id": "big-" + key, "label": row["label"], "group": row["group"],
        "population": "BIG-bench expert raters", "human": {"mean": fraction(row["meanPct"])},
        "humanUrl": BIG.format(BIG_BATCHES["2022-06-06"]) + "task_human_eval.pkl",
        "humanRef": f"average / {key} / {metric}",
        "detail": detail + " Raters could search online and answered samples. Models saw no examples. "
                  "The date is the archive revision. These are historical models.",
        "events": [big_event(key, metric, system, value)
                   for system, value in row["zeroShot"].items()],
    }


# Publication dates refer to the cited revision. A paper-wide participant count
# does not identify how many distinct people attempted a specific category.
STUDIES = {
    "osworld": ("OSWorld v2 · Tables 10, 14", "2024-05-30", "https://arxiv.org/html/2404.07972v2#A3.T14",
                "Desktop applications", "Computer science students in OSWorld",
                "Task success rate by application. The sample size counts tasks. Agent inputs vary."),
    "blink": ("BLINK v4 · Table 1", "2024-07-03", "https://arxiv.org/html/2404.12390v4#S4.T1",
              "Visual perception", "BLINK coauthors",
              "Test accuracy averaged over two authors. This is a small reference group."),
    "manbench": ("MANBench · Table 5", "2025-07", "https://aclanthology.org/2025.findings-acl.178.pdf#page=13",
                 "Multimodal reasoning", "Chinese participants in MANBench",
                 "Accuracy on the Chinese test. The study split the questions among 575 people and allowed skips."),
}


# Only the additional configurations in the later table get the later date.
# The original table, including the human row, matches column by column.
EARLY = {
    "osworld": ("OSWorld v1 · Tables 10, 14", "2024-04-11", "https://arxiv.org/html/2404.07972v1#A3.T14"),
    "blink": ("BLINK v1 · Table 1", "2024-04-18", "https://arxiv.org/html/2404.12390v1#S4.T1"),
}
OS_V1 = {"Mixtral-8x7B", "GPT-3.5", "Gemini-Pro", "GPT-4",
         "CogAgent", "Gemini-ProV", "GPT-4V", "Claude-3-Opus"}


def reported(name, system, key):
    first = (name == "osworld" and system.split(" · ")[0] in OS_V1 or
             name == "blink" and system not in {"GPT-4 Turbo [ 62 ]", "GPT-4o [ 62 ]"})
    ref, published, url = EARLY[name] if first else STUDIES[name][:3]
    day = month_end(published) if len(published) == 7 else published
    return {"date": day, "url": url, "ref": f"{ref} · {key} · {published}"}


def agent_s(row, matched):
    require(row["id"] == matched["id"] and row["n"] == matched["n"], "Unmatched OSWorld domain")
    return {"date": "2024-10-10", "model": "Agent S · GPT-4o · Screen + A11y",
            "score": fraction(matched["agentPct"]), "n": matched["n"],
            "ref": f"Agashe et al. · Agent S v1 · Table 8 · {row['id']}",
            "url": "https://arxiv.org/html/2410.08164v1#A2.T8"}


def study(name):
    ref, published, url, group, population, detail = STUDIES[name]
    if name in EARLY:
        ref, published, url = EARLY[name]
    extra = {r["id"]: r for r in rows("agent-s")} if name == "osworld" else {}
    systems = None
    for r in rows(name):
        scores = r["modelPct"]
        if systems is None:
            systems = scores.keys()
        require(scores and scores.keys() == systems, f"Inconsistent system columns in {name}")
        location = f"{ref} · {r['id']} · {published}"
        events = [{"model": system, "score": fraction(score), "n": r["n"],
                   **reported(name, system, r["id"])} for system, score in scores.items()]
        if name == "osworld":
            events.append(agent_s(r, extra.pop(r["id"])))
        yield {
            "id": name + "-" + r["id"], "label": r["label"], "group": group,
            "population": population, "detail": detail,
            "human": {"mean": fraction(r["meanPct"])}, "humanUrl": url, "humanRef": location,
            **({"humanN": 2} if name == "blink" else {}),
            "events": sorted(events, key=lambda e: e["date"]),
        }
    require(not extra, "Unmatched Agent S application")


def distribution(row):
    top, n, counts = row["maximum"], row["people"], row["frequencies"]
    require(type(top) is int and top > 0 and type(n) is int and n > 0 and len(counts) == top + 1
            and all(type(c) is int and c >= 0 for c in counts) and sum(counts) == n,
            "Incomplete score distribution")
    average = sum(i * c for i, c in enumerate(counts)) / n
    require(abs(average - row["reportedMean"]) <= 0.005, "Mean differs from DNC")
    result = {"mean": average / top}
    total = 0
    for score, count in enumerate(counts):
        total += count
        for q in (50, 90):
            if 100 * total >= n * q:
                result.setdefault(f"p{q}", score / top)
    return result


def common_test(row):
    require(set(row["points"]) == {"GPT-5.2 Thinking", "Gemini 3.0 Pro", "Claude Opus 4.5"},
            "Incomplete LifePrompt results")
    return {
        "id": "dnc-2026-" + row["id"], "label": row["label"], "group": "Japan Common Test 2026",
        "population": "Students taking this subject in Japan’s main university entrance test",
        "humanN": row["people"], "humanUrl": DNC, "human": distribution(row),
        "humanRef": f"DNC · 2026-06-30 · 02 CSV · L{row['line']}", "unitMax": row["maximum"],
        "detail": "Same exam paper. Models received transcribed Japanese text. Time limits differed." if row["id"] == "japanese"
                  else "Same exam paper. Models received images. Time limits differed from the student exam.",
        "events": [{"date": "2026-06-30", "model": system, "score": fraction(points, row["maximum"]),
                    "ref": "LifePrompt · 2026-01-20 · Subject scores · " + row["label"], "url": LIFEPROMPT}
                   for system, points in row["points"].items()],
    }


def early_diamond():
    """One completion per question, with each prompting protocol identified."""
    paper = "https://arxiv.org/pdf/2311.12022v1#page=19"
    claude = "https://www-cdn.anthropic.com/de8ba9b01c9ab7cbabf5c33b80b7bbc618857627/ModelCardClaude3.pdf#page=35"
    sonnet = "https://www-cdn.anthropic.com/f2986af8d052f26236f6251da62d16172cfabd6e/claude-3-model-card.pdf#page=44"
    # Only the Diamond column of Table 6. Exclude retrieval, consensus
    # voting and the biased original validators.
    for model, scores in [("Llama-2-70B-chat", (26.5, 24, 31.1, 28.1)),
                          ("GPT-3.5-turbo-16k", (30.6, 26, 28.1, 29.6)),
                          ("GPT-4", (34.2, 39.3, 35.7, 38.8))]:
        for method, score in zip(("zero-shot", "few-shot", "zero-shot CoT", "few-shot CoT"), scores):
            yield dict(date="2023-11-20", model=f"{model} · {method}", score=fraction(score), n=198, url=paper,
                       ref="Rein et al. · v1 · Table 6 · Diamond · " + method)
    for model, zero, five in [("Opus", 50.4, 53.3), ("Sonnet", 40.4, 42.9), ("Haiku", 33.3, 36.4)]:
        for shots, score in [(0, zero), (5, five)]:
            yield dict(date="2024-03-04", model=f"Claude 3 {model} · {shots}-shot CoT", score=fraction(score), n=198,
                       url=claude, ref=f"Anthropic · Table 8 · Diamond · {shots}-shot CoT")
    yield dict(date="2024-06-20", model="Claude 3.5 Sonnet", score=.594, n=198,
               url=sonnet, ref="Anthropic · June 20 addendum · Table 1 · Diamond · 0-shot CoT")


def gpqa(row):
    # All reports concern Diamond. Do not use the full GPQA or its validators,
    # or substitute the much larger majority-vote budget for pass@1.
    require(row["id"] == "gpqa-diamond" and row["questions"] == 198
            and set(row["pass1"]) == {"GPT-4o", "o1-preview", "o1"}, "Wrong GPQA split or systems")
    url = "https://openai.com/index/learning-to-reason-with-llms/"
    return {
        "id": row["id"], "label": "GPQA Diamond", "group": "Subject knowledge",
        "human": {"mean": fraction(row["meanPct"])}, "humanUrl": url,
        "humanRef": "Learning to reason with LLMs · GPQA Diamond · PhD experts",
        "population": "PhD experts recruited by OpenAI",
        "detail": "The PhD reference published in September 2024 is applied retrospectively to earlier scores on the same 198 questions. Prompts and budgets vary.",
        "series": "benchmarks/gpqa_diamond",
        "events": list(early_diamond()) + [
            {"date": row["reported"], "model": system, "score": fraction(score),
             "ref": "OpenAI · Appendix A · GPQA Diamond · pass@1", "url": url, "n": row["questions"]}
            for system, score in row["pass1"].items()],
    }


def build():
    atlas = json.loads((ATLAS / "data/Human-AI-Baselines.json").read_bytes())
    cells = [common_test(r) for r in rows("common-test")]
    for name in STUDIES:
        cells.extend(study(name))
    cells.extend(bigbench(r) for r in rows("bigbench"))
    cells.extend(gpqa(r) for r in rows("gpqa"))
    cells.extend(original_cells(atlas))
    return {
        "id": "human", "name": "Human comparisons", "metric": "Original score",
        "defaultReference": "mean",
        "source": "https://github.com/rezics/isoline/blob/main/docs/human.md",
        "credit": "ISOLINE v3 · BIG-bench (Srivastava et al.) · OSWorld (Xie et al., CC BY 4.0) · "
                  "Agent S (Agashe et al.) · "
                  "GPQA Diamond (Rein et al., Anthropic, OpenAI, Epoch AI, CC BY 4.0 for Epoch data) · "
                  "BLINK (Fu et al.) · MANBench (Zhou et al.) · DNC Japan · 遠藤聡志, LifePrompt · "
                  "IMO · PHYBench · OpenAI GDPval. ISOLINE normalized scores and computed exam percentiles.",
        "about": "Each gap compares a model with that task’s participants. Groups and methods vary. "
                 "Many model results are historical. Dates mark source revisions or reports, using month end "
                 "when needed. Exam distributions support percentiles. GDPval shows preference in raw scores only.",
        "cells": cells,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        obj = build()
        blob = encode(obj)
        validate(blob)
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "human.json").write_bytes(blob)
        print(json.dumps({"ok": True, "cells": len(obj["cells"])}))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({"ok": False, "error": str(error)}))
        raise SystemExit(1)
