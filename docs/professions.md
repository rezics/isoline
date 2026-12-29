# AI vs professionals

Choose **First leads** on the professional map. Search for a task, occupation
or model, then select a row. Click either report date to return to that day's
map. The adjacent link opens the evidence. The top of each tile shows the
gap between the best eligible AI score and the task's reference in percentage
points. The inspector also gives the original units where available.

## What the dates establish

Each task has a fixed comparison rule. Dates come from a match, publication
or benchmark run. The timeline uses the last day of a month if that is the
finest known precision. The comparison list displays only the reported month.
A model filter applies before grouping results by day. The highest eligible
measured score on a day represents that day. Ties do not establish a lead.

| State | Evidence in the selected period |
| --- | --- |
| First observed lead | The first higher score follows a report on an earlier day at or below the reference. The two dates bound the observed change. |
| Already ahead at first report | The earliest measured result already exceeds the reference. The actual crossing may have happened earlier. |
| No lead yet | The best recorded score is lower or tied. This includes a perfect tie at the maximum. |
| Chart estimate | Expert preferences are available only as plotted bars. These estimates cannot establish a dated lead. |

A blank tile has no eligible comparison. Model generations can differ
across dates, and the team that publishes a result may have run it earlier.
A lead denotes a numerical difference. Uncertainty, selection of participants,
changes in tools, small samples and access to the test all matter. A single
task cannot establish general professional superiority or job displacement.

The December 2026 offline release has 78 cells and 402 adapter records.
362 additional dated GPQA runs come from the shared Epoch AI series.
The 34 measured cells include four observed changes of leader, 24 higher
first reports and six without a higher result. The other 44 are chart
estimates. Some cells cover overlapping questions, teams or occupations.
Counting them as independent samples would overstate the evidence.

## Who is the comparison group?

- **Professionals** uses the published statistic for the named group or
  a parity threshold for direct comparisons. It includes different statistics
  such as mean, median, expert votes and matched operating points.
- **Leading experts and champions** covers identified title holders, chief
  physicians and superforecasters. A title describes a particular specialty
  or event. It conveys no universal ranking.
- **Sample best** uses a documented single best person or team within
  the study. Choosing this reference leaves cells without a valid maximum
  blank. The other levels keep mixed teams, competition students and people
  using AI assistance separate.

## Mathematics and science

