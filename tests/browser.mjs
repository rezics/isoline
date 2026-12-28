import { strict as assert } from "node:assert";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const failures = [];
try {
	for (const mobile of [false, true]) {
		const page = await browser.newPage({
			viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
			isMobile: mobile,
			hasTouch: mobile,
			permissions: ["clipboard-read", "clipboard-write"],
		});
		page.setDefaultTimeout(8000);
		page.on("pageerror", (error) => failures.push(error.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") failures.push(msg.text());
		});
		await page.goto(url);
		await page.waitForFunction(() => document.querySelector("canvas.scene")?.width > 300);
		const button = (title) => page.getByTitle(title, { exact: true });
		const click = async (name) => page.getByRole("button", { name, exact: true }).click();
		assert.equal(
			await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			true,
		);
		const spacing = page.getByRole("slider", { name: "图层间距" });
		const geometry = async () => page.locator("canvas.scene").screenshot();
		const defaultLayers = await geometry();
		await spacing.press("End");
		assert.equal(await spacing.inputValue(), "3");
		assert(!defaultLayers.equals(await geometry()), "Separating layers should move the surface");
		await spacing.press("Home");
		assert.equal(await spacing.inputValue(), "0.2");
		assert(!defaultLayers.equals(await geometry()), "Closing the gap should move the surface");
		await button("恢复默认间距").click();
		assert.equal(await spacing.inputValue(), "1");
		await click("单看底图");
		assert(await spacing.isDisabled());
		await page.locator("canvas.scene").click();
		await page.locator(".inspector").waitFor();
		await button("关闭详情").click();
		await click("显示曲面");
		if (!mobile) {
			const center = { x: 215, y: 225, width: 940, height: 410 };
			const capture = async () => {
				await page.mouse.move(24, 28);
				return page.screenshot({ clip: center, animations: "disabled" });
			};
			const home = await capture();
			await page.mouse.move(700, 400);
			await page.mouse.down();
			await page.mouse.move(815, 458, { steps: 6 });
			await page.mouse.up();
			assert(!home.equals(await capture()), "Dragging should rotate the mesh");
			await button("复位视角").click();
			assert(home.equals(await capture()), "Reset should restore the original camera");
		}
		await button("人类基准面").click();
		assert.equal(await button("人类基准面").getAttribute("aria-pressed"), "false");
		await button("放大").click();
		await button("复位视角").click();
		await page.locator("canvas.scene").click();
		await page.locator(".inspector").waitFor();
		await button("关闭详情").click();
		await button("播放").click();
		await page.waitForFunction(
			() => document.querySelector('input[aria-label="时间轴"]').value === "1",
		);
		await button("暂停").click();
		await click("日");
		const date = page.getByLabel("选择日期");
		await date.fill("2025-08-07");
		await button("后一天").click();
		assert.equal(await date.inputValue(), "2025-08-08");
		await click("实测峰值");
		await button("平面视图").click();
		await page.getByText("GPQA Diamond", { exact: false }).click();
		const selected = page.locator(".inspector");
		await selected.getByText(/2025-08-07 UTC/).waitFor();
		await button("上个纪录日").click();
		assert.equal(await date.inputValue(), "2025-08-07");
		await button("分享视图").click();
		const pinned = await page.evaluate(() => navigator.clipboard.readText());
		assert.match(pinned, /release=[0-9a-f]{64}/);
		await page.goto(pinned);
		await selected.getByText("GPQA Diamond", { exact: true }).waitFor();
		assert.equal(await date.inputValue(), "2025-08-07");
		await button("关闭详情").click();
		await button("数据来源").click();
		await page.getByText("P90", { exact: true }).click();
		await page.getByText(/与基准持平/).waitFor();
		await page.getByText(/正确率第 75 百分位/).waitFor();
		await button("关闭").click();
		await button("方法说明").click();
		await page.getByText("实测峰值怎么算？").waitFor();
		await page.keyboard.press("Escape");
		await button("三维视图").click();
		await page.waitForFunction(() => document.querySelector("canvas.scene")?.width > 300);
		await page.close();
		console.log(mobile ? "Phone passed" : "Desktop passed");
	}
	assert.deepEqual(failures, []);
} finally {
	await browser.close();
	await server.close();
}
