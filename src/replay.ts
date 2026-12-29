import { DAY, isoDay } from "./data";
import { history, type AtlasMap, type Database, type Query } from "./engine";
import { rawRow, readings, type Compare } from "./presentation";
import type { Cell } from "./terrain";

// A moving comparison (two models or two releases) can change on either side.
// A fixed comparison day never adds a date to the moving series.
export function baseline(db: Database, query: Query, comparison?: Compare, secondary?: Database) {
	if (!comparison) return;
	return {
		db: comparison.mode === "release" ? (secondary ?? db) : db,
		query: {
			...query,
			date: comparison.mode === "date" ? comparison.date : query.date,
			system: comparison.mode === "model" ? comparison.system : query.system,
		},
	};
}

// Compute once when the selection changes. Use the actual cell histories,
// including aliases, human references and estimates, instead of the union
// of source timestamps (which includes ineligible and redundant runs).
export function recordDates(
	map: AtlasMap,
	db: Database,
	end: Query,
	comparison?: Compare,
	secondary?: Database,
) {
	const dates = new Set<string>();
	const ref = baseline(db, end, comparison, secondary);
	for (const c of map.cells) {
		const row = rawRow(db, map, c);
		const current = history(db, row, end);
		if (!ref) {
			for (const p of current) dates.add(p.date);
			continue;
		}
		const other = ref.db.get(row.path);
		if (!other || !current.length) continue;
		const candidates = new Set(current.map((p) => p.date));
		if (comparison?.mode !== "date") {
			for (const p of history(ref.db, other, ref.query)) candidates.add(p.date);
		}
		let last = "";
		for (const date of [...candidates].sort()) {
			const q = { ...end, date };
			const { result, previous } = readings(db, row, q, baseline(db, q, comparison, secondary));
			if (result.score == null || previous?.score == null) continue;
			const pair = [
				result.score,
				result.status,
				result.samples.length,
				previous.score,
				previous.status,
				previous.samples.length,
			].join("/");
			if (pair !== last) dates.add(date);
			last = pair;
		}
	}
	return [...dates].sort();
}

// Compress long gaps without racing through a burst of closely spaced records.
export function duration(from: string, to: string) {
	const days = Math.max(0, (Date.parse(to) - Date.parse(from)) / DAY);
	return Math.min(1850, 245 + Math.sqrt(days) * 102);
}

export function between(from: string, to: string, part: number) {
	const start = Date.parse(from);
	return isoDay(start + (Date.parse(to) - start) * part);
}

export function ease(t: number) {
	const f = Math.max(0, Math.min(1, t));
	return f * f * (3 - 2 * f);
}

// Arrival reveals a face at its observed height. Keep slots
// fixed and use position only for the timing of the wave.
export function arrival(c: Pick<Cell, "x" | "w" | "y" | "h">, part: number, spread = 0.52) {
	const delay = spread * (0.65 * (c.x + c.w / 2) + 0.35 * (c.y + c.h / 2));
	return ease((part - delay) / (1 - spread));
}

// Build display endpoints on the current day's support. A score first
// reported tomorrow must not paint a hole today. Conversely, an observed
// zero is a real score that can participate in interpolation.
export function intervalCells(current: Cell[], next: Cell[], previous?: Cell[]) {
	const added = current.map(
		(c, i) => !!previous && c.value !== null && previous[i]!.value === null,
	);
	const start =
		previous && added.some(Boolean)
			? current.map((c, i) => (added[i] ? previous[i]! : c))
			: current;
	const end = current.map((c, i) => {
		const to = next[i]!;
		return c.value !== null && to.value !== null && (c.value !== to.value || c.status !== to.status)
			? to
			: c;
	});
	return { start, added, end: end.some((c, i) => c !== current[i]) ? end : current };
}
