"""Occupational comparisons v1. Offline adapter for dated, paired tasks."""
import argparse
import csv
import json
from pathlib import Path

from check import ATLAS
from epoch import ROOT, encode
from human import gpqa, rows, month_end
from maps import require, validate

INPUT = ROOT / "data/professions"
GDP = "https://cdn.openai.com/pdf/d5eb7428-c4e9-4a33-bd86-86dd4bcf12ce/GDPval.pdf"
GPT52 = "https://openai.com/index/introducing-gpt-5-2/"
MODELS = ("GPT-4o", "Gemini 2.5 Pro", "Grok 4", "o4-mini (high)", "o3 (high)",
          "GPT-5 (high)", "Claude Opus 4.1")
MIT = "https://epoch.ai/gradient-updates/is-ai-already-superhuman-on-frontiermath"
TEAMS = "https://docs.google.com/spreadsheets/d/11vysJj6_Gv8XE9U9qb2bq9PLqwW0Cj1HwFAA7lnl-LA/edit?usp=sharing"
AG = "https://deepmind.google/blog/alphageometry-an-olympiad-level-ai-system-for-geometry/"
AG2 = "https://arxiv.org/html/2502.03544v1"
IMO = "https://deepmind.google/blog/advanced-version-of-gemini-with-deep-think-officially-achieves-gold-medal-standard-at-the-international-mathematical-olympiad/"
GO = "https://deepmind.google/research/alphago/"
CHESS = "https://www.ibm.com/history/deep-blue"
DRONE = "https://www.nature.com/articles/s41586-023-06419-4"
NDA = "https://images.law.com/contrib/content/uploads/documents/397/5408/lawgeex.pdf#page=15"
DIAG = "https://hai.stanford.edu/news/can-ai-improve-medical-diagnostic-accuracy"


def event(day, model, score, url, ref, n=None, **extra):
    if len(day) == 7:
        day = month_end(day)
        extra["precision"] = "month"
    return dict(date=day, model=model, score=score, ref=ref, url=url,
                **({"n": n} if n is not None else {}), **extra)


def paired(key, label, group, kind, population, value, url, locator, note, events, *,
           best=None, unit=None, participants=None, **extra):
    # A match uses a parity line. No participant mean is implied by a 50% line.
    reference = {"kind": kind, "value": value}
    if best is not None:
        reference["best"] = best
    return dict(id=key, label=label, group=group, opponent=reference, population=population,
                humanUrl=url, humanRef=locator, detail=note, events=events,
                **({"unitMax": unit} if unit else {}),
                **({"humanN": participants} if participants else {}), **extra)


def preferences():
    # The expert-judged chart and the model-judged workmap have different
    # requests and judges. Only the frozen job names and SOC codes are shared.
    jobs = json.loads((ATLAS / "derived/layouts.json").read_bytes())["gdpval"]["cells"]
    data = [json.loads(line) for line in (INPUT / "preferences.jsonl").read_text().splitlines()]
    by_code = {row["soc"]: row["px"] for row in data}
    require(len(data) == len(by_code) == 44 and by_code.keys() == {j["id"] for j in jobs},
            "Unmatched GDPval occupation")
    for job in jobs:
        code, name = job["id"], job["label"]
        heights = by_code[code]
        require(len(heights) == len(MODELS), "Missing GDPval system")
        events = []
        for model, (wins, nonloss) in zip(MODELS, heights):
            require(type(wins) is type(nonloss) is int and 0 <= wins <= nonloss <= 655,
                    "Invalid preference bar")
            # Each panel has a 655px axis. Two stacked segments are wins
            # and ties. Round only the derived preference share to whole %.
            share = round((wins + nonloss) * 50 / 655)
            events.append(event("2025-09-25", model, share / 100, GDP + "#page=13",
                                f"GDPval Gold · Fig. 11 · {name} · {model} · {wins}/{nonloss} px", 5,
                                estimated=True, win=round(wins / 655, 2),
                                tie=round((nonloss - wins) / 655, 2)))
        yield paired("job-" + code, name, job["group"], "pro",
                     "Industry professionals, judged blind by other professionals", .5,
                     GDP + "#page=13", "Patwardhan et al. · GDPval Gold · Fig. 11 · " + code,
                     "Five requests per occupation. Expert preference read from chart bars, rounded to whole percent. Ties count half. The comparison line is 50%. Small margins are uncertain.",
                     events)

    # GPT-5 was already reported in September. Use the published bar from
    # the original report. The later release gives exact win and non-loss
    # shares for the newer systems. Never apply those pooled scores to jobs.
    yield paired("gdpval", "Knowledge work across 44 occupations", "Professional work",
                 "pro", "Industry professionals, judged blind by other professionals", .5,
                 "https://openai.com/index/gdpval/", "GDPval Gold · Fig. 5 and GPT-5.2 Appendix",
                 "Pooled expert preferences. Ties count half. A score above 50% means more wins than losses. The pooled result does not identify individual occupations.",
                 [event(day, model, round((win + total) / 200, 6), GPT52,
                        "GPT-5.2 · GDPval · clear wins and wins or ties · " + model,
                        win=win / 100, tie=round((total - win) / 100, 5))
                  for day, model, win, total in [
                      ("2025-09-25", "GPT-5", 35.5, 38.8),
                      ("2025-12-11", "GPT-5.2 Thinking", 49.8, 70.9),
                      ("2025-12-11", "GPT-5.2 Pro", 60, 74.1)]])


