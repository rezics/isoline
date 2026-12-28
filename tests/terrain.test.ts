import { expect, it } from "vitest";
import { asOf, calendar, validDay, type Peak } from "../src/data";
import { formatValue, surface, TASKS } from "../src/terrain";

it("uses UTC month ends and the last observed day", () => {
	expect(calendar("2024-01-29", "2024-03-02", true)).toEqual([
		"2024-01-31",
		"2024-02-29",
		"2024-03-02",
	]);
	expect(calendar("2025-03-08", "2025-03-10", false)).toEqual([
		"2025-03-08",
		"2025-03-09",
		"2025-03-10",
	]);
	expect(validDay("2025-02-29")).toBe(false);
});
it("keeps the last known peak, including a zero", () => {
	const run = {
		series: "abc",
		id: "a",
		model: "example",
		started: "2026-03-01T00:00:00.000Z",
		score: 0,
	};
	const peaks: Peak[] = [
		run,
		{ ...run, id: "b", started: "2026-03-15T08:00:00.000Z", score: 0.25 },
		{ ...run, id: "c", started: "2026-03-15T23:59:59.900Z", score: 0.28 },
	];
	expect(asOf(peaks, "2026-02-28")).toBeUndefined();
	expect(asOf(peaks, "2026-03-14")?.score).toBe(0);
	expect(asOf(peaks, "2026-03-15")?.id).toBe("c");
	expect(formatValue(null, true)).not.toEqual(formatValue(0, true));
});
it("leaves task positions fixed as the demonstration changes", () => {
	expect(new Set(TASKS).size).toBe(100);
	expect(surface(0.15, 0.15, 1)).toBeGreaterThan(surface(0.15, 0.15, 0));
	expect(TASKS[11]).toBe("数学推理");
});
