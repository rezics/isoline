import type { AtlasMap, Database, Family, MapCell, Query, Result, Row } from "./engine";
import { resolve, trace } from "./engine";
import type { Cell } from "./terrain";
import type { Text } from "./i18n";
export type Item = Cell & {
	row: Row;
	result: Result;
	previous?: Result;
	older: boolean;
	weight: number;
	change: number | null;
};
export type Compare = {
	mode: "date" | "model" | "release";
	date: string;
	system: string;
	release: string;
};
const absolute = (n: number) => Math.max(-1, Math.min(1, n));
export function format(text: Text, family: Family, n: number | null, delta = false) {
	if (n === null) return "—";
	const sign = n > 0 ? "+" : "";
	if (family === "ratio") return (delta ? sign : "") + text.number(n) + "×";
	if (delta || family !== "raw") return sign + text.number(n * 100) + " pp";
	return text.pct(n);
}
export function rawRow(db: Database, map: AtlasMap, cell: MapCell): Row {
	return map.id === "custom" ? db.get(cell.id)! : db.get(map.id + "/" + cell.id)!;
}
export function evidenceRows(db: Database, map: AtlasMap) {
	const seen = new Map<string, Row>();
	for (const cell of map.cells) {
		const row = rawRow(db, map, cell);
		if (row.cell.events?.length) seen.set(row.path, row);
		for (const link of trace(db, row.cell)) seen.set(link.path, link);
	}
	return [...seen.values()];
}
export function present(
	map: AtlasMap,
	db: Database,
	query: Query,
	text: Text,
	compare?: { db: Database; query: Query },
): Item[] {
	return map.cells.map((c) => {
		const row = rawRow(db, map, c);
		const result = resolve(db, row, query);
		const other = compare?.db.get(row.path);
		const previous = compare
			? other
				? resolve(compare.db, other, compare.query)
				: { score: null, status: "unknown" as const, samples: [] }
			: undefined;
		const r = result.score;
		const n = previous ? (r === null || previous.score === null ? null : r - previous.score) : r;
		const older =
			result.date !== undefined &&
			Date.parse(query.date) - Date.parse(result.date) > 365 * 86400000;
		// Ratios use a bounded monotonic display transform. The readout retains the literal ratio.
		const height =
			n === null
				? null
				: previous
					? absolute(n)
					: query.family === "ratio"
						? n / (1 + n)
						: query.family === "raw"
							? n
							: 0.5 + n * 0.5;
		return {
			key: c.id,
			row,
			weight: c.weight ?? 1,
			change: previous ? n : null,
			name: text.label(c.label),
			group: text.label(c.group),
			x: c.x,
			y: c.y,
			w: c.w,
			h: c.h,
			older,
			result,
			previous,
			status:
				n === null
					? "unknown"
					: result.status === "estimated" || previous?.status === "estimated"
						? "estimated"
						: "measured",
			value: height,
			display: format(text, query.family, n, !!previous),
		};
	});
}
export function inventory(items: readonly Pick<Cell, "status" | "value" | "w" | "h">[]) {
	const counts = { measured: 0, estimated: 0, unknown: 0 };
	const area = { ...counts };
	let sum = 0,
		n = 0;
	for (const c of items) {
		counts[c.status]++;
		area[c.status] += c.w * c.h;
		if (c.value !== null && c.status !== "unknown") {
			sum += c.value;
			n++;
		}
	}
	return { counts, area, cellMean: n ? sum / n : null };
}

// The human displays map parity to 0.5. A difference always centers on zero.
export function referencePlane(
	cellMean: number | null,
	family: Family,
	delta: boolean,
	fixed: boolean,
	{ t, pct }: Text,
) {
	if (cellMean === null) return { reference: null, referenceLabel: "" };
	if (delta) return { reference: 0, referenceLabel: t.difference + " 0" };
	if (family !== "raw") return { reference: 0.5, referenceLabel: t.human };
	const reference = fixed ? 0.5 : cellMean;
	return {
		reference,
		referenceLabel: (fixed ? t.midline : t.mean) + " · " + pct(reference),
	};
}
