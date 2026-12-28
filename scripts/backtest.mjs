// Offline, single-study diagnostic for a proposed source of proxy evidence.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { estimate, mean } from "../src/engine.ts";

const k = 10;
const read = (name) => JSON.parse(readFileSync(new URL("../" + name, import.meta.url), "utf8"));
const round = (value) => Number(value.toFixed(6));

function skillProfiles(employment, catalog) {
	const roles = new Map(catalog.occupations.map((role) => [role.nem_code, role]));
	const profiles = new Map();
	const linked = new Set();
	for (const cell of employment.cells) {
		if (!cell.links?.length) continue;
		const role = roles.get(cell.id);
		const id = cell.id + ".00";
		if (!role || linked.has(id) || cell.links.length !== 1 || cell.links[0] !== "onet/" + id) {
			throw new Error("Expected one reviewed employment link for " + cell.id);
		}
		linked.add(id);
		if (role.imputed !== false) continue;
		if (role.importance.length !== 17 ||
			!role.importance.every((v) => Number.isFinite(v) && v >= 1 && v <= 5)) {
			throw new Error("Invalid or incomplete BLS skill profile for " + cell.id);
		}
		profiles.set(id, role.importance);
	}
	return profiles;
}

// Scores are never inspected when choosing neighbors. Sorting by the sum
// of squared differences gives the same ranks as Euclidean distance.
const distance = (a, b) => a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0);

export function predict(target, cohort) {
	const donors = cohort.filter((row) => row.key !== target.key);
	if (donors.length < k) return null;
	const nearest = donors
		.map((row) => ({ row, distance: distance(target.profile, row.profile) }))
		.sort((a, b) => a.distance - b.distance || (a.row.key < b.row.key ? -1 : 1))
		.slice(0, k)
		.map(({ row }) => row);
	const score = estimate(nearest).score;
	const values = donors.map((row) => row.event.score).sort((a, b) => a - b);
	const middle = Math.floor(values.length / 2);
	const median = (values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2;
	return { score, baseline: mean(values), median, neighbors: nearest.map((row) => row.key) };
}

function errors(rows) {
	if (!rows.length) return null;
	const mae = mean(rows.map((row) => Math.abs(row.score - row.observed)));
	const baselineMae = mean(rows.map((row) => Math.abs(row.baseline - row.observed)));
	const medianMae = mean(rows.map((row) => Math.abs(row.median - row.observed)));
	return {
		count: rows.length,
		mae: round(mae),
		baselineMae: round(baselineMae),
		medianBaselineMae: round(medianMae),
		maeReduction: round(baselineMae - mae),
		bias: round(mean(rows.map((row) => row.score - row.observed))),
	};
}

function evaluate(map, profiles) {
	const cohort = [];
	const seen = new Set();
	let observed = 0;
	let study;
	for (const { id, events } of map.cells) {
		if (seen.has(id)) throw new Error("Duplicate occupation " + id);
		seen.add(id);
		const direct = (events ?? []).filter((event) => !event.estimated);
		if (!direct.length) continue;
		const event = direct[0];
		if (!study) study = event;
		if (direct.length !== 1 || !event.date || !event.model ||
			event.date !== study.date || event.model !== study.model ||
			!Number.isFinite(event.score) || event.score < 0 || event.score > 1 ||
			!Number.isInteger(event.n) || event.n <= 0) {
			throw new Error("Expected one dated, same-system study measurement per job in " + map.id);
		}
		observed++;
		if (profiles.has(id)) {
			cohort.push({ key: map.id + "/" + id, profile: profiles.get(id), event });
		}
	}
	if (cohort.length <= k) throw new Error("Insufficient eligible jobs for " + map.id);
	const folds = cohort.map((target) => ({
		...predict(target, cohort),
		observed: target.event.score,
		n: target.event.n,
	}));
	return {
		map: map.id,
		source: map.source,
		system: study.model,
		date: study.date,
		observed,
		excluded: observed - folds.length,
		coverage: round(folds.length / observed),
		...errors(folds),
		atLeastFiveAssignments: errors(folds.filter((row) => row.n >= 5)),
	};
}

export function backtest() {
	const profiles = skillProfiles(read("data/maps/employment.json"),
		read("research/atlas-2026-12-29/data/Capability-Maps.json").employment);
	return {
		ok: true,
		method: "Leave one occupation out, separately by difficulty. Use engine.estimate on the 10 nearest other jobs by Euclidean distance over 17 BLS skills.",
		baseline: "Mean score of all other eligible occupations at the same difficulty. The median of the same donors is an additional reference.",
		cohort: "Direct observations with one reviewed employment link and non-imputed BLS ratings.",
		units: "Fractions, equal weight per occupation. Coverage is evaluated jobs divided by jobs with observed scores. MAE reduction is mean baseline MAE minus proxy MAE.",
		limitations: "Same-study simulated computer work, AI-graded. Tests this skill proxy only. It cannot validate the other maps, unmeasured jobs, real-world automation or future performance.",
		results: ["onet", "demanding"].map((id) => evaluate(read("data/maps/" + id + ".json"), profiles)),
	};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		console.log(JSON.stringify(backtest()));
	} catch (error) {
		console.log(JSON.stringify({ ok: false, error: error.message }));
		process.exitCode = 1;
	}
}
