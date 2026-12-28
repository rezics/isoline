// Use the Build Output writer and config parser shipped with the locked cf CLI.
// The Worker is one dependency-free ES module. Vite has already built the app.
import { copyFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
	getWorkerBundleDir,
	writeAssets,
	writeRootConfig,
	writeWorkerConfig,
} from "@cloudflare/build-output-utils";
import { loadAndParseConfig } from "@cloudflare/config";

const root = resolve(process.argv[2]);
const buildContext = { isPreview: false, mode: "production" };
const { config } = await loadAndParseConfig(resolve("cloudflare.config.ts"), buildContext);
const bundle = getWorkerBundleDir(root);
await mkdir(bundle, { recursive: true });
await copyFile(config.worker.entrypoint, join(bundle, "index.js"));
await writeRootConfig({ root, buildContext });
await writeWorkerConfig({
	root,
	config: config.worker,
	manifest: { type: "complete", mainModule: "index.js", modules: { "index.js": { type: "esm" } } },
});
await writeAssets({ root, sourceDirectory: join(root, "site") });