def mit():
    with (INPUT / "mit.csv").open() as f:
        problems = list(csv.DictReader(f))
    require(len({p["paper"] for p in problems}) == len(problems) == 23, "Wrong MIT subset")
    for p in problems:
        mask = p["solved_ai_then_teams"]
        require(len(mask) == 9 and set(mask) <= set("01") and p["tier"] in "123", "Bad MIT row")
    for level, size in enumerate([23, 4, 3, 16]):
        subset = [p for p in problems if not level or int(p["tier"]) == level]
        require(len(subset) == size, "Wrong MIT tier")
        counts = [sum(map(int, col)) for col in zip(*(p["solved_ai_then_teams"] for p in subset))]
        ai, teams = counts[0], counts[1:]
        if not level:
            require(counts == [5, 3, 6, 4, 5, 4, 3, 6, 3], "MIT totals differ from sheet")
        label = f"FrontierMath · Tier {level}" if level else "FrontierMath · MIT"
        # No per-discipline mapping was published for the anonymized papers.
        events = [event("2025-05-23", "o4-mini-medium", ai / size, MIT, f"Ho · Fig. 1 · {label}", size)]
        if not level:
            events.append(event("2025-05-23", "Gemini 2.5 Pro", ai / size, MIT,
                                "Ho · Note 2 · preliminary", size))
        yield paired("mit" + (f"-{level}" if level else ""), label, "Mathematics teams", "team",
                     "Eight teams of mathematics students and subject specialists at MIT",
                     sum(teams) / (8 * size), TEAMS, "MIT · rows 2–24 · C:L · " + label,
                     "Average problems solved per team in 4.5 hours. The best is one team on this subset. The tiers also appear in the overall result. Unattempted problems count as unsolved.",
                     events, participants=8, best=max(teams) / size, unit=size,
                     teamScores=teams)


