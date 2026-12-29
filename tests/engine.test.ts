import { batches, changes, progress } from "../src/trends";
import { expect, it } from "vitest";
import { recordDates } from "../src/replay";
import {
	customMap,
	database,
	history,
	records,
	report,
	resolve,
	trace,
	type AtlasMap,
	type MapCell,
	type Query,
} from "../src/engine";
import { evidenceRows, inventory, present, referencePlane } from "../src/presentation";
import type { Text } from "../src/i18n";
import english from "../src/messages/en.json";

const text: Text = {
	t: english,
	locale: "en",
	number: String,
	pct: (n) => n * 100 + "%",
	label: (s) => s,
};
const q: Query = { date: "2025-01-04", system: "", strict: false, family: "raw" };
const event = (score: number, date = "2025-01-01", model = "GPT-A") => ({
	score,
	date,
	model,
	ref: model + score,
});
function map(id: string, cells: Partial<MapCell>[]): AtlasMap {
	return {
		id,
		name: id,
		source: "",
		credit: "",
		about: "",
		metric: "accuracy",
		cells: cells.map((cell, i) => ({
			id: String(i),
			label: id + i,
			group: "G",
			y: 0,
			x: i / cells.length,
			w: 1 / cells.length,
			h: 1,
			...cell,
		})),
	};
}
const exams = map("exams", [
	{
		events: [
			event(0.8, "2025-01-04", "Gemini"),
			event(0),
			event(0.6, "2025-01-02"),
			event(0.6, "2025-01-03"),
		],
		human: { mean: 0.4, p50: 0.3 },
	},
	{ events: [event(0.2)], human: { mean: 0 } },
	{ events: [event(0.99, "2025-01-10")] },
	{ events: [{ ...event(0.98), estimated: true }, event(0.6, "2025-01-03")] },
	{ events: [{ ...event(0.9), estimated: true }] },
]);
const measure = map("tasks", [{ events: [event(0.3)] }]);
const proxies = map("proxy", [
	{ links: ["exams/0", "exams/1", "tasks/0", "exams/2", "proxy/1", "exams/4"] },
	{ links: ["exams/0", "proxy/0"] },
	{ direct: "exams/0" },
	{ links: ["exams/4"] },
	{ links: [] },
]);
const db = database([exams, measure, proxies], []);
const get = (path: string, overrides: Partial<Query> = {}) =>
	resolve(db, db.get(path)!, { ...q, ...overrides });
