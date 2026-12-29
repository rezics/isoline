import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const server = process.env.SITE ? null : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = process.env.SITE || server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const failures = [];

async function open(viewport, mobile = false) {
	const p = await browser.newPage({
		viewport,
		isMobile: mobile,
		hasTouch: mobile,
		permissions: ["clipboard-read", "clipboard-write"],
	});
	p.setDefaultTimeout(18000);
	p.on("pageerror", (e) => failures.push(e.message));
	p.on("console", (e) => {
		if (e.type() === "error") failures.push(e.text());
	});
	p.on("response", (r) => {
		if (r.status() >= 400) failures.push(r.status() + " " + r.url());
	});
	return p;
}
async function visible(page) {
	await page.waitForFunction(() => document.querySelector("canvas.scene")?.width > 300);
	await page.evaluate(() => document.fonts.ready);
}
async function fits(p) {
	assert(
		await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
		"Page overflowed at " + p.url(),
	);
}
async function previewPNG(page) {
	const image = page.locator("dialog .preview img");
	await image.waitFor();
	const size = await image.evaluate(async (el) => {
		await el.decode();
		return [el.naturalWidth, el.naturalHeight];
	});
	assert.deepEqual(size, [2000, 1250]);
	assert(await page.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth));
}
async function checkClipboard(page) {
	await page.getByRole("button", { name: "Copy PNG", exact: true }).click();
	await page.getByRole("button", { name: "PNG copied", exact: true }).waitFor();
	const matches = await page.locator("dialog .preview img").evaluate(async (preview) => {
		const [item] = await navigator.clipboard.read();
		if (!item?.types.includes("image/png")) return false;
		const paste = await createImageBitmap(await item.getType("image/png"));
		const canvas = document.createElement("canvas");
		canvas.width = preview.naturalWidth;
		canvas.height = preview.naturalHeight;
		if (paste.width !== canvas.width || paste.height !== canvas.height) return false;
		// Chromium can re-encode a copied PNG. Compare the decoded pixels.
		const ctx = canvas.getContext("2d");
		const pixels = (image) => {
			ctx.drawImage(image, 0, 0);
			return new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
		};
		const a = pixels(paste),
			b = pixels(preview);
		paste.close();
		return a.every((value, i) => value === b[i]);
	});
	assert(matches, "Clipboard should contain the preview image");
}
async function exercise(mobile) {
	const page = await open(
		mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
		mobile,
	);
	const title = (name) => page.getByTitle(name, { exact: true });
	const click = async (name) => page.getByRole("button", { name, exact: true }).click();
	const esc = () => page.keyboard.press("Escape");
	const choose = async (id) => {
		await title("Switch map").click();
		await page.locator('[data-map="' + id + '"]').click();
	};
	const inspect = page.locator(".inspector");
	const count = async (k) => Number(await page.locator(".legend ." + k + " b").innerText());
	const canvas = page.locator("canvas.scene");
	await page.goto(url);
	await visible(page);
	await fits(page);
	assert.equal(await page.locator("html").getAttribute("lang"), "en");
	assert.equal(await count("measured"), 16);
	assert.equal(await count("estimated"), 240);
	const snapshot = page.getByRole("button", { name: "Snapshot", exact: true });
	assert.equal(await snapshot.getAttribute("aria-pressed"), "true");
	await click("Month");
	assert.equal(await count("estimated"), 62);
	assert.equal(await count("unknown"), 178);
	assert.equal(await title("Reference plane").getAttribute("aria-description"), "Mean · 84.5%");
	await title("Previous month").click();
	assert.equal(await page.getByLabel("Choose date").inputValue(), "2026-11");
	assert.equal(await count("estimated"), 62);
	assert.equal(await title("Reference plane").getAttribute("aria-description"), "Mean · 82.4%");
	await title("Next month").click();
	assert.equal(await count("estimated"), 62);
	assert.equal(await snapshot.getAttribute("aria-pressed"), "false");
	await snapshot.click();
	assert.equal(await count("estimated"), 240);
	const gap = page.getByRole("slider", { name: "Layer gap" });
	const geometry = async () => {
		await page.mouse.move(4, 4);
		return canvas.screenshot();
	};
	const home = await geometry();
	await gap.press("End");
	assert.equal(await gap.inputValue(), "3");
	assert(!home.equals(await geometry()), "Changing the layer gap should move the surface");
	await gap.press("Home");
	assert.equal(await gap.inputValue(), "0.2");
	await title("Reset layer gap").click();
	assert.equal(await gap.inputValue(), "1");
	await click("Base only");
	assert(await gap.isDisabled());
	await canvas.click();
	await inspect.waitFor();
	await title("Close").click();
	await click("Show surface");
	if (!mobile) {
		const labels = async () => {
			await page.mouse.move(4, 4);
			return page.locator("canvas.overlay").evaluate((node) => node.toDataURL());
		};
		const start = await labels();
		await page.mouse.move(680, 400);
		await page.mouse.down();
		await page.mouse.move(805, 455, { steps: 6 });
		await page.mouse.up();
		assert(start !== (await labels()), "Dragging should orbit the mesh");
		await title("Reset camera").click();
		assert(start === (await labels()), "Reset must restore the original camera");
	}
	await title("Reference plane").click();
	assert.equal(await title("Reference plane").getAttribute("aria-pressed"), "false");
	await title("Zoom in").click();
	await title("Reset camera").click();
	await title("Play").click();
	await page.waitForFunction(() => document.querySelector(".rail input").value === "1");
	await title("Pause").click();
	await click("Day");
	const date = page.getByLabel("Choose date");
	await date.fill("2025-08-07");
	await title("Next day").click();
	assert.equal(await date.inputValue(), "2025-08-08");
	assert((await count("unknown")) > 0);
	await choose("benchmarks");
	await click("Table");
	await page.getByRole("searchbox").fill("gpqa");
	await title("GPQA Diamond").click();
	await inspect.getByText("2025-08-07", { exact: true }).waitFor();
	await title("Previous record day").click();
	assert.equal(await date.inputValue(), "2025-08-07");
	await title("Add to custom map").click();
	await title("Share view").click();
	await previewPNG(page);
	const pinned = await page.locator("#permalink").inputValue();
	assert.match(pinned, /release=[0-9a-f]{64}/);
	assert.equal(new URL(pinned).searchParams.get("task"), "gpqa_diamond");
	if (!mobile) {
		await click("Copy link");
		assert.equal(await page.evaluate(() => navigator.clipboard.readText()), pinned);
	}
	await page.goto(pinned);
	await inspect.getByText("GPQA Diamond", { exact: true }).waitFor();
	assert.equal(await date.inputValue(), "2025-08-07");
	await title("Close").click();
	const visit = async (name, path) => {
		await page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
		assert.equal(new URL(page.url()).pathname, path);
		assert.equal(
			new URL(page.url()).searchParams.get("release"),
			new URL(pinned).searchParams.get("release"),
		);
		assert.equal(await page.locator("nav [aria-current=page]").getAttribute("title"), name);
		assert.equal(await page.locator("dialog").count(), 0);
		await fits(page);
	};
	await visit("Sources", "/sources");
	assert.equal(await page.locator("main details").count(), 18);
	assert.equal(await page.locator("details[open]").getAttribute("id"), "benchmarks");
	await visit("About", "/about");
	await page.getByRole("heading", { name: "About ISOLINE" }).waitFor();
	const listings = page.locator(".sourceIndex li");
	assert.equal(await listings.count(), 18);
	assert.equal(await listings.locator('a[href^="https://"]').count(), 18);
	await page
		.locator(".archive")
		.getByText(/PHYBench/)
		.waitFor();
	await listings.getByRole("link", { name: /Academic fields/ }).click();
	assert.equal(new URL(page.url()).hash, "#academic");
	await page.reload();
	await page.locator("#academic[open]").waitFor();
	assert.equal(
		await page.locator("#academic a").first().getAttribute("href"),
		"https://help.openalex.org/data/subfields/",
	);
	await page.goBack();
	await page.locator("main.about").waitFor();
	await page.goForward();
	await page.locator("#academic[open]").waitFor();
	await visit("Methodology", "/methodology");
	await page.getByText("Reading the map").waitFor();
	await visit("Explore", "/explore");
	assert.equal(await page.locator(".finder tbody tr").count(), 16);
	await choose("academic");
	await page.waitForURL(/map=academic/);
	await choose("benchmarks");
	await page.getByRole("searchbox").fill("gpqa");
	await page.waitForURL(/q=gpqa/);
	await page.reload();
	await title("GPQA Diamond").click();
	await inspect.getByText("GPQA Diamond", { exact: true }).waitFor();
	await page.goBack();
	await page.locator("main.explore").waitFor();
	assert.equal(await page.getByRole("searchbox").inputValue(), "gpqa");
	assert.equal(await page.locator(".finder tbody tr").count(), 1);
	await page.getByRole("searchbox").fill("");
	await visit("Atlas", "/");
	assert.equal(await date.inputValue(), "2025-08-07");
	assert.equal(await page.locator(".finder tbody tr").count(), 16);
	await title("Language").click();
	assert((await page.locator(".languages button").count()) >= 9);
	await esc();
	await title("3D terrain").click();
	await visible(page);
	if (!mobile) {
		await title("Contours").click();
		await page.locator("canvas[aria-label=Contours]").waitFor();
		await title("Columns").click();
		await page.locator("canvas[aria-label=Columns]").waitFor();
		await title("3D terrain").click();
		await title("Share view").click();
		await previewPNG(page);
		await checkClipboard(page);
		for (const kind of ["PNG", "CSV", "JSON"]) {
			const down = page.waitForEvent("download");
			await click(kind === "PNG" ? "Download PNG" : kind);
			const blob = await readFile(await (await down).path());
			assert(blob.length > 300);
			if (kind === "PNG") {
				assert.equal(blob.readUInt32BE(0), 0x89504e47);
				const bytes = await page
					.locator("dialog .preview img")
					.evaluate(async (el) => (await (await fetch(el.src)).bytes()).toBase64());
				assert(
					blob.equals(Buffer.from(bytes, "base64")),
					"Download and preview must use the same file",
				);
			}
			if (kind === "JSON") assert.equal(JSON.parse(blob).rows.length, 16);
		}
		await esc();
		await title("Compare").click();
		await page.getByLabel("Baseline").fill("2025-05-01");
		await page.locator(".compareForm").first().locator("button").click();
		await page.getByText(/Δ 2025-05-01/).waitFor();
		await title("Compare").click();
		await page.locator("dialog select").selectOption("@OpenAI");
		await page.getByText(/Δ @OpenAI/).waitFor();
		await title("Compare").click();
		await page.getByLabel("Release ID or link").fill(pinned);
		await page.locator(".compareForm").last().locator("button").click();
		await page
			.getByText("Best by task · Δ " + new URL(pinned).searchParams.get("release").slice(0, 9))
			.waitFor();
		await title("Clear").click();
		await page.locator(".rail input").press("End");
		await choose("human");
		await title("Filters").click();
		await page.getByLabel("Reference", { exact: true }).selectOption("p90");
		await click("Apply");
		assert.equal(await count("measured"), 2);
		await choose("frontier");
		await title("Filters").click();
		await page.getByLabel("Measured only").check();
		await click("Apply");
		assert.equal(await count("estimated"), 0);
		assert.equal(await count("unknown"), 240);
		await title("Clear").click();
		await snapshot.click();
		await title("Explore").click();
		await page.getByRole("searchbox").fill("Learning objectives");
		await title("Learning objectives").click();
		await inspect.getByText("Estimated", { exact: true }).waitFor();
		await title("Add to custom map").click();
		await title("Close").click();
		await title("Switch map").click();
		await page.locator("dialog").getByText("Custom map", { exact: true }).click();
		assert.equal(await page.locator("dialog .pick").count(), 2);
		await page.locator(".pick input").first().fill("3");
		await click("Open map");
		await title("Share view").click();
		const custom = await page.locator("#permalink").inputValue();
		assert.equal(
			JSON.parse(new URL(custom).searchParams.get("collection"))["benchmarks/gpqa_diamond"],
			3,
		);
		await page.goto(custom);
		await visible(page);
		assert.equal(await count("estimated"), 1);
		assert.equal(await count("measured"), 1);
		await title("Table").click();
		await title("Switch map").click();
		const maps = await page
			.locator("dialog [data-map]")
			.evaluateAll((b) =>
				b.map((n) => [n.dataset.map, Number(n.querySelector("code").textContent)]),
			);
		await esc();
		assert.equal(maps.length, 18);
		for (const [id, n] of maps) {
			await choose(id);
			assert.equal(await page.locator(".finder tbody tr").count(), n, id);
		}
	}
	await page.close();
	console.log(mobile ? "Phone passed" : "Desktop, exports, comparisons and 18 map tables passed");
}
async function replayCheck() {
	const page = await open({ width: 1440, height: 900 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(new URL("?date=2026-12-21&step=day", url).href);
	await visible(page);
	const button = (name) => page.getByRole("button", { name, exact: true });
	const coverage = () => page.locator(".legend .estimated b").innerText();
	const terrain = () => page.locator("canvas.scene").screenshot();
	const share = async (basis) => {
		await button("Share view").click();
		await previewPNG(page);
		const link = await page.locator("#permalink").inputValue();
		assert.equal(new URL(link).searchParams.get("basis"), basis);
		await page.keyboard.press("Escape");
		return link;
	};
	const before = await terrain();
	await button("Next day").click();
	assert.equal(await page.getByLabel("Choose date").inputValue(), "2026-12-22");
	assert.equal(await coverage(), "62");
	assert(
		before.equals(await terrain()),
		"December 22 study revisions should leave replay untouched",
	);
	await page.goto(await share("timeline"));
	await visible(page);
	assert.equal(await coverage(), "62");
	await button("Snapshot").click();
	assert.equal(await coverage(), "240");
	await page.goto(await share("snapshot"));
	await visible(page);
	assert.equal(await coverage(), "240");
	await button("Compare").click();
	await page.getByLabel("Baseline").fill("2026-11-30");
	await page.locator(".compareForm").first().locator("button").click();
	assert.equal(await coverage(), "62");
	await button("Share view").click();
	const download = page.waitForEvent("download");
	await button("JSON").click();
	const { rows, meta } = JSON.parse(await readFile(await (await download).path()));
	assert.equal(meta.basis, "timeline");
	const common = rows.filter((r) => r.difference !== null);
	assert.equal(common.length, 78);
	assert.equal(common.filter((r) => r.difference > 0).length, 15);
	assert.equal(common.filter((r) => r.difference === 0).length, 63);
	for (const r of common)
		assert.deepEqual(
			r.evidence.map((s) => s.key),
			r.baselineEvidence.map((s) => s.key),
		);
	await page.close();
	console.log("Snapshot separation, date pairing and pinned replays passed");
}
try {
	await exercise(false);
	await exercise(true);
	await replayCheck();
	const may = await open({ width: 1440, height: 900 });
	await may.goto(new URL("?date=2026-05-31", url).href);
	await visible(may);
	await may.getByTitle("Filters").click();
	const plane = may.locator("dialog").getByRole("combobox", { name: "Reference plane" });
	assert.equal(await plane.inputValue(), "mean");
	assert.match(await plane.locator("option:checked").innerText(), /81\.9%/);
	await may.getByLabel("Measured only").check();
	assert.match(await plane.locator("option:checked").innerText(), /79\.4%/);
	await plane.selectOption("midpoint");
	await may.getByRole("button", { name: "Apply" }).click();
	await may.mouse.move(0, 0);
	const geometry = await may.locator("canvas.scene").screenshot();
	await may.getByTitle("Share view").click();
	await previewPNG(may);
	const pinned = await may.locator("#permalink").inputValue();
	assert.equal(new URL(pinned).searchParams.get("level"), "midpoint");
	await may.keyboard.press("Escape");
	await may.mouse.move(0, 0);
	assert(
		geometry.equals(await may.locator("canvas.scene").screenshot()),
		"Share must restore the live camera",
	);
	await may.goto(pinned);
	await visible(may);
	await may.getByTitle("Filters").click();
	assert.equal(await plane.inputValue(), "midpoint");
	await may.close();
	console.log("Scored means, pinned reference and PNG rendering passed");
	const page = await open({ width: 360, height: 812 }, true);
	for (const [locale, dir] of [
		["zh-Hans", "ltr"],
		["ar", "rtl"],
		["de", "ltr"],
	]) {
		await page.goto(new URL(locale + "/?map=employment", url).href);
		await visible(page);
		await fits(page);
		assert.equal(await page.locator("html").getAttribute("lang"), locale);
		assert.equal(await page.locator("html").getAttribute("dir"), dir);
		assert.notEqual(await page.locator("h1").innerText(), "US employment");
		await page.locator("nav .about").click();
		assert.equal(new URL(page.url()).pathname, "/" + locale + "/about");
		await page.locator(".sourceIndex").waitFor();
		await fits(page);
		await page.locator("nav .sources").click();
		await page.locator("#employment[open]").waitFor();
		await fits(page);
		if (locale === "zh-Hans") {
			await page.locator(".lang").click();
			await page.locator('.languages [lang="zh-Hant"]').click();
			await page.waitForURL(/zh-Hant\/sources/);
			await page.locator("#employment[open]").waitFor();
			assert.equal(await page.locator("h1").innerText(), "資料來源");
		}
	}
	await page.close();
	const unsupported = await browser.newPage();
	await unsupported.addInitScript(() => {
		const get = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (type, ...args) {
			return type.startsWith("webgl") ? null : get.call(this, type, ...args);
		};
		Object.defineProperty(window, "localStorage", {
			get() {
				throw new Error("disabled");
			},
		});
	});
	await unsupported.goto(url);
	await unsupported.getByText("3D is unavailable.", { exact: false }).waitFor();
	assert.equal(await unsupported.locator(".finder tbody tr").count(), 256);
	await unsupported.evaluate(() => {
		Object.defineProperty(navigator, "clipboard", { value: undefined });
		const encode = HTMLCanvasElement.prototype.toBlob;
		HTMLCanvasElement.prototype.toBlob = function (callback) {
			HTMLCanvasElement.prototype.toBlob = encode;
			callback(null);
		};
	});
	await unsupported.getByTitle("Share view").click();
	await unsupported.getByRole("button", { name: "Try again" }).click();
	await previewPNG(unsupported);
	await unsupported.getByRole("button", { name: "Copy PNG" }).click();
	await unsupported
		.getByRole("alert")
		.filter({ hasText: /clipboard/ })
		.waitFor();
	assert(await unsupported.getByRole("button", { name: "Download PNG" }).isEnabled());
	await unsupported.close();
	console.log("Language routes, RTL and WebGL fallback passed");
	assert.deepEqual(failures, []);
} finally {
	await browser.close();
	await server?.close();
}
