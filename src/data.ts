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
export type Release = Omit<Manifest, "series"> & {
	id: string;
	series: (Series & { peaks: Peak[] })[];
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
	if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error("无效的数据版本");
}
async function read<T>(url: string, hash?: string): Promise<T> {
	const response = await fetch(url, { cache: hash ? "default" : "no-store" });
	if (!response.ok) throw new Error("未找到所选数据版本");
	const bytes = await response.arrayBuffer();
	if (hash && globalThis.crypto?.subtle) {
		const signature = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
		if (Array.from(signature, (x) => x.toString(16).padStart(2, "0")).join("") !== hash)
			throw new Error("数据校验失败");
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
		manifest.schema !== 1 ||
		manifest.series.length !== 16 ||
		!validDay(manifest.from) ||
		!validDay(manifest.to) ||
		manifest.from > manifest.to
	)
		throw new Error("不支持的数据版本");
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
				throw new Error("评测数据不完整");
			return { ...series, peaks };
		}),
	);
	return { ...manifest, id, series };
}