def competitions():
    label = "Olympiad geometry"
    note = "Comparison with the average gold medalist on the same geometry set. Models use formalized problems and different compute budgets."
    yield paired("geometry-30", "Geometry proofs · 30 problems", label, "contest",
                 "IMO gold medalists", 25.9 / 30, AG, "IMO-AG-30 · gold medalist", note,
                 [event(day, model, solved / 30, url, "IMO-AG-30 · " + model, 30) for day, model, solved, url in [
                     ("2024-01-17", "AlphaGeometry", 25, AG),
                     ("2024-04-09", "Wu + AlphaGeometry", 27, "https://arxiv.org/abs/2404.06405v1"),
                     ("2024-12-14", "TongGeometry", 30, "https://arxiv.org/abs/2412.10673v1"),
                     ("2025-02-05", "AlphaGeometry2", 30, AG2)]], unit=30)
    yield paired("geometry-50", "Geometry proofs · 50 problems", label, "contest",
                 "IMO gold medalists", 40.9 / 50, AG2, "Table 4 · IMO-AG-50", note,
                 [event("2025-02-05", model, solved / 50, AG2, "Table 4 · IMO-AG-50", 50)
                  for model, solved in [("AlphaGeometry", 27), ("AlphaGeometry2", 42),
                                        ("AlphaGeometry2 (single tree)", 38)]], unit=50)
    source = json.loads((ATLAS / "data/Human-AI-Baselines.json").read_bytes())
    exam = next(h for h in source["imo"]["human"] if h["edition"] == 2025)
    labels = ["Covering points with lines", "Circle geometry", "Integer functions",
              "Divisor sequences", "Inequality game", "Grid tiling"]
    # The five published solutions each earned full marks. Together they
    # exhaust the reported 35 points. Recompute means from integer counts.
    for i, topic in enumerate(labels, 1):
        stats = next(s for s in exam["distributions"] if s["item"] == f"P{i}")
        freq = stats["frequency_by_score"]
        require(sum(freq) == stats["n"] == 630 and len(freq) == 8 and freq[-1], "Wrong IMO item")
        total = sum(k * n for k, n in enumerate(freq))
        yield paired(f"imo-2025-p{i}", f"P{i} · {topic}", "IMO 2025", "contest",
                     "IMO contestants", total / (630 * 7), exam["source"], f"IMO 2025 · P{i}",
                     "One proof, scored out of 7. The reference is the contestant mean on this problem. Contestants are students.",
                     [event("2025-07-21", "Gemini Deep Think (advanced IMO system)",
                            int(i <= 5), IMO, f"IMO 2025 · 35/42 · P{i}", 1)],
                     best=1, participants=630, unit=7)


def champions():
    note = "Match points as a share of available points. The comparison line is 50%. A match result applies only to this opponent and format."
    yield paired("chess", "Chess · Kasparov", "Professional chess", "elite",
                 "Garry Kasparov, reigning world chess champion", .5, CHESS,
                 "IBM · Deep Blue · the two six-game matches", note,
                 [event("1996-02-17", "IBM Deep Blue (1996)", 2 / 6, CHESS, "Philadelphia · 2–4", 6),
                  event("1997-05-11", "IBM Deep Blue (1997)", 3.5 / 6, CHESS, "New York · 3.5–2.5", 6)],
                 unit=6, participants=1)
    for key, name, level, day, result, model, url, n in [
        ("fan", "Go · Fan Hui", "European Go champion Fan Hui", "2015-10", 5, "AlphaGo Fan", GO, 5),
        ("lee", "Go · Lee Sedol", "World Go champion Lee Sedol", "2016-03", 4, "AlphaGo Lee", GO, 5),
        ("dota", "Dota 2 · OG", "World champion team OG", "2019-04-15", 2, "OpenAI Five",
         "https://openai.com/index/openai-five-defeats-dota-2-world-champions/", 2),
        ("vanover", "Drone racing · Vanover", "DRL world champion Alex Vanover", "2023-08", 5, "Swift", DRONE, 9),
        ("bitmatta", "Drone racing · Bitmatta", "MultiGP World Cup champion Thomas Bitmatta", "2023-08", 4, "Swift", DRONE, 7),
        ("schaepper", "Drone racing · Schaepper", "Swiss national champion Marvin Schaepper", "2023-08", 6, "Swift", DRONE, 9),
    ]:
        group = "Drone pilots" if url == DRONE else ("Professional Go" if url == GO else "Esports")
        ref = ("Kaufmann et al. · Fig. 3b · " if url == DRONE else "") + name + f" · {result}/{n}"
        yield paired(key, name, group, "elite", level, .5, url, ref, note,
                     [event(day, model, result / n, url, ref, n)], unit=n)


