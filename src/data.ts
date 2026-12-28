import { database, type AtlasMap, type Database } from "./engine";
export type Peak = {
	series: string;
	id: string;
	model: string;
	started: string;
	score: number;
};
type Series = { key: string; name: string; count: number; hash: string };
type Manifest = {
	schema: number;
	maps?: { id: string; name: string; hash: string; count: number }[];
	observations?: { hash: string };
	from: string;
	to: string;
	source: {
		credit: string;
		license: string;
		source: string;
		url: string;
		sha256: string;
		collectedAt: string;
	};
	series: Series[];
	count: number;
	undated: number;
	atlas: { hash: string; snapshot: string };
};
export type Release = Omit<Manifest, "maps"> & {
	maps: AtlasMap[];
	db: Database;
	id: string;
};
export type Evidence = {
	supplement?: {
		id: string;
		series: string;
		subject: string;
		metric: string;
		value: number;
		unit: string;
		date: string;
		url: string;
		locator: string;
		scope: string;
	}[];
	imo: {
		ai: {
			edition: number;
			system: string;
			score: number;
			midrank_pct: number;
			document_month: string;
			source: string;
		}[];
		human: {
			edition: number;
			source: string;
			distributions: { item: string; n: number; p50: number; p90: number }[];
		}[];
	};
	phybench: {
		ai: { system: string; accuracy_pct: number; accuracy_gap_pp: number }[];
		human: { mean_accuracy_pct: number; people: number };
		source: string;
	};
	gdpval: { ai: { system: string; win_or_tie_pct: number }[]; source: string };
};
export const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
export const DAY = 86_400_000;
export function validDay(day: string) {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(day) &&
		Number.isFinite(Date.parse(day)) &&
		isoDay(Date.parse(day)) === day
	);
}
export function monthEnd(day: string) {
	const date = new Date(day);
	return isoDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
}
export function calendar(from: string, to: string, monthly: boolean) {
	const result: string[] = [];
	for (let day = from; day <= to; day = isoDay(Date.parse(day) + DAY)) {
		if (!monthly || day === monthEnd(day) || day === to) result.push(day);
	}
	return result;
}
export function asOf(peaks: Peak[], date: string) {
	return peaks.findLast((run) => run.started.slice(0, 10) <= date);
}
function assertHash(hash: string) {
	if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid data version");
}
async function read<T>(url: string, hash?: string): Promise<T> {
	const response = await fetch(url, { cache: hash ? "default" : "no-store" });
	if (!response.ok) throw new Error("Release unavailable");
	const bytes = await response.arrayBuffer();
	if (hash && globalThis.crypto?.subtle) {
		const signature = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
		if (Array.from(signature, (x) => x.toString(16).padStart(2, "0")).join("") !== hash)
			throw new Error("Checksum failed");
	}
	return JSON.parse(new TextDecoder().decode(bytes));
}
export function readPart<T>(hash: string) {
	assertHash(hash);
	return read<T>("/data/parts/" + hash + ".json", hash);
}
export async function load(pin: string | null): Promise<Release> {
	const id = pin ?? (await read<{ release: string }>("/data/latest.json")).release;
	assertHash(id);
	const manifest = await read<Manifest>("/data/releases/" + id + ".json", id);
	if (
		![1, 2].includes(manifest.schema) ||
		!manifest.series.length ||
		!validDay(manifest.from) ||
		!validDay(manifest.to) ||
		manifest.from > manifest.to
	)
		throw new Error("Unsupported release");
	// Schema 2 already includes every eligible run. Fetch the separate peak series
	// only for legacy shares, where we cannot reconstruct them from observations.
	if (manifest.schema === 2) {
		if (!manifest.maps?.length || !manifest.observations) throw new Error("Missing map data");
		const [maps, observations] = await Promise.all([
			Promise.all(
				manifest.maps.map(async (m) => {
					const result = await readPart<AtlasMap>(m.hash);
					if (result.id !== m.id || result.cells.length !== m.count)
						throw new Error("Invalid atlas manifest");
					return result;
				}),
			),
			readPart<Peak[]>(manifest.observations.hash),
		]);
		if (
			observations.length !== manifest.count ||
			observations.some(
				(p) =>
					!validDay(p.started.slice(0, 10)) ||
					!Number.isFinite(p.score) ||
					p.score < 0 ||
					p.score > 1,
			)
		)
			throw new Error("Invalid observation data");
		return { ...manifest, id, maps, db: database(maps, observations) };
	}
	const series = await Promise.all(
		manifest.series.map(async (series) => {
			const peaks = await readPart<Peak[]>(series.hash);
			if (
				!peaks.length ||
				peaks.some(
					(p, i) =>
						p.series !== series.key ||
						!validDay(p.started.slice(0, 10)) ||
						!Number.isFinite(p.score) ||
						p.score < 0 ||
						p.score > 1 ||
						(i > 0 && (peaks[i - 1]!.started > p.started || peaks[i - 1]!.score >= p.score)),
				)
			)
				throw new Error("Invalid observations");
			return { ...series, peaks };
		}),
	);
	const legacy: AtlasMap = {
		id: "benchmarks",
		name: "Benchmarks",
		credit: manifest.source.credit,
		source: manifest.source.source,
		about: "Legacy record-only release.",
		metric: "Highest mean score",
		cells: series.map((s, i) => ({
			id: s.key,
			group: "Epoch AI",
			label: s.name,
			x: (i % 4) / 4,
			y: Math.floor(i / 4) / 4,
			w: 0.25,
			h: 0.25,
		})),
	};
	const maps = [legacy];
	return {
		...manifest,
		id,
		maps,
		db: database(
			maps,
			series.flatMap((s) => s.peaks),
		),
	};
}
