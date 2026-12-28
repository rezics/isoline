// Working tints and shades derived from Sanzo Wada, Combination 263.
export const relief = ["#497872", "#b5decc", "#f7f3e8", "#eeb480", "#cf7440", "#ae5224"];
const stops = [0, 0.6, 1, 1.42, 1.95, 2.35];
export const spectrum = relief.map((hex) =>
	[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)),
);
export const levels = stops
	.slice(1)
	.map(
		(v, i) =>
			"ink=mix(ink,pigments[" +
			(i + 1) +
			"],smoothstep(" +
			stops[i]!.toFixed(2) +
			"," +
			v.toFixed(2) +
			",r));",
	)
	.join("\n");
export function paint(value: number | null, measured: boolean) {
	if (value === null) return { fill: "#e9eae6", ink: "#4d5652" };
	const level = measured ? 1 - value : value;
	let idx = stops.findIndex((x) => x >= level);
	if (idx < 0) idx = stops.length - 1;
	idx = Math.max(idx, 1);
	const low = stops[idx - 1]!,
		high = stops[idx]!;
	let t = Math.max(0, Math.min(1, (level - low) / (high - low)));
	t = t * t * (3 - 2 * t);
	const rgb = spectrum[idx - 1]!.map((c, k) => Math.round(c + (spectrum[idx]![k]! - c) * t));
	const lum = rgb.reduce(
		(sum, n, i) => sum + Math.pow((n / 255 + 0.055) / 1.055, 2.4) * [0.2126, 0.7152, 0.0722][i]!,
		0,
	);
	return { fill: "rgb(" + rgb.join(",") + ")", ink: lum > 0.21 ? "#152223" : "#fff" };
}
