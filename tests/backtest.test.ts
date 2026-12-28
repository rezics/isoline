import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

const modulePath = "../scripts/backtest.mjs";
const { predict } = await import(modulePath);

const row = (code: number, skill: number, score: number) => ({
	key: "onet/" + code.toString().padStart(3, "0"),
	profile: [skill, ...Array(16).fill(3)],
	event: { date: "2026-12-22", model: "test", ref: String(code), score, n: 3 },
});

it("holds out the job for both the skill prediction and baselines", () => {
	const neighbors = Array.from({ length: 10 }, (_, i) => row(i, 2, 0.25));
	const farther = row(10, 4, 1);
	const target = row(11, 1, 0);
	const all = [...neighbors, farther, target];
	const a = predict(target, all);
	expect(a.neighbors).toEqual(neighbors.map((r) => r.key));
	expect(a.score).toBe(0.25);
	expect(a.median).toBe(0.25);
	expect(a.baseline).toBeCloseTo(3.5 / 11);
	target.event.score = 1;
	expect(predict(target, all.reverse())).toEqual(a);
});

it("breaks equal-distance ties by ID and abstains with too few neighbors", () => {
	const jobs = Array.from({ length: 12 }, (_, i) => row(i, 3, i === 0 ? 1 : 0));
	const target = jobs[0]!;
	const estimate = predict(target, [...jobs].reverse());
	expect(estimate.neighbors).toEqual(jobs.slice(1, 11).map((r) => r.key));
	expect(estimate.score).toBe(0);
	expect(predict(target, jobs.slice(0, 10))).toBeNull();
});

it("reports complete repeated holdouts separately for the two difficulty levels", () => {
	const { ok, results } = JSON.parse(
		execFileSync(process.execPath, ["scripts/backtest.mjs"], { encoding: "utf8" }),
	);
	expect(ok).toBe(true);
	expect(results).toMatchObject([
		{ map: "onet", mae: 0.232523, baselineMae: 0.271056, medianBaselineMae: 0.272822 },
		{ map: "demanding", mae: 0.159111, baselineMae: 0.166373, medianBaselineMae: 0.143634 },
	]);
	for (const result of results) {
		expect(result.observed).toBe(806);
		expect(result.excluded + result.count).toBe(result.observed);
		expect(result.count).toBe(619);
		expect(result.coverage).toBeCloseTo(619 / 806, 6);
		expect(result.atLeastFiveAssignments.count).toBe(334);
	}
});