def professional_tasks():
    review = "https://arxiv.org/html/2401.16212v1"
    # Columns preserve the same six systems across distinct outcomes.
    models = ("GPT-4-1106", "GPT-4-32k", "Claude 2.0", "Claude 2.1", "PaLM 2 text-bison", "GPT-3.5")
    for key, label, table, junior, vendor, scores in [
        ("identify", "Identifying contract issues", 2, .860, .874, [.871, .820, .817, .809, .708, .657]),
        ("locate", "Locating contract issues", 3, .667, .770, [.686, .740, .631, .701, .452, .620])
    ]:
        for code, group, score in [("junior", "Junior lawyers", junior),
                                   ("lpo", "Legal outsourcing professionals", vendor)]:
            ref = f"Better Call GPT · Table {table} · F-score"
            yield paired(f"{code}-{key}", label, group, "pro", group, score, review, ref,
                         "F-score on ten procurement contracts. Senior lawyers supplied the answer key. The same contracts are compared with two different professional groups.",
                         [event("2024-01-24", model, value, review, ref, 10)
                          for model, value in zip(models, scores)])
    forecast = "https://forecastingresearch.substack.com/p/ai-llm-forecasting-model-forecastbench-benchmark"
    yield paired("forecast", "Predicting future events", "Forecasters", "elite", "Superforecasters",
                 1 - .081, forecast, "ForecastBench Tournament · 2025-10-08",
                 "One minus the difficulty-adjusted Brier score. Higher is better. This is a leaderboard comparison across question sets.",
                 [event("2025-10-08", name, 1 - loss, forecast, f"ForecastBench · Brier {loss}")
                  for name, loss in [("GPT-4", .131), ("GPT-4.5", .101)]])
    mammo = "https://pubmed.ncbi.nlm.nih.gov/30834436/"
    yield paired("mammography", "Mammogram interpretation", "Radiologists", "pro",
                 "Radiologists in nine reader studies", .814, mammo, "Rodríguez-Ruiz et al. · primary endpoint",
                 "Area under the ROC curve across retrospective studies. The confidence interval for the difference includes zero. A higher point estimate alone cannot establish superiority.",
                 [event("2019-09-01", "Stand-alone mammography AI", .840, mammo,
                        "JNCI · 2019 issue · AUC · difference CI −0.003 to 0.055", 2652)], participants=101)
    skin = "https://pubmed.ncbi.nlm.nih.gov/29846502/"
    yield paired("dermoscopy", "Lesion classification", "Dermatologists", "pro",
                 "Dermatologists interpreting images alone", .713, skin, "Haenssle et al. · Level I",
                 "Specificity on a test set of 100 images at a matched sensitivity of 86.6%.",
                 [event("2018-08-01", "Haenssle et al. CNN", .825, skin,
                        "Annals of Oncology · 2018 issue · Level I · specificity", 100)], participants=58)


    brinker = "https://pubmed.ncbi.nlm.nih.gov/30981091/"
    blf = "https://www.nature.com/articles/s41598-021-96707-8"
    for key, label, kind, people, ref, spec, old, updated in [
        ("mclass", "Image reading · all physicians", "pro", "Dermatologists at German university hospitals",
         .741, "60%", .875, [.95, .95, 1]),
        ("chief", "Image reading · department heads", "elite", "Chief physicians in dermatology",
         .733, "69.2%", .845, [.95, .95, .9])
    ]:
        locator = "MClass-D · sensitivity at specificity " + spec
        note = ("Sensitivity on the same 100 images at a specificity of " + spec
                + ". This threshold is specific to the comparison group. Results do not measure clinical practice.")
        yield paired(key, label, "Dermatologists", kind, people, ref, brinker, locator, note,
                     [event("2019-05", "Brinker et al. CNN", old, brinker, locator, 100)]
                     + [event("2021-09-01", model, value, blf, "Table 6 · " + locator, 100)
                        for model, value in zip(["ORI", "BON", "BLF"], updated)],
                     participants=157 if kind == "pro" else None)
    yield paired("mclass-panel", "Image reading · head to head", "Dermatologists", "pro",
                 "Dermatologists at German university hospitals", .5, brinker, "MClass-D · reader comparison",
                 "Share of 157 readers outperformed on the same images. The line marks a majority. The later paper compares ROC curves with individual reader results.",
                 [event("2019-05", "Brinker et al. CNN", 136 / 157, brinker, "Abstract · 136/157", 100)]
                 + [event("2021-09-01", model, count / 157, blf,
                          f"MClass-D · Figs. 7–9 · {count}/157", 100)
                    for model, count in [("ORI", 155), ("BON", 155), ("BLF", 157)]],
                 unit=157, participants=157)


