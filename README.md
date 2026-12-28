# ISOLINE

*Mapping the changing frontier of intelligence.*

ISOLINE is a standalone REZICS project. A small command-line toolkit turns
reviewed evidence into versioned static data. A React, TypeScript and Three.js
viewer replays it by day or month. The tools run independently of the viewer.

[產品與工程方案](docs/plan.zh-Hant.md) · [Guide for Codex](AGENTS.md) · [Design](docs/design.md)

## Run locally

Use Python 3.9+ for the offline tools. The viewer also uses Node 22.22+,
Corepack, Yarn 4.18 and optionally Task 3. No database or REZICS checkout is needed.

```sh
corepack yarn install --immutable
corepack yarn dev
```

Open the printed loopback URL. Drag to orbit, right-drag to pan, scroll to
zoom and click a task. Touch supports one-finger orbit and two-finger pan and
zoom. Adjust **层间距** or use **单看底图** to inspect the entire base. The
flat view exposes each cell as a keyboard-accessible button. If Linux reports
an `ENOSPC` file watcher limit, use `CHOKIDAR_USEPOLLING=1 corepack yarn dev`.

| View | Meaning |
| --- | --- |
| 能力曲面 | An illustrative surface over 100 tasks. Heights relative to 1.00× and all changes here are simulated. |
| 实测峰值 | Highest observed mean score in each of 16 Epoch AI tables through the selected UTC run start day. Each column has its own task and scoring context. Click through to inspect the run and jump between record days. |
| 数据来源 | Credits, the 30 Atlas comparisons and separately sourced notes. These examples do not determine terrain heights. |

The first start builds the approved data locally. Later starts verify the
selected release, preserving intentional rollbacks. A share link pins a data
release, date, mode and selection on the current host. A local link works
only where that host and release are available.

## Data tools

Run `./isoline --help` or `python3 scripts/data.py --help`. Commands return one
JSON object. Only `update` without `--file` fetches remote data.

```sh
./isoline sources
./isoline status
./isoline explain gpqa_diamond --at 2025-08-07
./isoline update
```

An update with changes returns a candidate ID, a diff and a preview release.
Follow [the review workflow](AGENTS.md) to accept, publish or roll back. Use
`./isoline schema` and `./isoline ingest <file.jsonl>` for evidence extracted
from a paper. These records stay separate from the leaderboard series.

| Path | Responsibility |
| --- | --- |
| [data/epoch.json](data/epoch.json) | Source, attribution, metric and ordered table allowlist |
| [data/runs.jsonl](data/runs.jsonl) | Input receipt followed by the approved run records, keyed by table and upstream ID |
| [data/evidence.jsonl](data/evidence.jsonl) | Reviewed supplementary facts with source locators |
| [scripts](scripts) | Collection, validation, diff, incremental build and local publication |
| [src](src) | Playback, 3D model, table, source inspection and version links |
| `.isoline/` | Untracked candidates, reusable series parts and preview manifests |
| `public/data/` | Local immutable releases and the active pointer |
| `dist/` | Static site produced by `task build` from the selected release |

## Checks

- `task install` restores the locked dependencies. `task dev` runs the viewer.
- `task check` verifies the archive, tests two-batch replay and failure cases, runs Vitest and TypeScript, and compiles the approved data without publishing.
- `task qa` builds the site and exercises desktop and mobile interactions. Install a matching browser once with `corepack yarn playwright install chromium` if needed.
- `python3 scripts/check.py` verifies the original manifest and 11 listed files and reproduces the three derived files in memory.

## Sources and redistribution

[Epoch AI, *Capabilities & benchmarking*](https://epoch.ai/benchmarks/use-this-data),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). ISOLINE selects
first-party aggregate runs, normalizes timestamps and derives running maxima.
The input receipt records the retrieval time and original archive hash. The
extract excludes external tables, questions, answers and model logs.

[Atlas 2026-12-29](research/atlas-2026-12-29/README.md) preserves the 12 original
files from the supplied `AI-Capability-Atlas.zip`. The ZIP stays outside Git.
Its SHA-256 is `cc771ed81869fd758d195f146dd5f3cdfa10ff8a6bcb717cd2e6f57f18dd549f`.

- [Original brief](research/atlas-2026-12-29/企划书.md)
- [Sources and credits, including O*NET](research/atlas-2026-12-29/docs/01-Sources.md)
- [Measurement definitions](research/atlas-2026-12-29/docs/02-Measurement.md)
- [Proposed update process](research/atlas-2026-12-29/docs/03-Operations.md)

Review the applicable terms and credits for each source before external
distribution. This repository configures local publication only.
