import type { Item } from "./presentation";
function save(file: string, blob: Blob) {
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
export function imageExport(source: HTMLCanvasElement, title: string, sub: string, info: string) {
	const output = document.createElement("canvas");
	const width = Math.max(1400, source.width);
	const height = (width * source.height) / source.width;
	output.width = width;
	output.height = height + 230;
	const ctx = output.getContext("2d")!;
	ctx.fillStyle = "#f8f8f3";
	ctx.fillRect(0, 0, output.width, output.height);
	ctx.drawImage(source, 0, 134, width, height);
	for (const [str, font, y, ink] of [
		[title, 44, 70, "#223133"],
		[sub, 25, 115, "#596461"],
		[info, 21, output.height - 43, "#385550"],
	] as const) {
		ctx.font = "600 " + font + 'px "Manrope Variable",sans-serif';
		ctx.fillStyle = ink;
		ctx.fillText(str, 48, y, width - 96);
	}
	output.toBlob((blob) => {
		if (blob) save("isoline.png", blob);
	});
}