it("keeps one-off studies in the full snapshot without turning their arrival into a trend", () => {
	const board = map("frontier", [
		{ links: ["subjects/0", "onet/0", "livebench/0"] },
		{ links: ["demanding/0", "gdpval/0"] },
		{ direct: "subjects/0" },
		{ links: ["new-study/0"] },
	]);
	const sources = ["onet", "demanding", "gdpval", "livebench", "new-study"].map((id) =>
		map(id, [{ events: [event(0, "2025-01-03")] }]),
	);
	const index = database([board, map("subjects", [{ events: [event(0.9)] }]), ...sources], []);
	const replay = { ...q, timeline: true };
	expect(recordDates(board, index, replay)).toEqual(["2025-01-01"]);
	const before = present(board, index, { ...replay, date: "2025-01-02" }, text);
	const after = present(board, index, replay, text);
	expect(after.map((c) => c.result)).toEqual(before.map((c) => c.result));
	expect(after.map((c) => c.value)).toEqual([0.9, null, 0.9, null]);
	expect(evidenceRows(index, board, true).map((r) => r.path)).toEqual(["subjects/0"]);
	expect(history(index, index.get("frontier/0")!, replay).map((p) => p.date)).toEqual([
		"2025-01-01",
	]);
	const full = present(board, index, q, text);
	expect(full[0]!.value).toBeCloseTo(0.3);
	expect(full[1]!.value).toBe(0);
	expect(full[3]!.value).toBe(0);
	expect(resolve(index, index.get("onet/0")!, replay).score).toBe(0);
	expect(report(board, index, { ...replay, strict: true }).counts).toEqual({
		measured: 1,
		estimated: 0,
		unknown: 3,
	});
});
it("pairs the same source cells when comparing estimated scores across dates", () => {
	const board = map("frontier", [{ links: ["subjects/0", "subjects/1", "engineering/0"] }]);
	const index = database(
		[
			board,
			map("subjects", [
				{ events: [event(0.5), event(0.7, "2025-01-02")] },
				{ events: [event(0, "2025-01-03")] },
			]),
			map("engineering", [{ events: [event(0, "2025-01-04")] }]),
		],
		[],
	);
	const replay = { ...q, timeline: true };
	const then = { ...replay, date: "2025-01-01" };
	const [change] = present(board, index, replay, text, { db: index, query: then });
	expect(change!.change).toBeCloseTo(0.2);
	expect(change!.result.samples.map((s) => s.key)).toEqual(["subjects/0"]);
	expect(change!.previous!.samples.map((s) => s.key)).toEqual(["subjects/0"]);
	expect(present(board, index, then, text, { db: index, query: replay })[0]!.change).toBeCloseTo(
		-0.2,
	);
	expect(present(board, index, replay, text)[0]!.value).toBeCloseTo(0.175);
});
it("uses each scored cell once for the raw reference and keeps parity in comparisons", () => {
	const cells = [
		{ status: "measured", w: 0.6, h: 1, value: 0 },
		{ status: "estimated", w: 0.1, h: 1, value: 0.8 },
		{ status: "unknown", w: 0.3, h: 1, value: null },
	] as const;
	const { cellMean } = inventory(cells);
	expect(cellMean).toBe(0.4);
	expect(referencePlane(cellMean, "raw", false, false, text)).toEqual({
		reference: 0.4,
		referenceLabel: "Mean · 40%",
	});
	expect(referencePlane(cellMean, "raw", false, true, text)).toEqual({
		reference: 0.5,
		referenceLabel: "Scale midpoint · 50%",
	});
	for (const family of ["mean", "p50", "p90", "ratio"] as const) {
		expect(referencePlane(cellMean, family, false, false, text).reference).toBe(0.5);
		expect(referencePlane(cellMean, family, true, false, text).reference).toBe(0);
	}
	expect(referencePlane(0, "raw", false, false, text).reference).toBe(0);
	expect(inventory([cells[2]]).cellMean).toBeNull();
	expect(referencePlane(null, "raw", false, false, text).reference).toBeNull();
});
it("sorts records, excludes the future and keeps a measured zero", () => {
	expect(get("exams/0", { date: "2024-12-31" }).score).toBeNull();
	expect(get("exams/0", { date: "2025-01-01" }).score).toBe(0);
	expect(get("exams/0", { system: "@OpenAI" }).score).toBe(0.6);
	expect(get("exams/0", { system: "Gemini" }).score).toBe(0.8);
	expect(get("exams/0", { system: "@Anthropic" }).score).toBeNull();
	expect(records(db.get("exams/0")!.cell, "").map((e) => e.score)).toEqual([0, 0.6, 0.8]);
	expect(records(db.get("exams/0")!.cell, "GPT-A").map((e) => e.score)).toEqual([0, 0.6]);
});
it("deduplicates contributing cells, averages once per map and ignores estimates as donors", () => {
	expect(trace(db, proxies.cells[0]!).map((r) => r.path)).toEqual([
		"exams/0",
		"exams/1",
		"tasks/0",
		"exams/2",
		"exams/4",
	]);
	const value = get("proxy/0");
	expect(value.score).toBeCloseTo(0.4);
	expect(value.range).toEqual([0.2, 0.8]);
	expect(value.date).toBe("2025-01-04");
	expect(value.samples).toHaveLength(3);
	expect(value.status).toBe("estimated");
	expect(get("proxy/3").status).toBe("unknown");
	expect(get("proxy/4").status).toBe("unknown");
	expect(get("proxy/0", { strict: true }).status).toBe("unknown");
	expect(get("proxy/2", { strict: true })).toEqual(get("exams/0"));
	expect(get("exams/3").score).toBe(0.6);
	expect(get("exams/4", { strict: true }).score).toBeNull();
});
it("permits only documented comparisons for the corresponding population", () => {
	expect(get("proxy/2", { family: "ratio" }).score).toBe(2);
	expect(get("exams/1", { family: "ratio" }).score).toBeNull();
	expect(get("exams/0", { family: "p90" }).score).toBeNull();
	expect(get("proxy/2", { family: "p50" }).score).toBeCloseTo(0.5);
	expect(get("proxy/0", { family: "mean" }).score).toBeNull();
});
it("makes custom weights visible in area and export without changing scores", () => {
	const m = customMap(db, { "exams/0": 3, "proxy/0": 1, "tasks/0": -1, "missing/0": 5 });
	const rows = present(m, db, q, text);
	expect(rows.map((c) => c.weight)).toEqual([3, 1]);
	expect(rows[0]?.result.score).toBe(0.8);
	expect(inventory(rows).area).toEqual({ measured: 0.75, estimated: 0.25, unknown: 0 });
	expect(report(proxies, db, q).counts).toEqual({ measured: 1, estimated: 2, unknown: 2 });
});
it("leaves unmatched comparisons empty and marks estimates on either side", () => {
	const prev = database([map("exams", [{ events: [{ ...event(0.9), estimated: true }] }])], []);
	const items = present(exams, db, q, text, { db: prev, query: q });
	expect(items[0]?.change).toBeCloseTo(-0.1);
	expect(items[0]?.status).toBe("estimated");
	expect(items[1]?.value).toBeNull();
	expect(items[1]?.display).toBe("—");
	expect(items[1]?.status).toBe("unknown");
});
it("keeps pin-specific runs separate when rebuilding the same map", () => {
	const m = map("benchmarks", [{}]);
	const record = { id: "r", started: "2025-01-01T00:00:00Z", series: "0", model: "x", score: 0.5 };
	const original = database([m], [record]);
	const correction = database([m], [{ ...record, score: 0.7 }]);
	expect(resolve(original, original.get("benchmarks/0")!, q).score).toBe(0.5);
	expect(resolve(correction, correction.get("benchmarks/0")!, q).score).toBe(0.7);
	expect(report(m, correction, q).counts.measured).toBe(1);
});
it("replays estimates only on eligible days, including decreases from changing coverage", () => {
	const m = map("a", [
		{ events: [event(0.8), event(0.7), event(0.85, "2025-01-02")] },
		{ events: [event(0.15, "2025-01-03")] },
		{ links: ["a/0", "a/1"] },
	]);
	const local = database([m], []);
	expect(
		history(local, local.get("a/2")!, q).map((p) => [p.date, p.score, p.contributors]),
	).toEqual([
		["2025-01-01", 0.8, 1],
		["2025-01-02", 0.85, 1],
		["2025-01-03", 0.5, 2],
	]);
	expect(history(local, local.get("a/2")!, { ...q, strict: true })).toHaveLength(0);
	expect(history(local, local.get("a/2")!, { ...q, date: "2025-01-01" })).toHaveLength(1);
});

