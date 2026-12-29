// Working tints and shades derived from Sanzo Wada, Combination 263.
export const relief = ["#497872", "#b5decc", "#f7f3e8", "#eeb480", "#cf7440", "#ae5224"];
const stops = [0, 0.26, 0.5, 0.69, 0.86, 1];
export const spectrum = relief.map((hex) =>
	[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)),
);
export const levels = stops
	.slice(1)
	.map(
		(v, i) =>
			`ink=mix(ink,pigments[${i + 1}],smoothstep(${stops[i]!.toFixed(2)},${v.toFixed(2)},r));`,
	)
	.join("\n");
export const hatch = "#7b698b";

const missing = { fill: "#e5e2d9", ink: "#55544d" };

function pigment(value: number) {
	const level = Math.max(0, Math.min(1, value));
	const idx = Math.max(
		1,
		stops.findIndex((x) => x >= level),
	);
	const low = stops[idx - 1]!,
		high = stops[idx]!;
	let t = (level - low) / (high - low);
	t = t * t * (3 - 2 * t);
	const rgb = spectrum[idx - 1]!.map((c, k) => Math.round(c + (spectrum[idx]![k]! - c) * t));
	const lum = rgb.reduce(
		(sum, n, i) => sum + Math.pow((n / 255 + 0.055) / 1.055, 2.4) * [0.2126, 0.7152, 0.0722][i]!,
		0,
	);
	return { fill: "rgb(" + rgb.join(",") + ")", ink: lum > 0.21 ? "#152223" : "#fff" };
}

export type Status = "measured" | "estimated" | "unknown";
export function levelFor(value: number, delta: boolean) {
	return delta ? 0.5 + 0.5 * value : value;
}
export function cellPaint(value: number | null, status: Status, delta = false, paired = false) {
	if (status === "unknown" || value === null) return missing;
	// Paired chart readings keep their direction. Hatching still marks the estimate.
	if (status === "estimated" && !paired) {
		const t = Math.round(Math.max(0, Math.min(1, levelFor(value, delta))) * 66);
		return { fill: `rgb(${238 - t},${235 - t},${242 - Math.round(0.82 * t)})`, ink: "#302c39" };
	}
	return pigment(levelFor(value, delta));
}

// Original percent / human-ratio views kept for pinned links.
export function paint(value: number | null, measured: boolean) {
	if (value === null) return missing;
	return pigment(measured ? (1 - value) / 2 : value / 2);
}

const paper = [249, 247, 232];
const warm = [242, 151, 88];
const cool = [100, 176, 155];
export const comparisonStops = [cool, paper, warm];

// In the paired view the displayed heights are centered at 0.5. Match the
// printed atlas's diverging scale, including its off-white zero.
export function blockColor(level: number, estimated: boolean) {
	if (estimated) return [238 - 63 * level, 235 - 66 * level, 242 - 55 * level];
	const t = Math.sqrt(Math.min(1, Math.abs(level * 2 - 1) / 0.75));
	const end = level > 0.5 ? warm : cool;
	return paper.map((v, i) => v + (end[i]! - v) * t);
}
