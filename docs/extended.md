# Precision Chess

The `extended` map uses [Epoch AI’s Precision Chess benchmark](https://epoch.ai/benchmarks/precision-chess).
Each tile identifies a model configuration. Organizations group tiles for
navigation. The initial snapshot contains 31 aggregate runs across nine
organizations, with UTC start dates from December 17 to December 22, 2026.
Run dates can precede publication. Results apply to this benchmark only.

Epoch measures the average centipawn loss per move (CPL) against an engine.
Lower loss indicates more precise play. ISOLINE converts it to a bounded,
higher-is-better display index using `100 / (100 + CPL)`, with one pawn
(100 centipawns) as the scale. Zero loss maps to 100% and a one-pawn loss
maps to 50%. The index is a display choice. It carries no probability or
human performance interpretation. The original CPL and run ID appear in
each event reference.

The adapter reads only the first-party `precision_chess.csv` member of the
[Epoch download](https://epoch.ai/benchmarks/use-this-data). It omits external
scores, logs, benchmark problems, answers and metadata outside the five
retained columns. The existing Chess Puzzles series measures a different task.
The ZIP also contains two SpireClimb subtests. Their component IDs occur in
the existing composite runs, so this map excludes both subtests entirely.

## Rebuild

For a routine refresh, use `./isoline maps update --source extended --refresh`
and the [candidate review workflow](refresh.md). The normal offline command
uses [the reviewed input](../data/extended/precision-chess.json). For inspection
of a particular archive, the adapter also accepts `--file PATH` in place of
`--refresh`. The input digest covers the selected CSV bytes so an unrelated
archive update does not invalidate a release.

```sh
python3 scripts/extended.py --output .temp/work/local
python3 scripts/extended.py --refresh --output .temp/work/remote \
  --save-snapshot .temp/work/chess-review.json
diff .temp/work/local/extended.json .temp/work/remote/extended.json
```

Review the source terms, changes in benchmark protocol, missing runs, CPL,
organization and identifiers. Acceptance updates the aggregate and the map
together. Update fixture counts when the coverage changes.

```sh
python3 -m unittest discover -s tests -p test_extended.py
```

Source credit goes to Epoch AI, [*Capabilities & benchmarking*](https://epoch.ai/benchmarks/use-this-data)
and [*Precision Chess*](https://epoch.ai/benchmarks/precision-chess), accessed
December 28, 2026. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
ISOLINE selected first-party scores, normalized times to UTC, grouped runs
by model configuration and calculated the inverse loss index.
