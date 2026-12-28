import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const server = process.env.SITE ? null : await preview({ preview: { host: "127.0.0.1", port: 0 } });
const root = process.env.SITE || server.resolvedUrls.local[0];
const browser = await chromium.launch();
const locales = JSON.parse(await readFile("data/translation/languages.json", "utf8"));
const failures = [];
try {
	const context = await browser.newContext({
		viewport: { width: 390, height: 844 },
		isMobile: true,
	});
	const queue = [...locales];
	async function run() {
		const p = await context.newPage();
		p.on("pageerror", (err) => failures.push([p.url(), err.message]));
		p.on("response", (r) => {
			if (r.status() >= 400) failures.push([r.url(), r.status()]);
		});
		for (let next; (next = queue.shift()); ) {
			const { locale, dir } = next;
			const ui = JSON.parse(await readFile("src/messages/" + locale + ".json", "utf8"));
			const labels =
				locale === "en"
					? {}
					: JSON.parse(await readFile("public/languages/" + locale + ".json", "utf8"));
			try {
				await p.goto(new URL(locale + "/?map=employment&mode=table", root).href);
				await p.locator("h1 button").waitFor();
				const current = await p.evaluate(() => ({
					language: document.documentElement.lang,
					direction: document.documentElement.dir,
					share: document.querySelector(".share").title,
					header: document.querySelector("h1 button span").textContent,
					fits: document.documentElement.scrollWidth <= innerWidth,
				}));
				assert.deepEqual(current, {
					language: locale,
					direction: dir,
					share: ui.share,
					header: labels["US employment"] ?? "US employment",
					fits: true,
				});
			} catch (e) {
				failures.push([locale, e.message]);
			}
		}
	}
	await Promise.all(Array.from({ length: 3 }, run));
	assert.deepEqual(failures, []);
	console.log(locales.length + " locale routes, control translations and map catalogs passed");
} finally {
	await browser.close();
	await server?.close();
}
