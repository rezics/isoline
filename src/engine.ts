// Pure, deterministic evidence resolution shared by the browser and the CLI.
// A neighboring rectangle is never evidence. Only curated links may supply estimates.
export type Observation = {
	date: string;
	model: string;
	score: number;
	ref: string;
	n?: number;
	estimated?: boolean;
	url?: string;
	origin?: string;
	precision?: "month";
	win?: number;
	tie?: number;
};
export type Baseline = "mean" | "p50" | "p90";
export const audiences = ["work", "pro", "elite", "sample", "team", "contest", "assisted"] as const;
export type Audience = (typeof audiences)[number];
export type Opponent = {
	kind: Exclude<Audience, "work" | "sample">;
	value: number;
	best?: number;
};
export type MapCell = {
	id: string;
	label: string;
	group: string;
	x: number;
	y: number;
	w: number;
	h: number;
	weight?: number;
	detail?: string;
	direct?: string;
	series?: string;
	events?: Observation[];
	links?: string[];
	unitMax?: number;
	human?: Partial<Record<Baseline, number>>;
	humanN?: number;
	humanUrl?: string;
	humanRef?: string;
	population?: string;
	opponent?: Opponent;
	teamScores?: number[];
};
export type AtlasMap = {
	id: string;
	name: string;
	source: string;
	credit: string;
	metric: string;
	about: string;
	defaultReference?: "mean" | "work";
	cells: MapCell[];
};
export type Row = { path: string; map: AtlasMap; cell: MapCell };
export type Family = "raw" | Baseline | "ratio" | Audience;
export function referenceFor(cell: MapCell, family: Family) {
	if (family === "raw") return;
	if (family === "mean" || family === "p50" || family === "p90" || family === "ratio")
		return cell.human?.[family === "ratio" ? "mean" : family];
	const ref = cell.opponent;
	if (family === "sample") return ref?.best;
	if (family === "work" || family === ref?.kind) return ref?.value;
	return undefined;
}
export type Query = {
	date: string;
	system: string;
	strict: boolean;
	family: Family;
	timeline?: boolean;
};
export type Sample = { key: string; event: Observation };
export type EvidenceState = "measured" | "estimated" | "unknown";
export type Result = {
	score: number | null;
	status: EvidenceState;
	samples: Sample[];
	date?: string;
	range?: [number, number];
	raw?: number;
	baseline?: number;
};
const missing: Result = { score: null, status: "unknown", samples: [] };
export const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
export function provider(name: string) {
	const n = name.toLowerCase();
	if (/openai|chatgpt|(?:^|\W)(gpt|o[1-9])/.test(n)) return "OpenAI";
	if (/alphago|alphageometry/.test(n) && !n.startsWith("wu")) return "Google";
	if (/gemini|gemma|google|deepmind/.test(n)) return "Google";
	if (/claude|anthropic/.test(n)) return "Anthropic";
	if (/qwen|qwq|alibaba/.test(n)) return "Alibaba";
	if (/deepseek/.test(n)) return "DeepSeek";
	if (/meta|llama/.test(n)) return "Meta";
	if (/grok|xai/.test(n)) return "xAI";
	if (/mistral|ministral|mixtral/.test(n)) return "Mistral";
	if (/kimi|moonshot/.test(n)) return "Moonshot AI";
	if (/nemotron|nvidia/.test(n)) return "NVIDIA";
	return "";
}
export function matches(system: string, model: string) {
	return (
		!system || (system.startsWith("@") ? provider(model) === system.slice(1) : model === system)
	);
}
export type Batch = {
	event: Observation;
	count: number;
	best: number;
};

// Keep a report even if it didn't set a record. Several systems in one
// release count as one observation date for this task, not several dates.
export function batches(cell: MapCell, query: Query): Batch[] {
	const byDay = new Map<string, Batch>();
	for (const event of cell.events ?? []) {
		if (event.date > query.date || event.estimated || !matches(query.system, event.model)) continue;
		const prior = byDay.get(event.date);
		if (!prior) byDay.set(event.date, { event, count: 1, best: 0 });
		else {
			prior.count++;
			if (event.score > prior.event.score) prior.event = event;
		}
	}
	const days = [...byDay.values()].sort((a, b) => a.event.date.localeCompare(b.event.date));
	let best = 0;
	for (const day of days) {
		best = Math.max(best, day.event.score);
		day.best = best;
	}
	return days;
}

export function reportDay(event: Observation) {
	return event.precision === "month" ? event.date.slice(0, 7) : event.date;
}

