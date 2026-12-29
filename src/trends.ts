import { matches, mean, type MapCell, type Observation, type Query } from "./engine";
import type { Item } from "./presentation";

export type Batch = {
	event: Observation;
	count: number;
	best: number;
};

// Keep a report even if it didn't set a record. Several systems in one
// release count as one observation date for this task, not several dates.
export function batches(cell: MapCell, query: Query): Batch[] {
	const byDay = new Map<string, Batch>();
	for (const event of cell.events ?? []) {
		if (event.date > query.date || event.estimated || !matches(query.system, event.model)) continue;
		const prior = byDay.get(event.date);
		if (!prior) byDay.set(event.date, { event, count: 1, best: 0 });
		else {
			prior.count++;
			if (event.score > prior.event.score) prior.event = event;
		}
	}
	const days = [...byDay.values()].sort((a, b) => a.event.date.localeCompare(b.event.date));
	let best = 0;
	for (const day of days) {
		best = Math.max(best, day.event.score);
		day.best = best;
	}
	return days;
}

// Compare the same tasks on both sides. A change in task coverage, the
// number of runs, or the number of systems cannot change the weights.
function repeated(items: Item[], query: Query) {
	return items.flatMap((item, index) => {
		if (item.result.status !== "measured" || item.result.score === null) return [];
		const days = batches(item.row.cell, query);
		if (days.length < 2) return [];
		const first = days[0]!;
		const last = days.at(-1)!;
		const before = first.best;
		const after = last.best;
		return [
			{
				item,
				index,
				before,
				after,
				gain: after - before,
				from: first.event.date,
				to: last.event.date,
			},
		];
	});
}

function summarize(tracks: ReturnType<typeof repeated>) {
	const groups = new Map<string, typeof tracks>();
	for (const track of tracks) {
		const key = track.item.row.cell.group;
		const group = groups.get(key) ?? [];
		group.push(track);
		groups.set(key, group);
	}
	return {
		total: tracks.length,
		improved: tracks.filter((t) => t.gain > 0).length,
		groups: [...groups.values()]
			.map((tasks) => {
				const from = tasks.map((t) => t.from).sort()[0]!;
				const to = tasks
					.map((t) => t.to)
					.sort()
					.at(-1)!;
				const before = mean(tasks.map((t) => t.before));
				const after = mean(tasks.map((t) => t.after));
				const refs = tasks
					.map((t) => t.item.result.baseline)
					.filter((x): x is number => x !== undefined);
				const reference = refs.length === tasks.length ? mean(refs) : undefined;
				return {
					name: tasks[0]!.item.group,
					reference,
					from,
					to,
					before,
					after,
					gain: after - before,
					tasks: tasks.sort((a, b) => b.gain - a.gain),
				};
			})
			.sort((a, b) => b.gain - a.gain),
	};
}

export function progress(items: Item[], query: Query) {
	const tracks = repeated(items, query);
	// The human adapter dates BIG-bench by archive revision. Keep original
	// map indices when excluding those tasks, even within a mixed group.
	const reports = tracks.filter((t) => !t.item.row.path.startsWith("human/big-"));
	return {
		...summarize(tracks),
		withoutArchive: reports.length < tracks.length ? summarize(reports) : null,
	};
}

// During replay the legend describes only observations at the settled date.
// Keep new coverage separate from a record on an already measured task.
export function changes(items: Item[], query: Query) {
	let added = 0;
	const peaks: Item[] = [];
	for (const item of items) {
		if (item.result.status !== "measured" || item.result.date !== query.date) continue;
		const days = batches(item.row.cell, query);
		if (days.length === 1) added++;
		else if (days.length > 1 && days.at(-1)!.best > days.at(-2)!.best) peaks.push(item);
	}
	return { added, improved: peaks.length, highlight: peaks.length === 1 ? peaks[0] : undefined };
}
