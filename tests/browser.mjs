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
	const offset = page.getByRole("slider", { name: "Horizontal offset" });
	assert.equal(await offset.inputValue(), "0");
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
	await offset.press("Home");
	assert.equal(await offset.inputValue(), "-110");
	assert.equal(await gap.inputValue(), "0.2");
	if (!mobile) {
		await page.locator(".share").click();
		await previewPNG(page);
		const link = new URL(await page.locator("#permalink").inputValue());
		assert.equal(link.searchParams.get("offset"), "-110");
		assert.equal(link.searchParams.get("gap"), "0.2");
		await esc();
	}
	const left = await geometry();
	await offset.press("End");
	assert.equal(await offset.inputValue(), "110");
	assert(
		!left.equals(await geometry()),
		"The opposite offset should move the relief across the base",
	);
	await title("Reset layer gap").click();
	assert.equal(await gap.inputValue(), "1");
	assert.equal(await offset.inputValue(), "110");
	await click("Base only");
	assert(await gap.isDisabled());
	assert(await offset.isDisabled());
	await canvas.click();
	await inspect.waitFor();
	await title("Close").click();
	await click("Show surface");
	assert.equal(await offset.inputValue(), "110");
	await title("Reset horizontal offset").click();
	assert.equal(await offset.inputValue(), "0");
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
	await page.waitForFunction(() =>
		document.querySelector(".rail.flowing")?.style.getPropertyValue("--played"),
	);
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
	assert.equal(await page.locator("main details").count(), 19);
	assert.equal(await page.locator("details[open]").getAttribute("id"), "benchmarks");
	await visit("About", "/about");
	await page.getByRole("heading", { name: "About ISOLINE" }).waitFor();
	const listings = page.locator(".sourceIndex li");
	assert.equal(await listings.count(), 19);
	assert.equal(await listings.locator('a[href^="https://"]').count(), 19);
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
		await title("3D blocks").click();
		await page.locator('canvas[aria-label="3D blocks"]').waitFor();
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
		const expanded =
			(await page.locator(".referenceSelect").count()) > 0 &&
			(await page.locator(".referenceSelect").inputValue()) === "mean";
		if (expanded) {
			assert.equal(await count("measured"), 180);
			assert.equal(await count("unknown"), 1);
			await title("Table").click();
			const geography = page
				.locator("tr")
				.filter({ has: page.getByTitle("Geography", { exact: true }) });
			for (const value of ["91%", "61.87%", "+29.13 pp"])
				await geography.getByText(value, { exact: true }).waitFor();
			await geography.getByRole("button").click();
			await inspect.locator(".scorePair").getByText("61.87%").waitFor();
			assert(
				await inspect
					.locator(".scoreBar i")
					.first()
					.evaluate((bar) => bar.clientWidth > 20),
			);
			await title("Close").click();
			await title("3D terrain").click();
			await visible(page);
		}
		await title("Filters").click();
		await page.getByLabel("Reference", { exact: true }).selectOption("p90");
		await click("Apply");
		assert.equal(await count("measured"), expanded ? 17 : 2);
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
		assert.equal(maps.length, 19);
		for (const [id, n] of maps) {
			await choose(id);
			assert.equal(await page.locator(".finder tbody tr").count(), n, id);
		}
	}
	await page.close();
	console.log(mobile ? "Phone passed" : "Desktop, exports, comparisons and 19 map tables passed");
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
async function blocksCheck() {
	const page = await open({ width: 1440, height: 900 });
	const play = page.locator(".play");
	const style = page.locator(".playStyle select");
	const date = page.getByLabel("Choose date");
	const credit = page.locator(".legend .measured b");
	const load = async (query) => {
		await page.goto(new URL(query, url).href);
		await play.waitFor();
	};
	await load("?map=human&step=day");
	const expanded =
		(await page.locator(".referenceSelect").count()) &&
		(await page.locator(".referenceSelect").inputValue()) === "mean";
	if (expanded) {
		await visible(page);
		assert.equal(await page.locator("canvas.scene").getAttribute("aria-label"), "3D blocks");
		assert.equal(await style.inputValue(), "smooth");
		assert.equal(await page.locator(".tick.event").count(), 27);
		await page.locator(".trendButton").click();
		assert.deepEqual(await page.locator(".trendHead bdi").allTextContents(), ["150", "85", "65"]);
		const archive = page.getByRole("checkbox", { name: /BIG-bench/ });
		await archive.uncheck();
		assert.deepEqual(await page.locator(".trendHead bdi").allTextContents(), ["25", "15", "10"]);
		assert.equal(await page.locator(".trendGroup").count(), 4);
		await page.locator(".trendTask").filter({ hasText: "GPQA Diamond" }).click();
		const reports = page.locator(".reportSeries");
		assert.equal(await reports.locator(".reportPlot circle").count(), 127);
		assert.ok((await reports.locator(".reportPlot").boundingBox()).height > 75);
		assert.equal(await reports.locator(".reportPoint").count(), 4);
		await reports.getByText(/Show all/).click();
		assert.equal(await reports.locator(".reportPoint").count(), 127);
		await page.getByTitle("Close").click();
		await page.locator(".trendButton").click();
		const desktop = page.locator(".trendGroup").filter({ hasText: "Desktop applications" });
		await desktop.locator("[aria-expanded]").click();
		await desktop.locator(".trendTask").filter({ hasText: "VS Code" }).click();
		assert.equal(await reports.locator(".reportPoint").count(), 3);
		assert.match(await reports.innerText(), /21.74 pp/);
		await reports.getByText("2024-04-11").click();
		assert.equal(await date.inputValue(), "2024-04-11");
		assert.equal(await reports.count(), 0);
		await page.getByTitle("Close").click();
		await page.locator(".rail input").press("End");
		await page.getByTitle("Top view").click();
		assert.equal(await page.getByTitle("Top view").getAttribute("aria-pressed"), "true");
		await page.getByTitle("Top view").click();
		await page.getByLabel("Playback speed").selectOption("0.5");
		await play.click();
		// Pause on a calendar day inside the first interval. Neither the inspector
		// nor the exported file should contain an interpolated measurement.
		await page.waitForFunction(
			() =>
				document.querySelector(".date span").innerText > "2022.07.01" &&
				document.querySelector(".rail.flowing")?.style.getPropertyValue("--played"),
		);
		await play.click();
		const stopped = await date.inputValue();
		assert(stopped > "2022-06-15" && stopped < "2023-11-20");
		assert.equal(await page.locator(".date span").innerText(), stopped.replaceAll("-", "."));
		assert.equal(await credit.innerText(), "129");
		await page.getByTitle("Share view").click();
		await previewPNG(page);
		const link = new URL(await page.locator("#permalink").inputValue());
		assert.equal(link.searchParams.get("date"), stopped);
		assert.equal(link.searchParams.get("playback"), "smooth");
		const download = page.waitForEvent("download");
		await page.getByRole("button", { name: "JSON", exact: true }).click();
		const { meta, rows } = JSON.parse(await readFile(await (await download).path()));
		assert.equal(meta.date, stopped);
		assert.equal(rows.filter((r) => r.score !== null).length, 129);
		assert(rows.every((r) => !r.observed || r.observed <= stopped));
		await page.keyboard.press("Escape");
		await page.locator(".rail input").press("End");
		await style.selectOption("records");
		await page.getByLabel("Playback speed").selectOption("4");
		const dates = await page.evaluate(
			() =>
				new Promise((resolve, reject) => {
					const play = document.querySelector(".play");
					const timeout = setTimeout(() => reject(new Error("Playback did not stop")), 15000);
					const seen = new Set();
					const observer = new MutationObserver(() => {
						const text = document.querySelector(".date span").innerText;
						seen.add(text);
						if (play.title === "Play") {
							observer.disconnect();
							clearTimeout(timeout);
							resolve([...seen]);
						}
					});
					observer.observe(document.querySelector(".timeline"), {
						subtree: true,
						attributes: true,
						characterData: true,
						childList: true,
					});
					play.click();
				}),
		);
		assert.deepEqual(dates, [
			"2022.06.06",
			"2022.06.15",
			"2023.11.20",
			"2024.03.04",
			"2024.04.11",
			"2024.04.18",
			"2024.05.30",
			"2024.06.20",
			"2024.07.03",
			"2024.09.12",
			"2024.10.10",
			"2025.03.31",
			"2025.05.31",
			"2025.06.05",
			"2025.07.31",
			"2025.08.07",
			"2025.10.29",
			"2025.11.13",
			"2025.11.19",
			"2026.02.20",
			"2026.03.20",
			"2026.06.30",
			"2026.08.14",
			"2026.08.30",
			"2026.09.30",
			"2026.10.13",
			"2026.10.27",
		]);
		assert.equal(await credit.innerText(), "180");
		await load("?map=human&date=2022-06-05&step=day");
		assert.equal(await page.locator("canvas.scene").count(), 0);
		assert.equal(await date.inputValue(), "2022-06-05");
		await load("?map=human&system=missing");
		assert.equal(await style.inputValue(), "records");
		assert(await play.isDisabled());
		assert.equal(await page.locator("canvas.scene").count(), 0);
		await page.getByTitle("Share view").click();
		await previewPNG(page);
	}
	// An explicit pre-study link has no map to draw. Playback goes to the
	// only observation immediately and stops without stepping through empty days.
	await load("?map=onet&mode=columns&playback=smooth&date=2026-12-21&step=day");
	assert.equal(await page.locator("canvas.scene").count(), 0);
	assert.equal(await page.locator(".tick.event").count(), 1);
	assert.equal(await date.getAttribute("min"), "2026-12-22");
	await play.click();
	await visible(page);
	await page.getByTitle("Play", { exact: true }).waitFor();
	assert.equal(await date.inputValue(), "2026-12-22");
	await page.close();
	console.log("3D blocks, interpolated playback, record dates, empty states and exports passed");
}
async function terrainMotionCheck() {
	const page = await open({ width: 1280, height: 810 });
	const origin = Date.parse("2026-12-29T12:00:00Z");
	await page.clock.install({ time: new Date(origin) });
	await page.goto(new URL("?map=human&mode=terrain&playback=smooth&step=day", url).href);
	await visible(page);
	if (!(await page.locator(".referenceSelect").count())) {
		await page.close();
		return;
	}
	await page.clock.pauseAt(new Date(origin + 60000));
	await page.clock.fastForward(2100);
	const image = async (from = 0, to = 1, left = 0.06, right = 0.94) => {
		const { x, y, width, height } = await page.locator("canvas.scene").boundingBox();
		return page.screenshot({
			clip: {
				x: x + width * left,
				y: y + height * from,
				width: width * (right - left),
				height: height * (to - from),
			},
		});
	};
	const click = (selector) => page.locator(selector).evaluate((b) => b.click());
	const advance = async (n) => {
		for (let i = 0; i < n; i++) await page.clock.fastForward(90);
	};
	const day = page.locator(".date input");
	const count = page.locator(".legend .measured b");
	const final = await image();
	await click(".baseSwitch");
	const base = await image();
	assert(!base.equals(final), "The base should show the 3D blocks on their own");
	const top = page.locator(".tools button").first();
	assert.equal(await top.getAttribute("aria-pressed"), "false");
	await top.evaluate((button) => button.click());
	assert.equal(await top.getAttribute("aria-pressed"), "true");
	assert(!(await image()).equals(base), "The base should have an independent top view");
	await top.evaluate((button) => button.click());
	assert((await image()).equals(base), "The same block camera must be restored");
	await click(".baseSwitch");
	assert((await image()).equals(final), "Switching layers should restore the terrain");
	// The same base must survive a mode switch, including an orbit and a zoom.
	const blocks = '.modes button[title="3D blocks"]';
	const terrain = '.modes button[title="3D terrain"]';
	await click(blocks);
	assert((await image()).equals(base), "Standalone and isolated blocks must be identical");
	await page.mouse.move(540, 400);
	await page.mouse.down();
	await page.mouse.move(625, 440, { steps: 5 });
	await page.mouse.up();
	await page.mouse.move(2, 2);
	await click('.tools button[title="Zoom in"]');
	const changed = await image();
	assert(!changed.equals(base));
	await click(terrain);
	await advance(23);
	await click(".baseSwitch");
	assert((await image()).equals(changed), "Switching the surface must retain the camera");
	await click('.tools button[title="Reset camera"]');
	await click(blocks);
	await click(terrain);
	const roof = () => image(0.06, 0.44, 0.16, 0.84);
	const floor = () => image(0.6, 0.96, 0.16, 0.84);
	await advance(2);
	const emptySky = await roof();
	const deck = await floor();
	await advance(1);
	assert((await roof()).equals(emptySky), "The upper layer should wait for the base");
	assert((await floor()).equals(deck), "Switching to terrain must not replay the lower layer");
	await advance(10);
	const forming = await roof();
	assert(!forming.equals(emptySky), "The relief must open above the base");
	await advance(9);
	assert(!(await roof()).equals(forming), "Peaks and valleys must form");
	await click(".play");
	await advance(1);
	assert.equal(await day.inputValue(), "2022-06-06");
	const first = await floor();
	const initial = await roof();
	await advance(4);
	assert(
		!(await floor()).equals(first) && !(await roof()).equals(initial),
		"Existing scores must interpolate on both layers",
	);
	assert.equal(await count.innerText(), "129");
	const moving = await image();
	const offset = page.getByRole("slider", { name: "Horizontal offset" });
	await offset.press("ArrowLeft");
	assert(!(await image()).equals(moving), "Offset should update during playback");
	await click(".offsetValue");
	assert((await image()).equals(moving), "Realigning must preserve the current interpolation");
	await advance(3);
	assert.equal(await day.inputValue(), "2022-06-15");
	const gap = await floor();
	const empty = await roof();
	await advance(18);
	assert.equal(await count.innerText(), "129");
	assert((await floor()).equals(gap), "No blocks may appear ahead of their first record");
	assert((await roof()).equals(empty), "No future terrain should be visible");
	await advance(2);
	assert.equal(await day.inputValue(), "2023-11-20");
	assert.equal(await count.innerText(), "130");
	await advance(15);
	assert.equal(await day.inputValue(), "2024-03-04");
	await advance(8);
	const holes = await floor();
	const sky = await roof();
	await advance(2);
	assert.equal(await day.inputValue(), "2024-04-11");
	assert.equal(await count.innerText(), "140");
	await advance(2);
	const infill = await floor();
	assert(!infill.equals(holes), "Only the new batch fills the empty area");
	assert(!(await roof()).equals(sky), "New terrain should join at the same record");
	await advance(1);
	assert(!(await floor()).equals(infill), "The change must be continuous");
	await click(".play");
	const paused = await image();
	const stopped = await day.inputValue();
	await advance(3);
	assert((await image()).equals(paused), "Pausing must remove the partial surface");
	await page.locator(".playStyle select").selectOption("records");
	await click(".play");
	await advance(2);
	assert.equal(await day.inputValue(), "2024-04-11");
	assert(stopped >= "2024-04-11" && stopped < "2024-04-18");
	assert(
		(await image()).equals(paused),
		"Record playback should use the same observed geometry as pause",
	);
	await advance(5);
	assert((await image()).equals(paused), "No synthetic terrain between record dates");
	await advance(4);
	assert.equal(await day.inputValue(), "2024-04-18");
	assert.equal(await count.innerText(), "153");
	assert(!(await image()).equals(paused));
	await page.close();
	console.log("Gap filling, relief formation, top view, pause and record playback passed");
}
async function professionsCheck(mobile) {
	const p = await open(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, mobile);
	await p.goto(new URL("zh-Hans/?map=professions&milestones=1", url).href);
	await visible(p);
	await p.locator(".leadTotals").waitFor();
	assert.deepEqual(await p.locator(".leadTotals bdi").allTextContents(), ["4", "24", "6", "44"]);
	await fits(p);
	const audience = p.locator(".leadToolbar select").first();
	await audience.selectOption("elite");
	assert.equal(await p.locator(".leadRow").count(), 9);
	assert.equal(await p.locator("[data-task=geometry-30]").count(), 0);
	assert.match(await p.locator("[data-task=chief] .leadDate").innerText(), /^2019-05$/);
	await audience.selectOption("work");
	await p.locator(".leadToolbar input").fill("几何");
	await p.locator("[data-task=geometry-30]").click();
	await p.locator(".leadJump").first().waitFor();
	assert.match(await p.locator(".leadDetail").innerText(), /25 \/ 30[\s\S]*27 \/ 30/);
	await p.locator(".leadJump").first().click();
	assert.equal(await p.locator(".date input").inputValue(), "2024-01-17");
	assert.doesNotMatch(await p.locator(".leadDetail").innerText(), /2024-04-09/);
	await p.goto(new URL("zh-Hans/?map=professions&task=mclass-panel", url).href);
	await p.locator(".leadDetail").waitFor();
	assert.match(
		await p.locator(".leadDetail").innerText(),
		/136 \/ 157[\s\S]*2021-09-01[\s\S]*157 \/ 157/,
	);
	assert.doesNotMatch(await p.locator(".leadDetail").innerText(), /78\.5/);
	await p.goto(new URL("zh-Hans/?map=professions&task=mit", url).href);
	await p.locator(".alternateRef").click();
	assert.match(await p.locator(".inspector .value").innerText(), /-4\.35/);
	await fits(p);
	await p.close();
}
try {
	await professionsCheck(false);
	await professionsCheck(true);
	console.log("Opponent levels, evidence dates and sample best passed");
	await exercise(false);
	await exercise(true);
	await replayCheck();
	await blocksCheck();
	await terrainMotionCheck();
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
