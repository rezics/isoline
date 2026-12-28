# Publish ISOLINE to Cloudflare

Run from the repository root with Node 24, Corepack and Python 3.9+. The
production Worker is `isoline` at https://isoline.telic.cc. The private R2
bucket is `isoline-releases`. Keep historical objects indefinitely so pinned
links survive new deployments and rollbacks.

## Release commands

Follow the [review procedure](../AGENTS.md) and confirm distribution rights
for new sources. For a new approved release, run

```sh
corepack yarn install --immutable
corepack yarn check
./isoline build
./isoline publish RELEASE
./isoline status
corepack yarn build
python3 scripts/release.py --dry-run
```

Replace `RELEASE` with the full hash from the build. A site-only change can
keep the selected schema 2 release. The site build preserves that pointer,
including a rollback. If it still points at schema 1, publish the new approved
schema 2 build first. The default dry run validates the graph, prints all
referenced keys and runs cf offline. It needs no credentials. Only the live
deployment queries R2 to determine which keys are missing.

Once per account, enable R2, verify the `rezics` profile targets the intended
account and confirm the [Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
is available in the active `telic.cc` zone. Check for conflicting CNAMEs or
existing origins. If the bucket does not yet exist, preview and then create
it separately. Keep public bucket access off and avoid expiration rules.

```sh
corepack yarn cf --profile rezics r2 buckets create --name isoline-releases --dry-run
corepack yarn cf --profile rezics r2 buckets create --name isoline-releases
```

Record the live data release and current Worker version before updating.
After review and authorization, substitute the full hash shown in the dry run
and run

```sh
python3 scripts/release.py --profile rezics --deploy --expect-release RELEASE
python3 scripts/release.py --verify --expect-release RELEASE
```

The optional `--expect-release` guard rejects a different local pointer. The
verification command reads the public site without account credentials. It
checks the pointer, all referenced SHA-256 digests, cache headers, the English
route and a missing data URL. Allow for DNS, certificate and deployment
propagation on first use. A failed verification does not undo a deployment.
Check a known peak and an older share link in the viewer as well.

## Manual GitHub Actions

1. Configure a `production` environment restricted to trusted `main` deployments.
   Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as environment secrets.
   Scope the token to the intended account and zone with permission to deploy
   the Worker and its Custom Domain and to list, read and write the release
   bucket. See [cf authentication in CI](https://developers.cloudflare.com/cf/ci/)
   and [Worker permissions](https://developers.cloudflare.com/workers/authorization/).
2. Choose **Actions → Deploy ISOLINE → Run workflow** on `main`. Leave
   **Validate the Worker and data without uploading** checked for an offline
   run. Review the selected commit and the resulting release.
3. To publish, run again on the reviewed revision with the checkbox cleared.
   A fresh checkout builds from committed inputs. A local pointer change does
   not transfer to CI. Only the deployment step receives Cloudflare secrets.
   Verification retries for propagation and uses the public hostname.

The workflow runs only on manual dispatch. It serializes production runs.
Keep local and CI deployments separate in time. The uploader assumes a
single writer, as the cf object upload command has no create-only option.

## What ships

- `scripts/release.py` compares the built and selected pointers. It verifies
  the manifest and all series, maps, atlas and observations by hashing the
  exact JSON bytes. It snapshots the unique objects under `.temp/deploy/`.
- The site contains the Vite app, static assets, locale files and
  `/data/latest.json`. The allowlist excludes research files, raw inputs,
  source maps, caches, historical data and unrelated previews. Extend the
  allowlist when adding a new asset type or directory.
- `scripts/release-build.mjs` uses the configuration parser and Build Output
  writer installed with pinned cf. It packages the single Worker module
  and the selected site. Use the release script for deployment. Plain
  `cf deploy` would bypass the data checks and the packaging step.
- The script runs `cf deploy --prebuilt --dry-run` before writing anything
  remotely. It lists R2 keys, uploads missing parts before the manifest and
  reads every referenced object back to verify its digest. An existing
  mismatched object stops deployment. Only after verification does it deploy
  the same prebuilt Worker and static assets. No objects are removed.
- The Worker serves the pointer with `no-store`. It streams exact
  `/data/parts/<sha256>.json` and `/data/releases/<sha256>.json` requests
  from the private [R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
  with one-year immutable caching. These objects are publicly readable
  through the site. Missing data returns 404. Locale paths such as
  `/zh-Hant/` fall back to the homepage via the
  [Static Assets binding](https://developers.cloudflare.com/workers/static-assets/binding/).

## Restore an earlier release

For data only, use a previously published local schema 2 release compatible
with the current viewer.

```sh
./isoline rollback PREVIOUS_RELEASE
corepack yarn build
python3 scripts/release.py --dry-run --expect-release PREVIOUS_RELEASE
python3 scripts/release.py --profile rezics --deploy --expect-release PREVIOUS_RELEASE
python3 scripts/release.py --verify --expect-release PREVIOUS_RELEASE
```

For a code rollback or when the local history is unavailable, restore the
previous Worker version in **Workers & Pages → isoline → Deployments**. Its
assets include the old pointer. [Worker rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/)
leave R2 unchanged. Check the restored pointer and pinned links. Reconcile
the source revision before the next manual deployment.

## Offline tests

```sh
python3 -m unittest discover -s tests -p 'test_release.py'
corepack yarn vitest run worker/index.test.js
```

The tests use temporary files, simulated CLI and HTTP responses and a local
Miniflare runtime with the configured bindings. Neither command needs a login.