// A first observation above a threshold is left-censored. Require a
// strictly earlier comparison to claim an observed change of leader.
export function milestone(cell: MapCell, query: Query) {
	const threshold = referenceFor(cell, query.family);
	if (threshold === undefined) return;
	const timeline = batches(cell, query).map(({ event }) => event);
	if (!timeline.length) {
		if (query.strict) return;
		let estimate: Observation | undefined;
		for (const event of cell.events ?? []) {
			if (
				event.estimated &&
				event.date <= query.date &&
				matches(query.system, event.model) &&
				(!estimate || event.score > estimate.score)
			)
				estimate = event;
		}
		return estimate ? { state: "estimate" as const, threshold, event: estimate } : undefined;
	}
	const at = timeline.findIndex((e) => e.score > threshold);
	if (at < 0)
		return {
			state: "behind" as const,
			threshold,
			event: timeline.reduce((a, b) => (a.score >= b.score ? a : b)),
		};
	return {
		state: at ? ("crossed" as const) : ("ahead" as const),
		threshold,
		event: timeline[at]!,
		prior: timeline[at - 1],
	};
}
export function records(cell: MapCell, system: string) {
	let best = -1;
	return (cell.events ?? []).filter((e) => {
		if (e.estimated || !matches(system, e.model) || e.score <= best) return false;
		best = e.score;
		return true;
	});
}
export function database(
	maps: AtlasMap[],
	runs: { series: string; started: string; model: string; score: number; id: string }[],
) {
	const index = new Map<string, Row>();
	for (const map of maps)
		for (const original of map.cells) {
			const cell = { ...original, events: map.id === "benchmarks" ? [] : original.events?.slice() };
			const path = map.id + "/" + cell.id;
			if (index.has(path)) throw new Error("Duplicate map cell " + path);
			index.set(path, { path, cell, map });
		}
	for (const r of runs) {
		const series = index.get("benchmarks/" + r.series);
		if (!series) throw new Error("Unknown benchmark " + r.series);
		series.cell.events!.push({
			date: r.started.slice(0, 10),
			model: r.model,
			score: r.score,
			ref: r.id,
		});
	}
	// Same test and metric, different reporters. Only an explicitly reviewed
	// series shares observations. Never follow a proxy link for this join.
	for (const { cell } of index.values()) {
		if (cell.series) {
			const source = index.get(cell.series);
			if (!source || source.map.id !== "benchmarks") throw new Error("Invalid measurement series");
			const extra = (source.cell.events ?? []).map((e) => ({
				...e,
				origin: source.path,
				url:
					source.path === "benchmarks/gpqa_diamond"
						? "https://epoch.ai/benchmarks/gpqa-diamond"
						: source.map.source,
			}));
			cell.events = [...(cell.events ?? []), ...extra];
		}
		cell.events?.sort((a, b) => a.date.localeCompare(b.date));
	}
	return index;
}
export type Database = ReturnType<typeof database>;
// Follow crosswalks (e.g. education → employment → task), then deduplicate by primary cell.
export function trace(db: Database, root: MapCell) {
	const paths = new Set<string>(),
		rows: Row[] = [];
	function visit(key: string) {
		if (paths.has(key)) return;
		paths.add(key);
		const row = db.get(key);
		if (!row) return;
		if (row.cell.events?.length) rows.push(row);
		else if (row.cell.direct) visit(row.cell.direct);
		else for (const link of row.cell.links ?? []) visit(link);
	}
	if (root.direct) visit(root.direct);
	for (const link of root.links ?? []) visit(link);
	return rows;
}
// Only reviewed sources with a time basis suitable for replay enter the
// composite series. An archive or study revision date cannot date a model run.
// New proxy sources start in the snapshot until their time basis is reviewed.
const frontierSeries = new Set(["benchmarks", "subjects", "engineering", "embodied"]);
function eligibleSource(row: Row, source: Row, timeline = false) {
	return !timeline || row.map.id !== "frontier" || frontierSeries.has(source.map.id);
}
export function contributors(db: Database, row: Row, timeline = false) {
	return trace(db, row.cell).filter((source) => eligibleSource(row, source, timeline));
}
function best(row: Row, query: Query): Sample | undefined {
	let found: Observation | undefined;
	for (const e of row.cell.events ?? []) {
		if (e.date > query.date) break;
		if ((e.estimated && query.strict) || !matches(query.system, e.model)) continue;
		if (
			!found ||
			(found.estimated && !e.estimated) ||
			(!!found.estimated === !!e.estimated && e.score > found.score)
		)
			found = e;
	}
	return found ? { key: found.origin ?? row.path, event: found } : undefined;
}
export function estimate(samples: Sample[]): Result {
	if (!samples.length) return missing;
	const bySource = new Map<string, number[]>();
	let date = "";
	for (const { event, key } of samples) {
		const source = key.split("/")[0]!;
		let group = bySource.get(source);
		if (!group) {
			group = [];
			bySource.set(source, group);
		}
		group.push(event.score);
		if (event.date > date) date = event.date;
	}
	const values = samples.map((s) => s.event.score);
	return {
		status: "estimated",
		score: mean([...bySource.values()].map(mean)),
		samples,
		date,
		...(values.length > 1
			? { range: [Math.min(...values), Math.max(...values)] as [number, number] }
			: {}),
	};
}
export function resolve(db: Database, row: Row, query: Query): Result {
	const direct = row.cell.direct ? db.get(row.cell.direct) : row;
	const observation = direct && eligibleSource(row, direct, query.timeline) && best(direct, query);
	if (observation && direct) {
		const e = observation.event;
		const result: Result = {
			score: e.score,
			raw: e.score,
			status: e.estimated ? "estimated" : "measured",
			samples: [observation],
			date: e.date,
		};
		if (query.family !== "raw") {
			const baseline = referenceFor(direct.cell, query.family);
			if (baseline === undefined || (query.family === "ratio" && baseline <= 0)) return missing;
			result.baseline = baseline;
			result.score = query.family === "ratio" ? e.score / baseline : e.score - baseline;
		}
		return result;
	}
	if (query.strict || query.family !== "raw" || !row.cell.links?.length) return missing;
	const samples: Sample[] = [];
	for (const linked of contributors(db, row, query.timeline)) {
		const s = best(linked, { ...query, strict: true });
		if (s) samples.push(s);
	}
	return estimate(samples);
}
// Recompute on evidence days only. Estimates may decline when a new source enters.
// Coalesce multiple runs on the same UTC date, which is the viewer's finest step.
export function history(db: Database, row: Row, query: Query) {
	const dates = new Set<string>();
	for (const source of [row, ...contributors(db, row, query.timeline)]) {
		for (const e of source.cell.events ?? []) {
			if (e.date <= query.date && matches(query.system, e.model) && !(e.estimated && query.strict))
				dates.add(e.date);
		}
	}
	const points: { date: string; score: number; status: EvidenceState; contributors: number }[] = [];
	for (const date of [...dates].sort()) {
		const { score, status, samples } = resolve(db, row, { ...query, date });
		if (score === null) continue;
		const previous = points.at(-1);
		if (
			previous?.score === score &&
			previous.status === status &&
			previous.contributors === samples.length
		)
			continue;
		points.push({ date, score, status, contributors: samples.length });
	}
	return points;
}
export function report(map: AtlasMap, db: Database, query: Query) {
	const counts = { measured: 0, estimated: 0, unknown: 0 };
	const area = { ...counts };
	for (const c of map.cells) {
		const row = db.get(map.id === "custom" ? c.id : map.id + "/" + c.id);
		if (!row) throw new Error("Unknown cell " + c.id);
		const r = resolve(db, row, query);
		counts[r.status]++;
		area[r.status] += c.w * c.h;
	}
	for (const k of Object.keys(area) as EvidenceState[]) area[k] = +area[k].toFixed(6);
	return { map: map.id, count: map.cells.length, counts, area };
}
export function customMap(db: Database, selection: Record<string, number>): AtlasMap {
	const cells: MapCell[] = [];
	const entries = Object.entries(selection)
		.filter(([key, n]) => db.has(key) && n > 0 && n <= 1000)
		.slice(0, 32);
	const n = entries.length,
		cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.4)));
	const sum = entries.reduce((a, b) => a + b[1], 0);
	let y = 0;
	for (let i = 0; i < n; i += cols) {
		const row = entries.slice(i, i + cols),
			total = row.reduce((s, e) => s + e[1], 0);
		let x = 0;
		for (const [key, weight] of row) {
			const r = db.get(key)!;
			cells.push({
				...r.cell,
				group: r.map.name,
				id: key,
				x,
				y,
				w: weight / total,
				h: total / sum,
				weight,
			});
			x += weight / total;
		}
		y += total / sum;
	}
	return {
		id: "custom",
		name: "Custom map",
		metric: "Evidence index",
		cells,
		about: "",
		credit: "ISOLINE",
		source: "https://github.com/rezics/isoline",
	};
}
