# Capability frontier

The [map](../data/maps/frontier.json) places 256 tasks in 16 groups. Each task
occupies 1/256 of the map. A tile's area says nothing about its economic value,
difficulty or share of a job. The **Evidence index** has no human baseline.
It cannot tell us how many times better than a person a model is or predict the
probability of completing a particular task.

## Reading a tile

The 16 named benchmarks point directly to the corresponding [Epoch AI
series](../data/epoch.json). For example, **SWE-bench Verified** uses the
highest eligible mean score through the selected UTC run start day. Each
FrontierMath version and tier keeps a separate identity. A later run on a
revised set cannot update a record on the original set.

The other 240 tasks have 319 links to 194 distinct source cells. These are
editorial judgments about related skills. Even a single available link gives
only an estimate. For example, **Debugging** draws on repository issue repair
and a demanding programming simulation. **Contract review** draws on law
questions, a disputed service renewal in property management and AI judges'
comparisons of lawyers' work. None of those sources measures success on the
specific contract in front of a reader.

The [replay engine](../src/engine.ts) selects eligible observations through the
requested date, averages linked values within each source map, then gives each
represented map equal weight. A missing source contributes no value. If all
sources are missing, the cell stays empty. Direct-only mode hides estimates.
The inputs have different metrics, sample sizes, budgets and model populations.
Some estimates reuse the same evidence. Counting tiles as independent tests or
averaging the whole map would misrepresent the evidence.

## Snapshot and time series

The **Snapshot** button opens the latest full map. It includes the occupational
study (`onet`, `demanding`, `gdpval`) and the archived `livebench` tables. The
study commit and the table modification dates establish the version available
to the atlas. Neither provides a history of the underlying runs.

Stepping, scrubbing, playing or comparing dates uses the **Time series**.
Only sources reviewed for replay contribute to its estimates. This list
currently includes Epoch runs, dated MMLU-Pro and MLE-bench results and
robotics paper versions. Review the date basis before adding a source to
`frontierSeries` in [the engine](../src/engine.ts). Source maps remain
individually available. No score is projected into an earlier month.

| First release, best by task | Measured | Estimated | Unknown | Mean of scored cells |
| --- | ---: | ---: | ---: | ---: |
| November 30, 2026 · time series | 16 | 62 | 178 | 82.44% |
| December 29, 2026 · time series | 16 | 62 | 178 | 84.55% |
| December 29, 2026 · snapshot | 16 | 240 | 0 | 48.48% |

On December 22 the archived sources supplied 178 first estimates and added
inputs to 32 existing estimates. No direct score changed that day. For the
78 time-series cells, 15 scores rose between the two month ends and 63 held
constant. Tasks may share the same test. The count of changed cells therefore
differs from the number of independent improvements.

The CLI defaults to all eligible evidence as of the requested date. Add
`--timeline` to reproduce the overview's historical estimates.

```sh
./isoline coverage frontier --at 2026-12-22
./isoline coverage frontier --at 2026-12-22 --timeline
./isoline history frontier/debugging --timeline
```

## How links were chosen

[The catalog](../data/frontier/tasks.txt) records a stable ID, short label,
space-separated evidence references and a task description on each line.
Fields are separated by a vertical bar. A blank reference field preserves an
unmeasured task. The generator emits no scores, dates of its own or model names.

| Reference in catalog | Interpretation |
| --- | --- |
| `=swe_bench_verified` | Exact Epoch series. The label must match and the tile accepts no other evidence. |
| `swe_bench_verified` | A related action inside the benchmark, such as repairing a regression. The score still covers the full benchmark. |
| `e1269@15-1251.00` | Everyday exercise 1269 supports the match for code documentation. The resulting link is to the occupation's everyday aggregate. |
| `d7234@11-9141.00` | Demanding exercise 7234 supports the service renewal comparison. The linked aggregate uses demanding assignments only. |
| `gdpval/23-1011` | Professional context from the Atlas NEM code for lawyers. The linked values are secondary AI preferences across requests for that occupation. |
| `subjects/physics` | MMLU-Pro knowledge questions related to the reasoning required. They provide no evidence of hands-on lab proficiency. |
| `engineering/low`, `engineering/medium` | MLE-bench splits used as analogues for baseline feature selection and more involved model comparison. The split assignment is a judgment about complexity. |
| `livebench/coding` | A related suite in the current LiveBench map. No pooling of earlier editions. |
| `embodied/google-real-can`, `embodied/libero-long` | Physical pickup trials and simulated multistep manipulation respectively. Physical tasks use only hardware results. |

Dates for these links come from their source maps. MMLU-Pro uses monthly
leaderboard snapshots, MLE-bench uses leaderboard dates, LiveBench uses dated
score files, and [robotics](extensions.md) uses paper versions. The map does
not substitute model release dates for any of these.

## Reproduction

Run from the repository root with Python 3.9 or later. The first three commands
work offline with the checked-in source maps.

```sh
python3 scripts/frontier.py --output .temp/catalog
cmp data/maps/frontier.json .temp/catalog/frontier.json
python3 -B tests/test_frontier.py
python3 scripts/frontier.py --verify-study --output .temp/catalog
```

The final command downloads two tables into memory, checks their pinned
SHA-256 digests, then verifies each assignment level, task ID, occupation code
and positive completion count. The [assignment index](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/data/assignments.csv)
supplies locators for the editorial matches. The [occupation table](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/data/jobs.csv)
establishes coverage. The published crosswalk stores no prompts, replies or
individual grades. Offline builds check codes against the [Atlas snapshot](../research/atlas-2026-12-29/data/Capability-Maps.json)
and require observations on each linked source cell.

After reviewing a change, run `python3 scripts/frontier.py` to regenerate the
checked-in map. Layout v1 uses four rows of four groups, each containing four
rows of four tasks. Both levels follow reading order in the catalog. Positions
are top-left coordinates in the unit square, each side measuring 1/16. Similar
tasks sit together. No placement depends on results, dates or ranks. Changing
the order or dimensions requires an explicit layout version and test update.

## Credits

[Epoch AI, Capabilities & benchmarking](https://epoch.ai/benchmarks/use-this-data)
and Claude, overseen by Ethan Mollick (Wharton),
[Computer tasks from every job, done by AI](https://github.com/emollick/onet-tasks/tree/9faa5f657fbe597959ca49daaea811200990ec55)
(2026), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
ISOLINE added task descriptions and links to existing aggregates.

Includes information from the [O*NET 31.0 and 31.1 Databases](https://www.onetcenter.org/database.html)
by the U.S. Department of Labor, Employment and Training Administration
(USDOL/ETA), used under CC BY 4.0. O*NET® is a trademark of USDOL/ETA.
ISOLINE matched exercise and occupation IDs to the catalog. USDOL/ETA has
not approved, endorsed, or tested these modifications.

See [occupational evidence](workmaps.md) for the OpenAI GDPval crosswalk and
secondary judges. The linked maps retain source credits for TIGER-Lab MMLU-Pro,
OpenAI MLE-bench, LiveBench, SIMPLER and LIBERO.
