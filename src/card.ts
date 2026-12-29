import type { Text } from "./i18n";
import type { Frame } from "./terrain";
import type { MapControls } from "./scene";
import { inventory, type Item } from "./presentation";

export type CardInfo = {
	map: string;
	date: string;
	release: string;
	metric: string;
	system: string;
	comparison: string;
	url: string;
};
type Source = { scene: MapControls } | { rows: Item[] };
const width = 1000,
	height = 625,
	scale = 2;
const ink = "#213335",
	muted = "#506462",
	rust = "#a54920";
const pad = 36;
const sans = '"Manrope Variable","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const mono = 'ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace';

export async function renderCard(
	info: CardInfo,
	title: string,
	frame: Frame,
	source: Source,
	text: Text,
	signal: AbortSignal,
) {
	const { t } = text;
	const logo = new Image();
	logo.src = "/isoline.svg";
	await Promise.all([logo.decode(), document.fonts.ready]);
	signal.throwIfAborted();

	// Lay everything out in the same logical space on phones, desktop and HiDPI screens.
	const page = document.createElement("canvas");
	page.width = width * scale;
	page.height = height * scale;
	const ctx = page.getContext("2d", { alpha: false })!;
	ctx.scale(scale, scale);
	ctx.textBaseline = "middle";
	const rtl = document.documentElement.dir === "rtl";
	const left = (x: number, w: number) => (rtl ? width - x - w : x);
	function rect(x: number, y: number, w: number, h: number, color: string) {
		ctx.fillStyle = color;
		ctx.fillRect(left(x, w), y, w, h);
	}
	function font(size: number, weight = 600, face = sans) {
		ctx.font = weight + " " + size + "px " + face;
	}
	function fit(value: string, max: number) {
		if (ctx.measureText(value).width <= max) return value;
		const letters =
			typeof Intl.Segmenter === "function"
				? Array.from(new Intl.Segmenter(text.locale).segment(value), (v) => v.segment)
				: Array.from(value);
		let low = 0,
			high = letters.length;
		while (high - low > 1) {
			const n = (high + low) >> 1;
			if (ctx.measureText(letters.slice(0, n).join("") + "…").width <= max) low = n;
			else high = n;
		}
		return letters.slice(0, low).join("").trimEnd() + "…";
	}
	function write(
		value: string,
		x: number,
		y: number,
		room: number,
		color = ink,
		end = false,
		ltr = false,
	) {
		ctx.direction = ltr || !rtl ? "ltr" : "rtl";
		ctx.textAlign = end !== rtl ? "right" : "left";
		ctx.fillStyle = color;
		const line = fit(value, room);
		ctx.fillText(line, left(x, 0), y);
		return ctx.measureText(line).width;
	}
	function swatch(x: number, y: number, kind: Item["status"]) {
		const x0 = left(x, 15);
		ctx.save();
		ctx.beginPath();
		ctx.roundRect(x0, y - 6, 15, 12, 2);
		ctx.clip();
		rect(
			x,
			y - 6,
			15,
			12,
			kind === "measured" ? "#71ad9b" : kind === "estimated" ? "#d8d0df" : "#e3dfd7",
		);
		if (kind === "estimated") {
			ctx.strokeStyle = "#80708e";
			ctx.lineWidth = 1.1;
			for (let i = -10; i < 20; i += 5) {
				ctx.beginPath();
				ctx.moveTo(x0 + i, y + 6);
				ctx.lineTo(x0 + i + 9, y - 6);
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	rect(0, 0, width, height, "#faf9f4");
	const grid = ctx.createLinearGradient(0, 90, 0, 564);
	grid.addColorStop(0, "#38584b00");
	grid.addColorStop(0.23, "#38584b11");
	grid.addColorStop(0.8, "#38584b11");
	grid.addColorStop(1, "#38584b00");
	ctx.fillStyle = grid;
	for (let x = 20; x < width; x += 32) ctx.fillRect(x, 90, 0.6, 474);
	for (let y = 116; y < 558; y += 32) ctx.fillRect(0, y, width, 0.6);

	// Imprint and twelve month ticks form a small calendar at the top.
	ctx.drawImage(logo, left(pad - 2, 33), 19, 33, 30);
	font(18, 800);
	ctx.letterSpacing = "2px";
	const wordmark = write("ISOLINE", pad + 41, 35, 130, ink, false, true);
	ctx.letterSpacing = "0px";
	font(13, 650);
	write("by REZICS", pad + wordmark + 52, 36, 112, muted, false, true);
	font(19, 600, mono);
	const date = write(info.date.replaceAll("-", "."), width - pad, 35, 180, ink, true, true);
	for (let i = 0; i < 12; i++) {
		const current = i + 1 === Number(info.date.slice(5, 7));
		const h = current ? 18 : i % 3 === 0 ? 12 : 8;
		rect(
			width - pad - date - 102 + i * 7.5,
			35 - h / 2,
			current ? 3 : 1.5,
			h,
			current ? rust : "#a5b0aa",
		);
	}
	let titleSize = 36;
	font(titleSize, 760);
	while (titleSize > 23 && ctx.measureText(title).width > 530) font(--titleSize, 760);
	const used = write(title, pad, 81, 530);
	const free = width - 2 * pad - used - 36;
	const metric = [
		frame.basis === "snapshot" ? t.snapshot : frame.basis ? t.timeSeries : "",
		info.metric,
		info.system,
		frame.strict ? t.only : "",
	]
		.filter(Boolean)
		.join("  ·  ");
	font(16, 570);
	write(metric, width - pad, info.comparison ? 69 : 82, free, muted, true);
	if (info.comparison)
		write("Δ " + t.compared + " " + info.comparison, width - pad, 92, free, rust, true);

	const cells = "rows" in source ? source.rows : frame.cells;
	const { counts } = inventory(cells);
	if ("rows" in source) {
		const choices = source.rows.slice(0, 7);
		const selected = source.rows.find((c) => c === frame.cells[frame.selected ?? -1]);
		if (selected && !choices.includes(selected)) choices[6] = selected;
		font(15, 670);
		write(t.name, pad + 10, 143, 285, muted);
		write(t.group, 354, 143, 205, muted);
		write(t.evidence, 575, 143, 145, muted);
		write(t.date, 743, 143, 110, muted);
		write(t.score, width - pad - 10, 143, 100, muted, true);
		rect(pad, 166, width - 2 * pad, 1, "#acbbb3");
		choices.forEach((c, i) => {
			const y = 194 + 54 * i;
			if (c === selected) rect(pad, y - 26, width - 2 * pad, 52, "#f6eadd");
			font(17, 670);
			write(c.name, pad + 10, y, 285);
			font(15, 540);
			write(c.group, 354, y, 205, muted);
			swatch(575, y, c.status);
			write(t[c.status], 600, y, 130, muted);
			write(c.result.date ?? "—", 743, y, 110, muted, false, true);
			font(17, 720);
			write(c.display, width - pad - 10, y, 106, ink, true);
			if (i < choices.length - 1) rect(pad, y + 27, width - 2 * pad, 0.75, "#d5dad1");
		});
		if (!choices.length) write(t.noResults, pad + 10, 206, width - 2 * pad, muted);
	} else if (counts.measured + counts.estimated) {
		const terrain = frame.mode === "terrain" && !frame.baseOnly;
		const h = terrain ? 482 : 446;
		const scene = source.scene.snapshot(width, h, scale);
		// Keep a zoomed-in terrain or an oblique view inside the plot.
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 106, width, 446);
		ctx.clip();
		ctx.drawImage(scene, 0, terrain ? 79 : 106, width, h);
		ctx.restore();
	} else {
		font(21, 600);
		write(frame.delta ? t.noMatch : t.noData, pad, 312, width - 2 * pad, muted);
	}

	rect(pad, 560, width - 2 * pad, 1, "#ccd4c9");
	font(16, 730);
	const site = write("isoline.telic.cc", width - pad, 592, 175, ink, true, true);
	font(13, 500, mono);
	write(info.release.slice(0, 8), width - pad - site - 18, 593, 95, muted, true, true);
	const kinds = ["measured", "estimated", "unknown"] as const;
	let x = pad;
	const max = width - 2 * pad - site - 122;
	for (const [i, kind] of kinds.entries()) {
		const n = text.number(counts[kind]);
		font(16, 750);
		const size = ctx.measureText(n).width;
		swatch(x, 592, kind);
		font(15, 560);
		const room = (max - (x - pad)) / (kinds.length - i) - 60 - size;
		x += 24 + write(t[kind], x + 24, 592, room, muted);
		font(16, 750);
		x += 34 + write(n, x + 8, 592, size + 2);
	}
	signal.throwIfAborted();
	return new Promise<Blob>((resolve, reject) =>
		page.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))),
			"image/png",
		),
	);
}
