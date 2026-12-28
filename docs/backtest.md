# How well do occupational skill profiles predict task scores?

Run `./isoline estimate --validate` or `node scripts/backtest.mjs` to reproduce
the diagnostic offline. It asks whether related occupations can serve as
proxies when an occupation's AI-graded **computer task** score is withheld.
The predictions are used only for evaluation. They never change the map or
its coverage counts.

## What is held out

[The study](https://github.com/emollick/onet-tasks/tree/9faa5f657fbe597959ca49daaea811200990ec55)
reports simulations created, attempted and graded by Claude Opus 5.6. The
[occupational adapter](workmaps.md) derives pass rates for everyday and
demanding work. The source snapshot is dated 2026-12-22 UTC. Each difficulty
contains scores for 806 occupations.

1. Use the reviewed one-to-one employment links and the 17
   [BLS importance ratings](https://www.bls.gov/emp/data/skills-data.htm)
   from the 2025 employment matrix. Exclude occupations without a matched
   profile and those with imputed ratings. This leaves 619 occupations per
   difficulty, or 76.8% of the occupations with observations.
2. Evaluate each difficulty separately. For each target, remove its score
   from the donor pool and both baselines. Calculate Euclidean distances
   between skill profiles on the common one-to-five scale. Select the ten
   nearest other occupations, breaking ties by occupation code.
3. Combine the ten measured scores using the viewer's
   [estimate function](../src/engine.ts). In this single-source exercise
   every neighbor gets equal weight. Compare against the mean and median
   of all other eligible jobs in the same study and difficulty.
4. Take the mean absolute error (MAE) over held-out occupations with equal
   weight per occupation. Bias means prediction minus observation. The
   command reports fractions. This table uses percentage points.

| Target cohort | Occupations | Neighbor MAE | Mean baseline MAE | Median baseline MAE |
| --- | ---: | ---: | ---: | ---: |
| Everyday | 619 | 23.25 | 27.11 | 27.28 |
| Demanding | 619 | 15.91 | 16.64 | 14.36 |
| Everyday with at least five assignments | 334 | 14.75 | 20.33 | 20.32 |
| Demanding with at least five assignments | 334 | 9.81 | 12.03 | 12.27 |

The final two rows restrict the targets after prediction. The donor eligibility
rule stays fixed. Jobs with few assignments can have extreme observed scores.

## Interpretation

The skill proxy improves on both constant baselines for everyday work.
For demanding work across all eligible occupations, the median baseline
has lower error than the skill proxy. This limits the case for filling in
unknown jobs automatically. The diagnostic examines one possible linking
rule using the common estimate calculation. The site uses curated links.

These are within-study checks, with no independent human grading and no
time-based holdout. Errors can differ for missing occupations, other systems
and other maps. A task pass rate cannot establish a job displacement rate.
