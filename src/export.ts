import type { Item } from "./presentation";
export function save(file: string, blob: Blob) {
	const element = document.createElement("a");
	element.href = URL.createObjectURL(blob);
	element.download = file;
	element.click();
	setTimeout(() => URL.revokeObjectURL(element.href), 3000);
}
export function download(items: Item[], meta: Record<string, string>, type: "json" | "csv") {
	const prefix = "isoline-" + meta.map + "-" + meta.date;
	const rows = items.map((c) => ({
		cell: c.row.path,
		label: c.name,
		status: c.status,
		score: c.result.score,
		comparedWith: c.previous?.score ?? null,
		difference: c.change,
		display: c.display,
		weight: c.weight,
		area: c.w * c.h,
		cellMetric: c.row.map.metric,
		source: c.row.map.source,
		observed: c.result.date ?? null,
		range: c.result.range ?? null,
		evidence: c.result.samples,
		baselineEvidence: c.previous?.samples ?? [],
	}));
	if (type === "json")
		return save(
			prefix + ".json",
			new Blob([JSON.stringify({ meta, rows }, null, 2)], { type: "application/json" }),
		);
	const values = rows.map((row) => ({ ...row, ...meta }));
	const csv = (v: unknown) => {
		const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
		const clean = typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" + s : s;
		return '"' + clean.replaceAll('"', '""') + '"';
	};
	save(
		prefix + ".csv",
		new Blob(
			[
				"\uFEFF" +
					[Object.keys(values[0]!), ...values.map((row) => Object.values(row))]
						.map((cols) => cols.map(csv).join(","))
						.join("\r\n"),
			],
			{ type: "text/csv;charset=utf-8" },
		),
	);
}
