import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
	database,
	history,
	milestone,
	reportDay,
	resolve,
	type AtlasMap,
	type MapCell,
	type Query,
} from "../src/engine";
import { recordDates } from "../src/replay";

const atlas: AtlasMap = JSON.parse(readFileSync("data/maps/professions.json", "utf8"));
const q: Query = { date: "2026-12-29", family: "work", strict: false, system: "" };
const cell = (id: string) => atlas.cells.find((c) => c.id === id)!;
const benchmarks: AtlasMap = {
	...atlas,
	id: "benchmarks",
	cells: [{ ...cell("mit"), id: "gpqa_diamond", events: [] }],
};
const db = database([benchmarks, atlas], []);
const row = (id: string) => db.get("professions/" + id)!;

it("requires an earlier day and a strict win, and considers all systems on a day", () => {
	const example: MapCell = {
		...cell("gdpval"),
		events: [
			{ date: "2025-03-01", model: "A", score: 0.51, ref: "a" },
			{ date: "2025-02-01", model: "B", score: 0.5, ref: "b" },
			{ date: "2025-03-01", model: "B", score: 0.72, ref: "c" },
			{ date: "2025-04-01", model: "C", score: 0.95, ref: "d" },
		],
	};
	expect(milestone(example, { ...q, date: "2025-01-31" })).toBeUndefined();
	expect(milestone(example, { ...q, date: "2025-02-01" })?.state).toBe("behind");
	expect(milestone(example, q)).toMatchObject({
		state: "crossed",
		event: { model: "B", score: 0.72 },
		prior: { score: 0.5 },
	});
	expect(milestone(example, { ...q, system: "A" })).toMatchObject({
		state: "ahead",
		prior: undefined,
	});
	expect(milestone(example, { ...q, system: "absent" })).toBeUndefined();
});

it("keeps a sample best separate from a team average or a named champion", () => {
	expect(resolve(db, row("mit"), q).score).toBeCloseTo(0.75 / 23);
	expect(resolve(db, row("mit"), { ...q, family: "sample" }).score).toBeCloseTo(-1 / 23);
	expect(milestone(cell("mit"), { ...q, family: "pro" })).toBeUndefined();
	expect(milestone(cell("nda"), { ...q, family: "sample" })?.state).toBe("behind");
	expect(milestone(cell("nda"), { ...q, family: "elite" })).toBeUndefined();
	expect(milestone(cell("chess"), { ...q, family: "elite" })?.event.date).toBe("1997-05-11");
	expect(milestone(cell("chess"), { ...q, family: "sample" })).toBeUndefined();
	expect(reportDay(milestone(cell("chief"), q)!.event)).toBe("2019-05");
});

it("does not backfill the best result or invent events during replay", () => {
	const geom = cell("geometry-30");
	const mark = milestone(geom, q)!;
	expect(mark.prior?.date).toBe("2024-01-17");
	expect(mark.event.date).toBe("2024-04-09");
	expect(mark.event.score).toBe(0.9);
	expect(milestone(geom, { ...q, date: "2024-04-08" })?.state).toBe("behind");
	expect(milestone(geom, { ...q, system: "AlphaGeometry2" })?.state).toBe("ahead");
	const points = history(db, row(geom.id), q).map((p) => p.date);
	expect(points).toEqual(["2024-01-17", "2024-04-09", "2024-12-14"]);
	expect(recordDates({ ...atlas, cells: [geom] }, db, q)).toEqual(points);
	expect(recordDates({ ...atlas, cells: [geom] }, db, { ...q, family: "pro" })).toEqual([]);
});

it("reports aggregate preference independently from occupations and chart estimates", () => {
	const job = atlas.cells.find((c) => c.id.startsWith("job-"))!;
	expect(milestone(job, q)?.state).toBe("estimate");
	expect(resolve(db, row(job.id), { ...q, strict: true }).status).toBe("unknown");
	expect(milestone(job, { ...q, strict: true })).toBeUndefined();
	const gdp = cell("gdpval");
	expect(milestone(gdp, q)).toMatchObject({
		state: "crossed",
		event: { date: "2025-12-11", model: "GPT-5.2 Pro" },
	});
	expect(milestone({ ...gdp, events: [...job.events!, gdp.events![2]!] }, q)?.state).toBe("ahead");
	const results = atlas.cells.map((c) => milestone(c, q)?.state);
	expect(
		["crossed", "ahead", "behind", "estimate"].map((s) => results.filter((v) => v === s).length),
	).toEqual([4, 24, 6, 44]);
});

it("uses the reviewed series join for both the score and its first lead", () => {
	const joined = database(
		[benchmarks, atlas],
		[
			{
				series: "gpqa_diamond",
				started: "2024-07-01T12:00Z",
				model: "Earlier",
				score: 0.65,
				id: "run",
			},
		],
	);
	const gpqa = joined.get("professions/gpqa-diamond")!;
	expect(milestone(gpqa.cell, q)).toMatchObject({
		state: "crossed",
		prior: { model: "Earlier", origin: "benchmarks/gpqa_diamond" },
	});
	expect(resolve(joined, gpqa, { ...q, date: "2024-07-01" }).raw).toEqual(0.65);
	expect(cell("gpqa-diamond").events).toHaveLength(22);
});
