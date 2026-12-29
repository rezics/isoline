import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, expect, test } from "vitest";
import config from "../cloudflare.config.ts";

let runtime;
let directory;
const digest = "a".repeat(64);
const pointer = JSON.stringify({ release: digest });
const request = (path, method = "GET") =>
	runtime.dispatchFetch(`https://isoline.telic.cc${path}`, { method });

beforeAll(async () => {
	await mkdir(".temp/deploy", { recursive: true });
	directory = await mkdtemp(".temp/deploy/worker-");
	await mkdir(join(directory, "data"));
	await writeFile(join(directory, "index.html"), "ISOLINE");
	await writeFile(join(directory, "data/latest.json"), pointer);
	const { name, env, compatibilityDate, assets, entrypoint } = config.worker;
	const contents = await readFile(entrypoint, "utf8");
	runtime = new Miniflare({
		cf: false,
		enableDevRegistry: false,
		telemetry: { enabled: false },
		workers: [{
			config: {
				name,
				env,
				compatibilityDate,
				assets: { ...assets, directory, hasUserWorker: true },
				manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents } } },
			},
		}],
	});
	const bucket = await runtime.getR2Bucket("RELEASES");
	for (const group of ["parts", "releases"]) await bucket.put(`data/${group}/${digest}.json`, "[]");
});

afterAll(async () => {
	await runtime?.dispose();
	if (directory) await rm(directory, { recursive: true, force: true });
});

test("serves latest from this version without caching", async () => {
	const latest = await request("/data/latest.json");
	expect(latest.headers.get("Cache-Control")).toBe("no-store");
	expect(await latest.text()).toBe(pointer);
});

test("streams only exact immutable paths and supports HEAD", async () => {
	for (const group of ["parts", "releases"]) {
		const path = `/data/${group}/${digest}.json`;
		const response = await request(path);
		expect(response.headers.get("Cache-Control")).toContain("immutable");
		expect(response.headers.get("Content-Type")).toContain("application/json");
		expect(await response.text()).toBe("[]");
		const head = await request(path, "HEAD");
		expect(head.status).toBe(200);
		expect(await head.text()).toBe("");
		expect((await request(path, "POST")).status).toBe(405);
	}
});

test("serves app pages with optional locales and returns 404 for missing data and files", async () => {
	for (const path of ["/", "/lang", "/en", "/zh-Hant/?date=2026-02-01", "/about", "/zh-Hans/about/",
		"/sources?map=academic", "/ar/methodology", "/explore", "/de/explore/"]) {
		expect(await (await request(path)).text()).toBe("ISOLINE");
	}
	for (const path of ["/data", "/data/parts/bad.json", "/data/runs.jsonl",
		`/data/releases/${"b".repeat(64)}.json`, "/assets/missing.js", "/about/missing", "/zh-Hans/missing"]) {
		expect((await request(path)).status).toBe(404);
	}
});
