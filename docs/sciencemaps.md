# Science and evaluation maps

The [science adapter](../scripts/sciencemaps.py) builds six maps using just
Python's standard library. Two describe categories. Four display published
scores. A row represents one model or configured agent on one subject,
complexity split, or dated test suite. Events keep their original score scale
as a fraction. A high value on one map need not have the same meaning on
another.

| ID | Scope of the initial import | Cells | Score events |
| --- | --- | ---: | ---: |
| `research` | arXiv categories | 149 | 0 |
| `academic` | OpenAlex subfields | 252 | 0 |
| `subjects` | MMLU-Pro, 125 lab-evaluated systems | 14 | 1,750 |
| `engineering` | MLE-bench, 28 agent configurations | 3 | 84 |
| `math` | LiveBench v1, six mathematics editions | 20 | 1,583 |
| `livebench` | LiveBench v2, four editions of seven suites | 28 | 1,204 |

## Where a score can be used

[arXiv](https://arxiv.org/category_taxonomy) uses eight groups in the
[original Atlas layout](../research/atlas-2026-12-29/derived/layouts.json).
Each group has equal area. Six aliases resolve to their main entries.
[OpenAlex](https://help.openalex.org/data/subfields/) supplies 252 subfields
across 26 fields and four domains. Each field has equal area, divided among
its subfields. The [OpenAlex data](https://help.openalex.org/data/) are
available under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

Both maps contain **zero direct observations**. ISOLINE editors identified
59 arXiv categories and 94 OpenAlex subfields that could use related tests as
proxies. For example, software engineering links to a computer science
knowledge test and code maintenance benchmarks. The source task and the field
have different scopes. A linked estimate describes performance on related
tests. It cannot establish the ability to independently conduct research.
Positions, areas and names confer no measurement status. The remaining cells
have no editorial analogue. Review the two link tables in the adapter when
taxonomy IDs, benchmark versions or task definitions change.

## Evidence and dates

### Subject knowledge

[TIGER-Lab's MMLU-Pro results](https://huggingface.co/datasets/TIGER-Lab/mmlu_pro_leaderboard_submission)
are under [Apache 2.0](../data/science/LICENSE-APACHE-2.0.txt). The adapter
selects the lab's own subject accuracy columns and preserves the model names.
It excludes self-reports, the overall column and question text. It samples
the last commit in each UTC month with changes from July 2024, when the
sampled table started identifying the evaluation source. Each retained model
and exact vector of 14 scores receives the first matching sampled commit
date. The date can be later than the actual experiment or original
announcement. An altered value changes the vector and its eligibility date.
Only rows still present on the current board qualify. Each event links to
the revision and names the row and column.

### ML engineering

The [OpenAI MLE-bench main leaderboard](https://github.com/openai/mle-bench/blob/3f3a50b15ed3a7362562dd3153bae373dde8f4d5/README.md#leaderboard)
reports the average rate of obtaining a medal across competitions in a
split. The historical [Kaggle benchmarks](https://openai.com/index/mle-bench/)
set these thresholds. The low, medium and high complexity splits contain 22,
38 and 15 competitions respectively. The map converts the three published
means from percentages to fractions. It records agent, model and budget
together, keeps the leaderboard date, and omits the pooled column and
additional submissions marked as noncomparable. Consult the table for
uncertainty, seed padding and auxiliary-model footnotes. The upstream board
paused new submissions in April 2026. A refresh verifies the pinned
revision. Advancing it requires review of the table and split definitions.

OpenAI provides the [repository notice](../data/science/LICENSE-MLE.txt).
No competition datasets, test answers, agent transcripts or external files
are included.

### Mathematics and agent suites

[LiveBench](https://livebench.ai/) publishes leaderboard scores under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as explained in
[its release terms](https://github.com/LiveBench/LiveBench#license).
ISOLINE selects the mathematics columns from six v1 releases and each suite
from four v2 releases, divides by 100 and leaves the overall weights unused.
Every event links directly to the release CSV. Cells are independent across
editions. For example, both coding tasks and design scoring changed in the
[December 2026 release](https://livebench.ai/data/20261216/notes.json).

A release label dates a test set. Archived tables can include newer models,
so the timeline uses the UTC Last-Modified day of each published table.
The current tables all report **2026-12-22**. If an upstream republish only
changes HTTP headers, matching SHA-256 digests preserve the original recorded
day. This import supports model comparisons within an edition. It provides
no daily sequence of earlier model runs. Blank cells remain unknown. Zero
can also represent a failed measurement under the v2 rules. One malformed
row for `nemotron-3-super-120b-a12b` in the v1 January 2026 CSV was excluded
because three fields are missing.

The [MathArena AIME outputs](https://huggingface.co/datasets/MathArena/aime_2025_outputs)
and [IMO outputs](https://huggingface.co/datasets/MathArena/imo_2025_outputs)
carry CC BY-NC-SA terms. This public extract excludes them.

## Build and refresh

The [reviewed aggregates](../data/science/aggregates.json) contain labels,
numeric rows, publication metadata and digests, with upstream versions for
the versioned results. The original Atlas remains read-only. Rebuild to a
scratch directory and run the offline tests from the project root.

```sh
python3 scripts/sciencemaps.py --output .temp/science/rebuilt
python3 -m unittest discover -s tests -p 'test_sciencemaps.py'
```

For a proposed update, collect a fresh candidate separately.

```sh
python3 scripts/sciencemaps.py --refresh --output .temp/science/proposed \
  --save-snapshot .temp/science/aggregates.json
python3 scripts/sciencemaps.py --snapshot .temp/science/aggregates.json \
  --output .temp/science/replay
diff -ru .temp/science/proposed .temp/science/replay
```

Compare the proposed files to their namesakes in `data/maps/`. Verify score
changes and withdrawals, dates, publisher credits and the mapping scope.
For approved changes update the reviewed aggregates and affected map JSON
together. Run the repository checks before publishing. The adapter writes
only files whose bytes differ. Append new LiveBench editions explicitly
after reviewing the suite definitions. Keep all existing cell IDs fixed,
including the initial unsuffixed edition IDs.
