# Local translation

Run from the repository root with Python 3.9 or later. The direct entry point
is `python3 scripts/translate.py`. The equivalent wrapper is `./isoline translate`.
Every command prints one JSON object. Check both the exit code and `ok`.

```sh
./isoline translate --list
./isoline translate --check --ui-only
./isoline translate --changed --locale es --labels-only --limit 24
./isoline translate --changed --locale it,pt --ui-only --jobs 4 --batch-size 12
./isoline translate --changed --locale ar --check
```

- `--list` works offline. It includes English, the source language, and 101
  translation targets. Only installed packs should appear in the viewer.
- `--changed` updates installed locales found in either output directory.
  Repeat `--locale` or use commas to select or add locales. `--all` explicitly
  selects all 101 targets and can be expensive.
- `--ui-only` and `--labels-only` restrict both reading and writing. The default
  covers both. A UI-only pack can pass the UI check while its labels are missing.
- `--check` always runs offline, even with `--changed`. It checks the entire
  selected scope without writing files or opening the cache. Missing, obsolete,
  malformed or stale generated entries fail the check.
- `--limit` bounds generation across all selected locales by distinct
  (locale, English text) pairs, including cache hits. UI comes first, then
  map headers, groups and cells. A limited run can succeed with `deferred`
  entries. Repeat the command to continue. Use `--check` separately for coverage.

## Shipping coverage

Run `./isoline translate audit` before deployment. It checks the supported
locale inventory, the complete interface, all map titles and metrics, the 16
frontier groups, missing or obsolete keys, and the predominant writing
system of each file. It also checks all source labels for the eight complete
translations. A numeric or script check cannot establish semantic accuracy.

The first release has English plus 101 translated interface packs. Simplified
and traditional Chinese, Japanese, Korean, Spanish, French, German and Arabic
also include all map text in the translation inventory. Benchmark and model
identifiers retain their source spelling. The other 93 packs cover the
interface and map navigation. Missing task details fall back to English.
Some devices need fonts for the selected script. Use `?lang=zh-Hans` or
`/zh-Hans/` to open a localized view. An explicit query takes priority.

The initial catalogs combine local Hy-MT3 output with Codex-authored and
corrected text. They have no blanket claim of native-speaker review. The
language menu flags the lighter machine-assisted packs. The initial map
dictionaries are maintained as seed text. Future model runs track changes
through their receipts.

## Inputs and outputs

| Source | Output | Keys |
| --- | --- | --- |
| `src/messages/en.json` | `src/messages/<locale>.json` | Stable UI message keys |
| `data/maps/*.json` | `public/languages/<locale>.json` | Exact English strings, case sensitive |

Both outputs are flat UTF-8 string dictionaries. The allowlist includes
`name`, `metric`, `about`, each cell's `group`, `label`, optional `detail` and
`population`, plus supplementary subjects, metrics and scope. The two maps
assembled at compile time are included.
Scores, IDs, dates in events, credits, source links and model configurations
stay in their source records. Identical English text shares a translation
within a locale. When a map label changes, its new wording gets a new key.

Load the selected label dictionary on demand and fall back to the English
string for absent keys. Set the view's language and direction using `locale`
and `dir` in [the language table](../data/translation/languages.json). The
`native` field supplies a selector label. The `code` field retains the model
card abbreviation. Either form works with `--locale`.

| Model code | File locale | Meaning |
| --- | --- | --- |
| `zh`, `zh-TR` | `zh-Hans`, `zh-Hant` | Simplified and traditional Chinese |
| `kk`, `kk-Cyrl` | `kk-Arab`, `kk-Cyrl` | Arabic-script and Cyrillic Kazakh |
| `mn`, `mn-Cyrl` | `mn-Mong`, `mn-Cyrl` | Traditional and Cyrillic Mongolian |
| `tl` | `fil` | Filipino |