def build():
    science = gpqa(next(iter(rows("gpqa"))))
    science["opponent"] = {"kind": "pro", "value": science.pop("human")["mean"]}
    cells = [
        *mit(), *competitions(), science,
        paired("nda", "Reviewing confidentiality agreements", "Lawyers", "pro",
               "US-trained contract lawyers", .85, NDA, "LawGeex · p. 15 · AVG",
               "Issue identification on five contracts. The human comparison uses the published average. The best lawyer averaged 95%. Vendor study.",
               [event("2018-02-26", "LawGeex", .94, NDA, "LawGeex · p. 15 · AVG", 5)],
               participants=20, best=.95),
        paired("diagnosis", "Diagnostic reasoning", "Physicians", "pro",
               "Physicians using conventional resources", .74,
               "https://pubmed.ncbi.nlm.nih.gov/39466245/", "Goh et al. · trial · median per case",
               "Median rubric score on simulated cases. The trial included 50 physicians across two arms. This comparison uses the arm without AI.",
               [event("2024-10-28", "GPT-4", .92, DIAG, "Stanford HAI · median diagnostic reasoning score", 6)], participants=25),
        paired("paperbench", "Replicating ML research", "Machine learning researchers", "assisted",
               "ML doctoral researchers with access to AI tools", .414,
               "https://arxiv.org/html/2504.01848v1", "PaperBench · introduction and section 5",
               "Three papers. The human reference takes the strongest of three attempts per paper at 48 hours. The agent ran for 36 hours.",
               [event("2025-04-02", "o1 · IterativeAgent", .266, "https://openai.com/index/paperbench/",
                      "PaperBench · three-paper subset", 3)]),
        *professional_tasks(), *champions(), *preferences()
    ]
    # A fixed grid keeps singleton groups, such as chess, legible at full extent.
    # Give the two summaries an extra slot, without changing any score weights.
    slots = 0
    for cell in cells:
        width = 2 if cell["id"] in {"mit", "gdpval"} else 1
        row, col = divmod(slots, 10)
        cell.update(x=col / 10, y=row / 8, w=width / 10, h=1 / 8)
        slots += width
    return {
        "id": "professions", "name": "AI vs professionals", "metric": "Original score",
        "defaultReference": "work",
        "credit": "ISOLINE v1 · Patwardhan et al. (OpenAI GDPval, figure estimates) · OpenAI · "
                  "Anson Ho, Epoch AI (CC BY 4.0, MIT scores regrouped) · GPQA (Rein et al., Anthropic, OpenAI), Epoch AI (CC BY 4.0) · "
                  "Google DeepMind · Sinha et al. · TongGeometry · IMO · LawGeex · Goh et al. · "
                  "IBM · Kaufmann et al. · PaperBench · Better Call GPT · ForecastBench · Rodríguez-Ruiz et al. · Haenssle et al. · Brinker et al. · MClass-D.",
        "source": "https://github.com/rezics/isoline/blob/main/docs/professions.md",
        "about": "Compare each task with its own named people or match threshold. Dates mark reports, matches or run starts. Professional work estimates use expert votes with half credit for ties. Different models can lead on different tasks.",
        "cells": cells
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        content = encode(build())
        result = validate(content)
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "professions.json").write_bytes(content)
        print(json.dumps({"ok": True, "cells": len(result["cells"])}))
    except (OSError, ValueError, KeyError, TypeError) as err:
        print(json.dumps({"ok": False, "error": str(err)}))
        raise SystemExit(1)
