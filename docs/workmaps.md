# Occupational evidence

The five maps describe computer assignments, secondary ratings on professional
work and two projections of the computer assignment results. Every dated
observation uses **2026-12-22 UTC**, the commit day of the
[pinned study snapshot](https://github.com/emollick/onet-tasks/commit/9faa5f657fbe597959ca49daaea811200990ec55).
It represents the version used here. The experiment and publication may have
taken place on other days. There is no measured trend within this snapshot.
Unobserved cells retain their identities and contain no score.

## Everyday and demanding computer tasks

[Study methods](https://github.com/emollick/onet-tasks/tree/9faa5f657fbe597959ca49daaea811200990ec55)
and [column definitions](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/data/README.md)
describe simulations generated, completed and graded by Claude Opus 5.6.
A pass requires at least two of three judges to see no remaining work and no
confirmed consequential error. The primary grades include the study's
regrading with covering notes. The source reports assessor disagreements
and possible self-preference. Very small samples can yield 0% or 100%.

For each occupation and difficulty, divide the count in
`<level>_no_human_effort_needed` by `<level>_done` in
[jobs.csv](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/data/jobs.csv).
A completed assignment with zero passes has a score of zero. With no completed
assignments we omit the event. The 11 assignments missing results in the
source never enter a denominator.

| Map | Completed | Passed | Occupations with observations |
| --- | ---: | ---: | ---: |
| `onet` | 5,324 | 2,766 | 806 of 1,016 |
| `demanding` | 5,319 | 605 | 806 of 1,016 |

For each difficulty 114 occupations have only one completed case. Interpret
these percentages within the tested set of simulated computer assignments.
No person graded the output. The experiment does not establish how much of a
job can be automated or how much time a worker would save.

## Professional work

The `gdpval` map plots a separate AI evaluation of a subset of
[OpenAI GDPval](https://openai.com/index/gdpval/). Each panel in
[gdpval_side_by_side.csv](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/data/gdpval_side_by_side.csv)
contains three AI judgments of one system against a professional response to
the same request. Positive preferences count as 1, ties as 0.5, negative
preferences as 0. The displayed share averages these votes within an
occupation and system. Each request has equal weight. The sample size counts
distinct requests for that system. The reference field records vote counts.

| System | Requests | Occupational cells | Positive votes | All votes |
| --- | ---: | ---: | ---: | ---: |
| Claude Opus 4.5 | 98 | 36 | 216 | 294 |
| Claude Opus 4.7 | 95 | 36 | 249 | 285 |
| Claude Opus 5.6 | 93 | 35 | 279 | 279 |

The sets overlap. Together they cover 98 distinct requests, 36 of the 44
occupations and 858 votes. The final row is particularly sensitive to
same-model judging. Context about OpenAI's original 220-task human review
remains in the research archive, separately from these observations.

## Employment and skills

Both maps provide links for estimates. They carry no direct performance
measurements. The frozen [Atlas inputs](../research/atlas-2026-12-29/README.md)
supply English names, skill ratings and 2025 employment weights. The
[employment projection tables](https://www.bls.gov/emp/tables/occupational-projections-and-characteristics.htm)
and [skill ratings](https://www.bls.gov/emp/data/skills-data.htm) come from
the U.S. Bureau of Labor Statistics (BLS).

- `employment` retains the original rectangles. The 831 values total
  170,267.2 thousand jobs. An occupation is linked to its everyday computer
  task results only if its NEM code plus `.00` exactly equals the full O*NET®
  occupation code **and** its normalized English title matches uniquely on
  both sides. Normalization ignores punctuation, spacing and case. This
  ISOLINE match is provisional. It resolves 819 titles, including 639 with
  observations. The 12 unmatched entries have no direct link. We do not
  distribute the employment of a combined category to its suboccupations.
- `skills` links each of 17 BLS skills to everyday results for the matched
  occupations with an observed sample and a non-imputed importance of at least
  4 on the 1–5 scale. This is an editorial inclusion rule. There are 832
  associations. The estimate describes computer work in the associated jobs.
  A high skill rating does not establish that the tested computer work uses
  that skill. This matters especially for physical skills.

## Reproduction and review

For a routine refresh, use `./isoline maps update --source workmaps --refresh`
and the [candidate review workflow](refresh.md). The adapter uses the Python
standard library. The default input,
[observations.json](../data/work/observations.json), stores the source
revision, digests, job family codes, pairs of pass and completion counts, and
GDPval win, tie and loss counts. It excludes prompts, answers, files,
individual votes, transcripts, and pay. It is sufficient for offline rebuilds.

```sh
# Stage a local rebuild.
python3 scripts/workmaps.py --output .temp/work/local

# Recompute the counts from two upstream CSVs and compare them to the reviewed input.
python3 scripts/workmaps.py --refresh --output .temp/work/remote \
  --save-snapshot .temp/work/observations.json
cmp data/work/observations.json .temp/work/observations.json
diff -r .temp/work/local .temp/work/remote

# Check the adapter and its coverage.
python3 -m unittest discover -s tests -p test_workmaps.py
```

The refresh targets a specific commit. To adopt a newer study revision,
review its protocol and terms first. Update the revision, commit day and
source hashes in [the adapter](../scripts/workmaps.py), inspect changes to
the controls and samples, then stage the new count file with the map update
command. Keep the
previous date when only unrelated files changed. Publish changed protocols
as separate series. Retain earlier releases for pinned links.

## Credits and transformations

Claude, overseen by Ethan Mollick (The Wharton School, University of
Pennsylvania), [*Computer tasks from every job, done by AI*](https://github.com/emollick/onet-tasks),
2026. [Study data license](https://github.com/emollick/onet-tasks/blob/9faa5f657fbe597959ca49daaea811200990ec55/LICENSE)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). ISOLINE
selected counts, aggregated ballots and computed the shares described above.

Includes information from the [O*NET® 31.0 and 31.1 Databases](https://www.onetcenter.org/database.html)
by the U.S. Department of Labor, Employment and Training Administration
(USDOL/ETA), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
O*NET® is a trademark of USDOL/ETA. The study categorized tasks from 31.0
by computer use and added assignments and results. ISOLINE matched those
observations to the 31.1 occupation catalog and the BLS data and computed
the summaries above. USDOL/ETA has not approved, endorsed, or tested these
modifications. See the [database license](https://www.onetcenter.org/license_db.html)
and [BLS copyright information](https://www.bls.gov/bls/linksite.htm).