The remaining codes carry through unchanged. The mapping follows
[Tencent's language table](https://huggingface.co/tencent/Hy-MT3-7B-GGUF#supported-languages),
[BCP 47](https://www.rfc-editor.org/rfc/rfc5646) and the
[IANA language subtag registry](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry).

## Optional local model

```sh
./isoline model install --cuda
./isoline model status
./isoline model serve
```

The installer downloads a 5.15 GB GGUF from the pinned Tencent revision
and verifies SHA-256. On Linux x86-64, the optional `--cuda` flag also installs
the pinned [llama.cpp b13759](https://github.com/ggml-org/llama.cpp/releases/tag/b13759)
CUDA 12.8 build. This requires curl, tar and a compatible NVIDIA driver.
For other platforms install llama-server on PATH and omit `--cuda`. To run
on CPU use `./isoline model serve --cpu --slots 2` and `--jobs 2` when
translating. The cache lives under `$XDG_CACHE_HOME/isoline` or
`~/.cache/isoline`. The foreground server binds to loopback and exits on
Ctrl+C. The website never downloads weights or calls a translator.

## Inference and recovery

Generation expects an existing llama-server at
`http://127.0.0.1:8797/v1/chat/completions` with alias `hy-mt3`. The script
never downloads a model or starts a server. Serve `Hy-MT3-7B-Q4_K_M.gguf`
from [Tencent revision 4447cb3](https://huggingface.co/tencent/Hy-MT3-7B-GGUF/tree/4447cb3fa166b0a9b7219fe942a7fa979ac46423).
The receipt records the configured model. Verify the server is running that
file before generating a release.

The single user prompt combines Tencent's
[structured data and terminology guidance](https://huggingface.co/tencent/Hy-MT3-7B-GGUF#hy-mt3-translation-task-instruction-examples-chinese-english-comparison)
with the full target language name and numbered JSON keys. Sampling uses
temperature 0.7, top-p 0.6, top-k 20 and repeat penalty 1.05. A 2,048-token
output cap leaves room for input in a 4,096-token slot. `--jobs` defaults to
8 concurrent requests. `--batch-size` defaults to 16 strings with an additional
1,200-character split point. `--retries` defaults to 2. Incomplete batches
are split and only failed items are retried when the response can be parsed.

Each completed batch checkpoints validated translations in
`.isoline/translation.sqlite3`. Rerun after interruption. If retries run
out, inspect `errorCount` and the first 20 `errors` per locale. Accepted
items can be written even when others fail. Run one writer per locale.
Output files are replaced individually, so review the dictionaries and
their receipts together after an interrupted write.

## Review and ownership

- UI files for `zh-Hans`, `zh-Hant`, `ja`, `ko`, `fr`, `de`, `es` and `ar` remain
  protected, including missing keys. Generation reports
  `missingProtected`. Add those keys by hand. These locales can still receive
  machine-translated map labels.
- Keep `data/translation/generated/<locale>.json` alongside generated packs.
  Its `machineTranslated` flag, model revision and per-section entries support
  machine translation disclosure without inserting metadata into display text.
  Each entry stores fingerprints of the input recipe and output. Label keys
  are fingerprinted to avoid duplicating long descriptions. The JSON command
  report counts managed strings under `machine.ui` and `machine.labels`.
- Existing untracked translations and hand-edited values are preserved.
  Only unchanged machine outputs are eligible for replacement or pruning.
  A human correction takes precedence on subsequent runs. Check human
  translations against changed English manually. Without a receipt, prior
  authorship and wording cannot be inferred.
- [The glossary](../data/translation/glossary.json) defines exact terms to
  preserve and locale-specific preferred renderings for the prompt. Changes
  to the model, prompt version, language metadata or relevant glossary
  invalidate the corresponding generated translations. Bump `PROMPT_VERSION`
  when changing prompt semantics.
- Checks cover JSON structure, duplicate keys, blank strings, placeholders,
  markup, URLs, line breaks, numeric tokens, protected terminology and signs
  of truncation. They cannot establish semantic fidelity. Review estimates,
  measured results, time bases, proper names and right-to-left layout in context.

Run the offline tests with
`python3 -m unittest discover -s tests -p 'test_translate.py'`.