it("plays the first eligible zero and only subsequent changes for the active selection", () => {
	const paired = { ...q, family: "mean" as const };
	expect(recordDates(exams, db, paired)).toEqual(["2025-01-01", "2025-01-02", "2025-01-04"]);
	expect(recordDates(exams, db, { ...paired, system: "Gemini" })).toEqual(["2025-01-04"]);
	expect(recordDates(exams, db, { ...paired, family: "p90" })).toEqual([]);
	expect(recordDates(exams, db, { ...q, system: "no matches" })).toEqual([]);
	expect(recordDates(proxies, db, { ...q, strict: true })).toEqual([
		"2025-01-01",
		"2025-01-02",
		"2025-01-04",
	]);
	expect(recordDates(exams, db, { ...q, strict: true })).toContain("2025-01-03");
	expect(recordDates(exams, db, { ...q, date: "2024-12-31" })).toEqual([]);
});

it("requires a common cell and includes changes on either moving side of a comparison", () => {
	const primary = { ...q, system: "GPT-A" };
	const comparison = { mode: "model" as const, system: "Gemini", date: q.date, release: "" };
	expect(recordDates(exams, db, primary, comparison)).toEqual(["2025-01-04"]);
	expect(
		recordDates(exams, db, primary, { ...comparison, mode: "date", date: "2024-12-31" }),
	).toEqual([]);
	const old = database(
		[map("exams", [{ events: [event(0.2, "2025-01-02"), event(0.4, "2025-01-03")] }])],
		[],
	);
	expect(recordDates(exams, db, primary, { ...comparison, mode: "release" }, old)).toEqual([
		"2025-01-02",
		"2025-01-03",
	]);
});

