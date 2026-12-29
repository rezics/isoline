# Reading ISOLINE

## Start with one cell

The overview fixes 256 tasks in 16 domains. Changing the date, score, system
or evidence filter leaves every task in place. Choose a cell to see its task
definition, metric, source, date, system, sample size when reported, and the
records that contributed to its score. Plain percentages are fractions on
the named scale. They have different meanings across sources.

| Base | What is available |
| --- | --- |
| Colored | A direct observation on that cell's exact test or study outcome. This can include an AI judge. |
| Lavender hatching | An estimate from one or more explicitly related tasks. |
| Gray | No eligible score, or no comparable pair in a difference view. |

The **Measured only** filter excludes every estimate. Estimated cells never
supply a measured record, including when an estimate exceeds every direct
observation. Neighboring rectangles do not supply statistical evidence.

## Replaying the frontier

The overview opens on the all-source **Snapshot**. The time controls switch
to a separate series that excludes studies and tables with only a revision
date. The overview's history plots use this same series. A time-series gap
can have a score in the snapshot. [Source eligibility and an example](frontier.md#snapshot-and-time-series)
explain the difference.

Within a cell, filter observations by the selected system and date. Keep the
highest eligible score, including zero. Ties retain the first observation in
the source ordering. The default uses the best result **per task**. The peaks
can represent different models, tool access and evaluation budgets. Provider
names are inferred from known identifiers. An unrecognized identifier remains
available for exact selection.

A day includes observations through that UTC date. A month uses its end or the
last day of the release. Epoch dates are evaluation start days. Other sources
use study commits, sampled leaderboard snapshots, paper versions or documented
months. A month-only human comparison enters at month end, capped at the
archive date. The dates describe the evidence in this version. They cannot
establish the day the public learned a result. Four undated Epoch runs remain
outside the initial replay.

The time bar marks dates when at least one eligible cell changes score,
evidence status or contributor count. Filters and human references determine
eligibility. Comparisons require both sides to have a value. Only the moving
side contributes dates when the baseline is fixed. The inspector's step plot
coalesces multiple runs on a day. A dashed line denotes linked estimates.
A record older than 365 days has an age marker.

Automatic playback skips empty intervals. A single-date map can replay its
entrance once. **Record dates** steps between eligible changes. **Smooth**
compresses long gaps and moves the calendar cursor between those dates.
A task with no comparable observation stays blank until the first eligible
date. The new tile appears at its observed height as color spreads across
its face. The upper surface fills in the corresponding area. A new tile
marks a change in coverage. It tells us nothing about the task's prior
score. For example, a task without a human reference cannot enter a paired
comparison even if the AI has a score.

Where both endpoints have scores, geometry and color follow a cubic
smoothstep. The mean reference plane follows the displayed surface.
Labels and counts retain the latest observed values. Pausing or seeking
resolves the selected day from evidence. Neither animation heights nor
colors enter the inspector, history, estimates or exports.

## Estimates and gaps

1. Follow the approved task links down to primary observations. An education
   field, for example, can point to occupations which link to specific
   computer-task results. Count the same primary cell once per estimate.
2. Apply the date and system filters independently to each primary cell.
   Take its best measured score. Ignore missing scores. A request without
   any eligible observation remains unknown.
3. Average the values within each contributing map. Average those map means
   with equal weights. The spread shown is the minimum and maximum of the
   individual contributing scores. It is a descriptive range with no
   probability or confidence level attached.

An estimate can fall when additional coverage arrives. In the first release
**Debugging** had one related benchmark at 83.47% on April 20, 2026.
A demanding programming simulation entered the snapshot on December 22.
The two-source estimate became 52.85%. The time series retained the original
83.47%. Compare the [snapshot](https://isoline.telic.cc/?map=frontier&task=debugging&basis=snapshot&step=day&date=2026-12-22)
and the [time series](https://isoline.telic.cc/?map=frontier&task=debugging&basis=timeline&step=day&date=2026-12-22).

The [occupational backtest](backtest.md) held out scores for 619 occupations
per difficulty. Predicting scores from the ten nearest skill profiles gave
mean absolute errors of **23.25 percentage points** on everyday work and
**15.91 points** on demanding work. The global median performed better on the
demanding set. This diagnostic evaluates a possible method for filling gaps.
Its predictions stay out of the published maps. These error figures cannot
be assigned to the editorial links in the overview.

## Heights and area

A direct score anchors the terrain at its cell center. The renderer joins
heights with positive inverse-distance weights. Estimates have less influence
between centers. Up to 64 scored cells, estimated heights also pass through
their centers. As coverage increases to 160 scored cells, the smoothing radius
for estimates increases linearly from zero to half a cell. The surface bridges
short gaps, then fades out over larger areas without evidence. Measured-only
mode clips the surface to measured cells. At record dates the blocks, table,
inspector and data exports retain the unsmoothed values.

On the original scale, the reference plane defaults to the arithmetic mean of
the cells with a score at the selected date and system. Each measured or
estimated cell counts once, including a score of zero. Unknown cells and
interpolated vertices have no weight. Filtering to measured results also
removes estimates from the mean. The mean describes this particular view.
It can move when coverage changes even if all earlier scores stay constant.
For a stationary comparison across time, select **Filters → Reference plane
→ Scale midpoint** to keep the plane at 50%. Colors and absolute heights
retain their original scale with either setting. Changes use zero as their
reference and human comparisons use documented parity.

Equal areas describe layout on the overview. Other maps name their own area
basis, such as employment or the number of programs. A custom map can contain
up to 32 cells with weights from 1 to 1,000. Weights change area only.
Different tasks often share inputs. Neither area coverage nor an average of
the overview estimates a job displacement rate or total economic output.

## Professional comparisons

[AI vs professionals](professions.md) keeps each task's comparison group,
observation date and scoring rule together. The first strictly higher
measured score counts as an observed change of leader only if a previous
date has a comparable result at or below the threshold. The first report
can already be higher. In that case the date of the change is unknown.
Selecting a different model, date or opponent recomputes the comparison.
Hatched occupations use readings of published bars and cannot establish
a first lead. The separate GDPval summary uses numerical expert vote
shares with half credit for ties. It cannot date a win in a specific job.

## Human comparisons

The [AI vs humans map](human.md) opens on model score minus the mean for
the named participants. A negative gap places that model below the group's
mean. The counts describe tasks in the selected release. Different studies
use different participants and model generations, so the counts cannot
measure current AI performance against the general population.

- **BIG-bench**, **OSWorld**, **BLINK** and **MANBench** compare raters,
  students, coauthors or volunteers with models on the same task metric.
  Some participants answered samples. Some comparisons use very small groups.
- **GPQA Diamond** pairs the performance of separately recruited PhD experts
  with OpenAI’s single-attempt accuracy and Epoch AI’s run means. See
  [the source and protocol notes](human.md#gpqa-diamond).
- **Japan Common Test** pairs model scores with the distribution for each of
  15 subjects. The mean, median and 90th percentile use the subject's own
  denominator and examinees.
- **IMO** compares scores on a 42-point scale with the corresponding year's
  contestants. Choose the mean, median or 90th percentile. These contestants
  are a selected population.
- **PHYBench** compares model accuracy with the reported student mean.
  Students answered a sample and models attempted the full set. The separately
  sourced 75th percentile stays in the source notes.
- **GDPval Gold** uses aggregate expert preferences with full credit for
  ties. The occupation-level map uses a separate study with AI judges and
  half credit for ties. No population-wide human score is inferred.

**Progress** includes tasks with at least two eligible observation days by
the selected date. Each task contributes its first day’s best AI score and
its highest subsequent or initial score. Take equal-weight averages within
a group over this identical set of tasks. New coverage alone never counts
as a gain. The percentage-point change uses AI scores on their original
scale, including when the map displays a ratio. A report date can mark an
archive revision. Different systems, tools or protocols can explain a change.

Subtracting a reference gives a difference in percentage points. The
**Relative score** divides by a documented positive human mean. A ratio
of 1 is the reference plane. The display compresses a ratio r to r/(1+r).
The inspector retains the literal value. Missing references stay blank.

## Comparisons and releases

Changes are current minus baseline. Both sides must exist for the same
stable cell ID. An estimate on either side marks the difference as estimated.
When comparing two frontier dates, recompute both estimates using only the
primary cells present on both dates. Without a shared input the difference
stays empty. For system or release comparisons, new contributors,
corrections and changed protocols can move a difference.
Inspect both versions before attributing a change to model progress.

Version links pin a SHA-256 manifest, the selection and the frontier basis.
Earlier pinned links without a basis retain their all-source view. Immutable data
objects remain available across deployments. The app and translations can
evolve independently. JSON includes the release link, per-cell metric, source
records, baseline observations and unsmoothed differences. CSV preserves
machine-readable numeric fields and quotes spreadsheet formula-like text.

See [the catalog](frontier.md), [the original measurement notes](../research/atlas-2026-12-29/docs/02-Measurement.md),
[the replay rules](../src/engine.ts) and [the renderer](../src/relief.ts).