[Epoch AI's MIT experiment](https://epoch.ai/gradient-updates/is-ai-already-superhuman-on-frontiermath)
compares eight mixed teams with models on 23 FrontierMath problems.
The [team results](https://docs.google.com/spreadsheets/d/11vysJj6_Gv8XE9U9qb2bq9PLqwW0Cj1HwFAA7lnl-LA/edit?usp=sharing)
give a binary solve mask for each paper. The local extract omits questions
and names. Unattempted problems count as unsolved for this timed event.
The scores were 3, 6, 4, 5, 4, 3, 6 and 3. The mean was 4.25 and the best
team solved six. The models solved five. Each difficulty tier uses its own
subset and team totals. Combining the strongest team from each tier would
create a fictitious overall team. The paper IDs do not establish a subject
breakdown. Attribution goes to Anson Ho and Epoch AI, with scores regrouped
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

On the same 30 Olympiad geometry problems the gold medalist reference is
25.9. [AlphaGeometry](https://deepmind.google/blog/alphageometry-an-olympiad-level-ai-system-for-geometry/)
solved 25, [Wu plus AlphaGeometry](https://arxiv.org/abs/2404.06405v1) solved
27, and [TongGeometry](https://arxiv.org/abs/2412.10673v1) and
[AlphaGeometry2](https://arxiv.org/html/2502.03544v1) solved 30.
The separate 50-problem set has its own 40.9 reference. Formalization and
compute differ. The six [2025 IMO problems](https://www.imo-official.org/results/individual/year/2025/)
use the contestant distribution on each item and
[DeepMind's solutions](https://deepmind.google/blog/advanced-version-of-gemini-with-deep-think-officially-achieves-gold-medal-standard-at-the-international-mathematical-olympiad/).
These are student contests. The map cannot date a general lead over research
mathematicians.

[GPQA Diamond](human.md#gpqa-diamond) uses the same reviewed reports and
Epoch AI runs as the human map. The 69.7% PhD comparison was published
in September 2024 and applied retrospectively. [PaperBench](https://arxiv.org/html/2504.01848v1)
uses three papers and AI-assisted doctoral researchers. The comparison
keeps their stronger best-of-three, 48-hour protocol visible alongside a
[36-hour agent run](https://openai.com/index/paperbench/).

## Work products and other specialties

The [GDPval paper](https://cdn.openai.com/pdf/d5eb7428-c4e9-4a33-bd86-86dd4bcf12ce/GDPval.pdf#page=13)
shows seven models on five requests per occupation in Figure 11. The
colored segment records wins. Adding the lighter segment gives wins plus
ties. Their midpoint gives wins plus half the ties. The chart readings use
a 655-pixel axis and round the final score to a whole percentage point.
Separately rounded segments can differ slightly from the combined score.
Small differences are uncertain. The other [work map](workmaps.md) uses
model judges and a different task selection.

The pooled [GDPval study](https://openai.com/index/gdpval/) and
[GPT-5.2 appendix](https://openai.com/index/introducing-gpt-5-2/) provide
numerical preference shares. The September GPT-5 result uses the original
report date with the breakdown confirmed in the later appendix. Half credit
for ties yields 37.15% for GPT-5 and 67.05% for GPT-5.2 Pro. The latter
received 60% outright wins. A pooled score above 50% means wins outnumbered
losses. Individual occupations receive no pooled score.

| Task | Reference and limitations |
| --- | --- |
| Contract review | [LawGeex, p. 15](https://images.law.com/contrib/content/uploads/documents/397/5408/lawgeex.pdf#page=15) reports a vendor study of 20 lawyers. [Better Call GPT, Tables 2 and 3](https://arxiv.org/html/2401.16212v1) reports two groups and two F-scores on procurement contracts. |
| Diagnostic reasoning | [Goh et al.](https://pubmed.ncbi.nlm.nih.gov/39466245/) and the [Stanford report](https://hai.stanford.edu/news/can-ai-improve-medical-diagnostic-accuracy) compare simulated cases with the conventional-resources arm. |
| Image interpretation | [Rodríguez-Ruiz et al.](https://pubmed.ncbi.nlm.nih.gov/30834436/) report an AUC difference whose confidence interval includes zero. [Haenssle et al.](https://pubmed.ncbi.nlm.nih.gov/29846502/) compare specificity at fixed sensitivity. |
| MClass-D | [Brinker et al.](https://pubmed.ncbi.nlm.nih.gov/30981091/) and the [follow-up study](https://www.nature.com/articles/s41598-021-96707-8) use 100 images. Chief physicians and all readers have different specificity thresholds. A third cell records the share of 157 readers outperformed under the studies' ROC comparisons. Clinical outcomes were outside the test. |
| Forecasts | [ForecastBench](https://forecastingresearch.substack.com/p/ai-llm-forecasting-model-forecastbench-benchmark) reports difficulty-adjusted Brier scores across question sets. The display subtracts loss from one. |
| Matches | [Chess](https://www.ibm.com/history/deep-blue), [Go](https://deepmind.google/research/alphago/), [esports](https://openai.com/index/openai-five-defeats-dota-2-world-champions/) and [physical drone racing](https://www.nature.com/articles/s41586-023-06419-4) use match points divided by possible points. The parity threshold is 50%. |

## Reproduction

Run from the project root. Review the staged preview before accepting
changed inputs. The optional chart check needs Poppler, Pillow and the
reviewed PDF in the scratch directory. Its SHA-256 and panel order are
pinned in the extraction script.

```sh
./isoline maps update --source professions
./isoline coverage professions
./isoline explain professions/geometry-30 --at 2024-04-09
./isoline explain professions/mit --reference sample
./isoline history professions/gpqa-diamond
python3 scripts/read_preferences.py .temp/GDPval.pdf > .temp/figure11.jsonl
cmp .temp/figure11.jsonl data/professions/preferences.jsonl
```
