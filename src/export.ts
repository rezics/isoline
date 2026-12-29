import { reportDay } from "./engine";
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
		...(meta.map === "human" || meta.map === "professions"
			? {
					aiScore: c.result.raw ?? null,
					reference: c.result.baseline ?? null,
					humanMean: c.row.cell.human?.mean ?? null,
					humanP50: c.row.cell.human?.p50 ?? null,
					humanP90: c.row.cell.human?.p90 ?? null,
					population: c.row.cell.population ?? null,
					humanN: c.row.cell.humanN ?? null,
					humanSource: c.row.cell.humanUrl ?? null,
					humanLocator: c.row.cell.humanRef ?? null,
				}
			: {}),
		...(meta.map === "professions"
			? {
					level: c.row.cell.opponent?.kind,
					sampleBest: c.row.cell.opponent?.best ?? null,
					teamScores: c.row.cell.teamScores ?? null,
					leadState: c.lead?.state ?? null,
					firstLead:
						c.lead && (c.lead.state === "ahead" || c.lead.state === "crossed")
							? reportDay(c.lead.event)
							: null,
					firstLeadEvidence:
						c.lead && (c.lead.state === "ahead" || c.lead.state === "crossed")
							? c.lead.event
							: null,
					priorReport: c.lead?.prior ? reportDay(c.lead.prior) : null,
					priorEvidence: c.lead?.prior ?? null,
				}
			: {}),
		comparedWith: c.previous?.score ?? null,
		difference: c.change,
		display: c.display,
		weight: c.weight,
		area: c.w * c.h,
		cellMetric: c.row.map.metric,
		source: c.row.map.source,
		observed:
			c.row.cell.opponent && c.result.samples[0]
				? reportDay(c.result.samples[0].event)
				: (c.result.date ?? null),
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
