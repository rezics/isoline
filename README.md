# ISOLINE

*Mapping the changing frontier of intelligence.*

[Explore the atlas](https://isoline.telic.cc) · [简体中文](https://isoline.telic.cc/zh-Hans/) · [How to read the map](docs/methodology.md) · [For Codex](AGENTS.md)

ISOLINE is an independent [REZICS](https://github.com/rezics) project.
Explore AI evaluations as a landscape, follow a peak back to its source,
and replay what changed between two dates. A small set of command-line
tools manages the evidence, translations and publication.

[![Capability frontier with high and low scores, a reference plane and a color-coded base](public/atlas.png)](https://isoline.telic.cc)

## Explore

Choose a map from the title. Drag to orbit, right-drag to pan and scroll to
zoom. On touchscreens, orbit with one finger or pan and zoom with two.
The terrain starts centered above the base. **Layer gap** controls vertical
spacing. **Horizontal offset** moves the terrain left or right as a percentage
of the map width. Click either value to reset it. Shared links retain both.
**Base only** isolates the 3D blocks for the same date. Choose **Top view**
to look straight down, or **Show surface** to return to the relief.
**Table** provides keyboard selection, search, sorting and the exact values.

- The overview holds 256 positions across 16 domains. The first public data
  release has 16 direct benchmark cells and 240 linked estimates at its last
  date. Estimates appear on a hatched base. Gray cells have no score.
- Choose **AI vs humans** next to the overview title for a 181-task map.
  It opens in **3D blocks**. Orange means the best recorded AI score is
  higher than the participant mean, green means lower and ivory indicates
  a tie. Choose **Top view** for a flat layout. Zoom in to see the AI score
  and reference together or use **Table** for exact values. Check the model,
  year and group in the [comparison guide](docs/human.md). **Progress**
  compares repeated tasks within each group. Open a task to see the best
  score in each report alongside the record up to that date.
- Choose **AI vs professionals** and open **First leads** to find the
  first recorded win against a particular comparison group. Select a row
  for the earlier result, the winning model, the human reference and the
  sources. The [guide](docs/professions.md) explains which results can be
  dated and why an occupation can have several answers.
- **Snapshot** opens the full frontier, including one-time studies. **Month**,
  **Day**, playback and the date slider use the time series. The timeline
  ends on its last dated observation, with no automatic jump to Snapshot.
  The first release has 78 scored cells in both November and December 2026
  on this basis. [See the evidence rules](docs/frontier.md).
- Use **Filters** to restrict the view to measured results, a system or a
  provider. The reference plane follows the mean of scored cells. Choose
  **Scale midpoint** for a fixed 50% guide. Human comparisons use the
  documented reference group.
- **Play** starts at the first available result when replaying from the end.
  In **Smooth**, each empty slot fills on the date of its first result.
  Scores already on the map change smoothly between observations.
  **Record dates** jumps directly between observed states.
  The date picker and slider still support individual
  months or days. **Compare** shows the change from another date, system or
  published release. If either value is missing, the difference stays empty.
- Select cells across maps, then open **Custom map** to assign area weights.
  **Share view** creates a 2000 × 1250 PNG locally. Open the preview at full
  size, copy the image to the clipboard or download it. The card uses the
  current camera or up to seven rows of the filtered, sorted table. The
  version link pins the data and filters. CSV and JSON include the complete
  map with evidence and comparison values.

The professional comparisons release spans 19 maps.
Many cells share evidence. The overview mixes different test metrics.
Use the source maps for quantitative claims.

## Run locally

Use Node 24 with Corepack, Python 3.9+ and the pinned Yarn version.
There is no database, backend login or dependency on a REZICS checkout.
Run these commands in the project root and open the printed loopback URL.

```sh
corepack yarn install --immutable
corepack yarn dev
```

The first run builds a data release from the checked-in inputs. Future
runs verify the selected version and preserve deliberate rollbacks. Use
`CHOKIDAR_USEPOLLING=1 corepack yarn dev` on Linux if no file watchers remain.

## Work with the evidence

The CLI emits JSON. Read the exit status and the `ok` field. Run
`./isoline ensure` to initialize an offline checkout without starting the app.

```sh
./isoline sources
./isoline maps list
./isoline coverage frontier --at 2025-08-07
./isoline coverage frontier --at 2026-12-29 --timeline
./isoline match --search "contract"
./isoline explain frontier/debugging --at 2026-12-22
./isoline history benchmarks/gpqa_diamond --system @OpenAI
./isoline estimate research --missing
./isoline estimate --validate
```

`./isoline update --all` checks the online adapters and stages candidates.
A researcher or Codex can then examine revisions, review source conditions
and approve new inputs. See [review and acceptance](docs/refresh.md),
[release instructions](docs/deploy.md) and the [operator guide](AGENTS.md).
Publishing locally and deploying to the public site are separate actions.

## Source guide

| Map family | Contents |
| --- | --- |
| [Capability frontier](docs/frontier.md) | 256 fixed task definitions with explicit links to eligible observations |
| [Benchmarks](data/epoch.json) | 16 Epoch series |
| [AI vs humans](docs/human.md) | BIG-bench, OSWorld including Agent S, BLINK, MANBench, Japan's Common Test, GPQA Diamond, two IMO cohorts, PHYBench and GDPval Gold |
| [Science](docs/sciencemaps.md) | arXiv, OpenAlex, MMLU-Pro, MLE-bench and two generations of LiveBench |
| [AI vs professionals](docs/professions.md) | Mathematics, science, law, medicine, forecasting, direct matches and expert preferences across 44 occupations |
| [Professional and occupational work](docs/workmaps.md) | GDPval occupations, everyday and demanding computer simulations, employment and skills |
| [Additional fields](docs/extensions.md) | Economic activity, fields of study and robot manipulation |
| [Precision Chess](docs/extended.md) | A separate inverse loss scale, with the underlying unit and its limitations |

[Epoch AI, *Capabilities & benchmarking*](https://epoch.ai/benchmarks/use-this-data)
is used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
ISOLINE selects first-party aggregate runs, normalizes timestamps and derives
running maxima. The [input receipt](data/runs.jsonl) includes retrieval time
and the archive hash. See each source guide for its attribution and changes.
The [original research snapshot](research/atlas-2026-12-29/README.md)
preserves the supplied files including the [credits](research/atlas-2026-12-29/docs/01-Sources.md).
The source ZIP is excluded from Git.

## Development

- `corepack yarn check` verifies the archive, data pipelines, languages, Worker, replay math and TypeScript.
- `corepack yarn build` creates `dist/` from the selected local release.
- `task qa` builds and exercises the site in Chromium. Install a matching browser with `corepack yarn playwright install chromium` if needed. Without Task, build and run `node tests/browser.mjs`.
- [Translation](docs/translation.md) covers English, eight additional full catalogs, other interface packs, right-to-left rendering and local Hy-MT3 inference.
- [Design](docs/design.md) describes the palette, mark and layers. [繁體中文產品說明](docs/plan.zh-Hant.md) covers the project and update workflow.