it("compares only repeated tasks, keeping lower reports, real zeroes and same-day systems distinct", () => {
	const test = map("human", [
		{
			events: [event(0.2), event(0.4), event(0.35, "2025-01-02"), event(0.8, "2025-01-04", "B")],
			human: { mean: 0.5 },
		},
		{ events: [event(0), event(0, "2025-01-03"), event(0.9, "2025-01-05")], human: { mean: 0 } },
		{ events: [event(0.6, "2025-01-04"), event(0.8, "2025-01-04")], human: { mean: 0.7 } },
		{ events: [event(0.8), event(0.95, "2025-01-04")] },
		{
			events: [event(0.2), { ...event(0.99, "2025-01-04"), estimated: true }],
			human: { mean: 0.7 },
		},
	]);
	const index = database([test], []);
	const query = { ...q, family: "mean" as const };
	const items = present(test, index, query, text);
	expect(batches(test.cells[0]!, query).map((b) => [b.event.score, b.best, b.count])).toEqual([
		[0.4, 0.4, 2],
		[0.35, 0.4, 1],
		[0.8, 0.8, 1],
	]);
	expect(changes(items, query)).toEqual({ added: 1, improved: 1, highlight: items[0] });
	const stats = progress(items, query);
	expect(stats).toMatchObject({ total: 2, improved: 1 });
	expect(stats.groups[0]).toMatchObject({ before: 0.2, after: 0.4, gain: 0.2 });
	const filtered = { ...query, system: "GPT-A" };
	expect(progress(present(test, index, filtered, text), filtered)).toMatchObject({
		total: 2,
		improved: 0,
	});
	const ratio = { ...query, family: "ratio" as const };
	expect(progress(present(test, index, ratio, text), ratio)).toMatchObject({
		total: 1,
		improved: 1,
	});
});

it("can set archive revisions aside without moving the remaining tasks or changing their weights", () => {
	const mixed = map("human", [
		{ id: "big-archive", events: [event(0), event(1, "2025-01-02")] },
		{ id: "other", events: [event(0.4), event(0.3, "2025-01-03")] },
	]);
	const index = database([mixed], []);
	const stats = progress(present(mixed, index, q, text), q);
	expect(stats).toMatchObject({ total: 2, improved: 1 });
	expect(stats.withoutArchive).toMatchObject({
		total: 1,
		improved: 0,
		groups: [{ before: 0.4, after: 0.4, tasks: [{ index: 1 }] }],
	});
});

it("pools the same measured series in this release, preserving its source, date and filters", () => {
	const bench = map("benchmarks", [{}]);
	const grid = map("human", [
		{ series: "benchmarks/0", human: { mean: 0.5 }, events: [event(0.6)] },
	]);
	const source = [
		{ series: "0", model: "B", score: 0.9, started: "2025-01-03T12:00:00Z", id: "runB" },
	];
	const pool = database([grid, bench], source);
	const row = pool.get("human/0")!;
	const query = { ...q, family: "mean" as const };
	expect(recordDates(grid, pool, query)).toEqual(["2025-01-01", "2025-01-03"]);
	expect(resolve(pool, row, query)).toMatchObject({
		status: "measured",
		raw: 0.9,
		score: 0.4,
		samples: [{ key: "benchmarks/0", event: { ref: "runB" } }],
	});
	expect(resolve(pool, row, { ...query, date: "2025-01-02" }).raw).toBe(0.6);
	expect(resolve(pool, row, { ...query, system: "GPT-A" }).raw).toBe(0.6);
	expect(resolve(pool, row, { ...query, system: "B", date: "2025-01-02" }).score).toBeNull();
	expect(batches(row.cell, query)).toHaveLength(2);
	expect(grid.cells[0]?.events).toHaveLength(1);
	expect(history(pool, pool.get("benchmarks/0")!, q)).toHaveLength(1);
	const old = database([grid, bench], []);
	expect(resolve(old, old.get("human/0")!, query).raw).toBe(0.6);
});
