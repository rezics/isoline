# Reviewing map updates

Use this workflow for the 18 maps built by the adapters below. The compiler
also builds the main Epoch benchmark map from `data/runs.jsonl`. Use `./isoline update` for
the main Epoch input and keep the research archive intact.

## Stage

Run from the repository root. Each command emits one JSON object. Check
both its `ok` field and the exit status. The default rebuild uses only local
inputs. Network access requires an explicit `--refresh`.

```sh
./isoline status
./isoline maps update
./isoline maps update --source extended --refresh
```

Omit `--source` to handle all adapters in one candidate. To run the same
workflow directly, replace `./isoline maps` with `python3 scripts/refresh.py`.
The Python entry point also accepts an omitted `update` subcommand.

| Source | Maps | What happens with `--refresh` |
| --- | --- | --- |
| [workmaps](workmaps.md) | onet, demanding, employment, skills, gdpval | Recheck two CSVs at the reviewed study commit and regenerate counts. |
| [sciencemaps](sciencemaps.md) | research, academic, subjects, engineering, math, livebench | Fetch the selected leaderboard tables and verify the pinned MLE-bench version. |
| [extended](extended.md) | extended | Select the Precision Chess aggregate from the latest Epoch AI archive. |
| [extensions](extensions.md) | education, economy, embodied | Rebuild locally from reviewed extracts. |
| [frontier](frontier.md) | frontier | Verify the study references online and rebuild the local editorial links. |
| [human](human.md) | human | Rebuild locally from the reviewed aggregate facts and frozen Atlas. |
| [professions](professions.md) | professions | Rebuild paired tasks and expert chart readings offline. Review shared GPQA additions alongside the human map. |

Each adapter writes to a temporary directory. The command validates the
expected filenames and checks for a concurrent change to the selected inputs.
If `changed` is false, there is nothing to accept. Otherwise the result
includes a SHA-256 `candidate`, a summary `diff` and a trial `preview.release`.
The candidate contains only the changed map and normalized input files, plus
the base hashes of all declared outputs in the selected scope. It lives under
`.isoline/map-candidates/`. No tracked input or active release changes here.

## Review

Use the full candidate digest. Review runs offline. Large proposals are
easier to inspect in a saved JSON file.

```sh
mkdir -p .temp
./isoline maps review "$CANDIDATE" > .temp/map-review.json
```

1. Check `diff.added`, `diff.revised` and `diff.removed` for event counts.
   `mapChanges` lists changed files by map ID. Within each map, `cells` tracks
   additions, removals and metadata changes. Compare `headers` and `rows`
   before and after, including populations, units, dates, sample sizes, model
   versions and citations. The event key is the cell and model, plus run ID
   for Precision Chess. A changed date for the same result is a correction.
2. Check `aggregates` for the old and new hashes, changed keys and full
   changed sections. These can expose protocol or source changes even when
   the plotted score stays constant. Verify the actual upstream version and
   usage terms. Reproducing a result from the saved input alone cannot verify
   its origin.
3. Check `affectedIDs` and `affectedMaps` for the direct changes and all
   dependent links. These are potential effects. A changed observation may
   leave the peak unchanged. `firstAffectedDay` is the earliest old or new
   event day in the diff. It can be null for layout or source-only updates.
4. If a separate Epoch update or another source was accepted in the meantime,
   review the preview again. Changes within the candidate's own base require
   a fresh update. A review-only task ends here.

## Accept and verify

For an authorized update, the ordinary additions-only command is

```sh
./isoline maps accept "$CANDIDATE"
task check
./isoline build
```

Use `--allow-revisions` for verified corrections when `requiresRevisions`
is true. Use `--allow-removals` for verified withdrawals when
`requiresRemovals` is true. Both flags may be required. Missing an entire
adapter output fails collection. Retiring a map requires an explicit change
to the adapter and its consumers.

Review and acceptance check the digest and base, reproduce changed adapter
outputs offline, validate the maps and compile a trial release with the
proposed files. Acceptance replaces only allowed paths under `data/` and
checks that the resulting build matches the preview. Each replacement is
atomic. On a reported write or build error the tool attempts to restore
earlier files. A forced process termination can interrupt a batch. If this
happens, check the working tree and verify that no acceptance process remains
before clearing `.isoline/map-candidates/accept.lock` and restaging.

Inspect the input diff and the release from the final build. Acceptance
leaves publication to a separate decision. For authorized local publication,
run `./isoline publish "$RELEASE"` followed by `./isoline status` and
`task build`. This workflow never deploys the website.
