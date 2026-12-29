# AI vs humans

For each task, ISOLINE compares an AI score to the published performance of
people who attempted that task. Each cell has its own population and scoring
rule. A higher score on one task says nothing about a person's overall ability.
The samples differ in selection, expertise, language, access to tools and time
limits. There is no representative global human average here.

In the atlas, choose **AI vs humans** next to the frontier title. Use **Table**
to sort by gap, model score or participant score. Select a row for the
population, study limitations and both sources. **Filters** can restrict
the model. By default each task uses its own highest recorded AI score.
The time controls refer to the evidence available in this release. They
include historical models and studies with a single observation date.

## Reading the scores

The December 2026 map has 181 cells in 19 groups. The human adapter
provides 1,112 AI results. A reviewed join adds 362 dated GPQA Diamond
runs from the same release. See the [GPQA notes](#gpqa-diamond).
Each comparable task counts once in the legend. No estimates enter the map.

| View | Comparable cells | Calculation |
| --- | ---: | --- |
| Mean | 180 | AI score minus participant mean, in percentage points |
| Median or P90 | 17 each | AI score minus the corresponding score threshold, in percentage points |
| Ratio | 177 | AI score divided by the strictly positive mean |
| Original score | 181 | AI score on the source scale, expressed as a fraction of its maximum |

A missing reference leaves a gap blank. A measured zero is valid for
subtraction. Three zero means preclude a ratio. **GDPval Gold** reports
expert preferences with full credit for ties and has no participant mean.
The chart centers gaps at zero and ratios at one. Calculations use the
underlying values before rounding. The count of higher scores is a
description of this task selection. It is sensitive to the mix of studies
and the age of the models.

## Comparing the same tasks over time

**Progress** follows the AI record from each task’s first eligible batch.
At the end of this release 150 tasks have results on at least two dates.
Of these, 85 set a higher record and 65 kept their first record. Each
group uses the same tasks on both sides and gives them equal weight.
The inspector also shows lower results in later reports. Select a report
date to see the whole map as of that day. The report plot uses dots for
batch leaders and a step line for the running record. The main timeline
skips dates with no change to the displayed scores or coverage.

Clear **Include BIG-bench archive revisions** in Progress to set aside the
125 tasks with multiple archive dates. Of the 25 remaining tasks with
multiple reports, 15 set a new record and 10 kept their first record.
This filter affects the panel only. Report dates can still differ from
evaluation dates. See [the archive dates](#big-bench) below.

For example, the ten desktop applications went from 20.15% to 28.20%
in mean per-application records. Their mean student reference was 70.72%.
This statistic weights applications equally. Overall OSWorld accuracy
weights individual tasks and reports a particular agent’s performance.
The two measures answer different questions.

## Evidence by study

The [adapter](../scripts/human.py) reads [reviewed aggregate facts](../data/human)
and the [frozen Atlas](../research/atlas-2026-12-29/data/Human-AI-Baselines.json).
The input files contain numeric results and identifiers. The original exam
papers, prompts, illustrations and individual responses remain with their
sources. Study-specific terms apply to the original material.

### Japan Common Test 2026

The [National Center for University Entrance Examinations](https://www.dnc.ac.jp/kyotsu/hyouka/r8_hyouka/r8_data.html)
published per-score frequencies in CSV 02. Each record in
`common-test.jsonl` locates the subject row in the CP932 file. Participants
range from 18,486 to 455,114 per subject. One person can take several subjects.
The adapter checks the frequency totals against the subject headcount and
the weighted mean against the published two-decimal mean. For each percentile
it takes the smallest score whose cumulative count reaches the requested
fraction of participants. All scores use the same subject maximum of 50,
100 or 200. See the [DNC site terms](https://www.dnc.ac.jp/about_site.html).

[遠藤聡志, LifePrompt, 20 January 2026](https://note.com/lifeprompt/n/nb87edfb2e7ca)
reports scores for GPT-5.2 Thinking, Gemini 3.0 Pro and Claude Opus 4.5.
We paired 15 subjects by paper and maximum. The model protocol used images
and a transcription for Japanese, with different time limits. English
listening was omitted because the model input used a transcript.
The paired scores enter on [30 June 2026](https://www.dnc.ac.jp/news/nid00000544.html),
when the distribution was published. For geography, 143,237 examinees
averaged 61.87 out of 100 and the P90 threshold was 81. A model score of
91 is 29.13 percentage points above that mean and 10 points above P90.

CSV 02 SHA-256 `9a1f8a6613eb4f81ab08a68fcf87b5a9a8caae5475118a82add7fe514b478127`.

### Desktop work, vision and multimodal reasoning

These three extracts give category scores in percent. The adapter divides
both columns by 100. The event field `n` counts tasks or questions.
`humanN` counts distinct people only where the study identifies them for
that category. We preserve the source's model configurations and report dates.

| Study | Included results | Human reference |
| --- | --- | --- |
| [Xie et al., OSWorld v2](https://arxiv.org/html/2404.07972v2#A3.T14), 30 May 2024, Tables 10 and 14 | 10 application groups across 369 Ubuntu tasks. The 26 agent configurations keep accessibility trees, screenshots, combined inputs and Set-of-Mark separate. | Computer science students' task success rate by application. |
| [Fu et al., BLINK v4](https://arxiv.org/html/2404.12390v4#S4.T1), 3 July 2024, Table 1 and Appendix A.4 | 13 perception tasks across 1,756 test questions. The IQ subset used a different human protocol and is excluded. | Mean accuracy of two coauthors per task. This small group limits generalization. |
| [Zhou et al., MANBench](https://aclanthology.org/2025.findings-acl.178.pdf#page=13), July 2025, Table 5 | Nine categories on the Chinese test, 1,314 questions. Month precision is retained with a month-end display date. | Human average. The study divided questions among 575 participants and allowed skips. The total participant count does not apply to every cell. |

We verified the earlier tables against the later revisions by task,
configuration, metric, question count and participant score. An unchanged
result appears once, on its earliest reviewed date.

- [OSWorld v1](https://arxiv.org/html/2404.07972v1#A3.T14) reported 16 configurations on
  11 April 2024. The second version added ten. [Agashe et al., Agent S,
  Table 8](https://arxiv.org/html/2410.08164v1#A2.T8) supplied another ten
  application scores on 10 October 2024. We matched the GPT-4o agent’s
  screenshot and accessibility-tree results to the same 369-task Ubuntu
  suite. We excluded the repeated baseline, the 65-task ablation and the
  Windows suite. The task counts come from OSWorld Table 10. Model inputs
  and tools vary. The Agent S paper specifies CC BY 4.0.
- [BLINK v1](https://arxiv.org/html/2404.12390v1#S4.T1) reported 17 systems
  on 18 April 2024. Version 4 added GPT-4 Turbo and GPT-4o. We matched the
  13 test columns individually, ignoring the early aggregate split totals,
  the validation leaderboard and IQ. All 13 denominators, human values and
  earlier system scores match.

The OSWorld paper uses [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The BLINK paper and the MANBench dataset specify
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The extracts record reported numerical outcomes with original links.

### BIG-bench

The [reviewed Google archive](https://github.com/google/BIG-bench/tree/092b196c1f8f14a54bbc62f24759d43bde46dd3b/bigbench/benchmark_tasks)
provides 129 tasks across 11 editorial groups. Its 19 January 2024 snapshot
pins the content. For dates we checked the Git blob IDs of all 372 included
score files and the human file against three earlier revisions.

- [6 June 2022](https://github.com/google/BIG-bench/commit/74b8876d5a95a29524592f94084694bbc6ad8a5c) has the final rater file, 129 BIG-G scores and 116 GPT-3 scores.
- [8 June](https://github.com/google/BIG-bench/commit/a74a59595c8fe9409b510378c0d4bda2ca035b84) adds GPT-3 scores for `emoji_movie` and `strategyqa`.
- [15 June](https://github.com/google/BIG-bench/commit/0ba0b5087c69982a9ef17cecf92f7f114ee2f83f) includes the 125 PaLM scores.

These are UTC archive dates. They cannot establish when a model ran, or
how much its capabilities changed in those nine days. The source labels
are BIG-G 128B at temperature zero, GPT-3 200B and PaLM 535B.
The [study by Srivastava et al.](https://arxiv.org/abs/2206.04615)
describes expert raters who could search the web and answered samples.
Repeated attempts were averaged within a rater. Task formatting and content
could change during the study. Per-task rater headcounts are unavailable.

- Read the `average` entry of `task_human_eval.pkl` by task ID and raw
  metric. Inspect literals with `pickletools` without executing serialized
  code. The human values are percentages. Exclude best-rater and normalized
  scores.
- In each task's `results/scores_<system>.json`, match the top-level task
  ID in `subtask_description` and the same `preferred_score`. Require
  `number_of_shots` equal to zero. Retain the model fraction in `score_dict`
  without further scaling. There are 107 multiple-choice grades and 22
  exact-match rates. The inspector links the exact source files.

Human file SHA-256 `0ba23bd7c82bc1057e8a1bc7be452e1ec8d3aa1d99033ab7e27c0b0cea36426c`.
See the [repository license](https://github.com/google/BIG-bench/blob/092b196c1f8f14a54bbc62f24759d43bde46dd3b/LICENSE).

### GPQA Diamond

[OpenAI, 12 September 2024](https://openai.com/index/learning-to-reason-with-llms/)
reports performance on the Diamond subset of [GPQA](https://arxiv.org/abs/2311.12022).
We pair the separately recruited PhD experts’ 69.7% with the three pass@1
values from Appendix A. We omit consensus voting. The 198 questions are
the size of the test. The number of experts is unavailable. The
[Epoch AI benchmark review](https://epoch.ai/benchmarks/gpqa-diamond/review)
explains why the original question validators would be a biased reference.

The professional and human maps both apply that PhD reference retrospectively
to earlier results on the same 198 questions. These dates reflect the model
reports. Readers at the time could not yet have made the comparison.

- [Rein et al., 20 November 2023, Table 6](https://arxiv.org/pdf/2311.12022v1#page=19)
  provide four prompting configurations each for three models. We use the
  Diamond column and exclude the separate search condition.
- [Anthropic, 4 March 2024, Table 8](https://www-cdn.anthropic.com/de8ba9b01c9ab7cbabf5c33b80b7bbc618857627/ModelCardClaude3.pdf#page=35)
  report zero-shot and five-shot reasoning for Claude 3 Opus, Sonnet and
  Haiku. The [20 June addendum, Table 1](https://www-cdn.anthropic.com/f2986af8d052f26236f6251da62d16172cfabd6e/claude-3-model-card.pdf#page=44)
  adds Claude 3.5 Sonnet. We exclude majority votes and repeated citations
  of earlier systems. Some scores average several runs of the test.

The field `series` selects [Epoch AI’s GPQA Diamond runs](https://epoch.ai/benchmarks/gpqa-diamond)
from the pinned release by run ID and UTC start date. The join keeps each
report’s source. It leaves the original Epoch series unchanged. The data
are credited to Epoch AI under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
One undated GPQA run remains outside the timeline. OpenAI’s report and
Epoch AI’s evaluations have different prompting and inference budgets.
The pooled maximum describes the best recorded result on this test.
The adaptation uses aggregate facts and omits the questions and answers.

### Earlier comparisons

The two IMO contestant cohorts, PHYBench students and GDPval Gold retain
their original source records, dates and scoring rules. See the
[measurement guide](methodology.md#human-comparisons). Existing releases
retain their original default view. New comparison links pin the selected
reference explicitly.

## Reproduction

The CLI defaults to original scores. Specify the reference to reproduce
the expanded map. The adapter rebuilds offline even during an online refresh.
Review source versions and terms before changing the extracts. Follow the
[review workflow](refresh.md) for any candidate.

```sh
./isoline maps update --source human
./isoline coverage human --reference mean
./isoline explain human/dnc-2026-geography --reference p90
./isoline explain human/manbench-spatial --reference mean
./isoline history human/osworld-vscode --reference mean
./isoline history human/gpqa-diamond --reference mean
```
