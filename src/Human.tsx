import type { AtlasMap, Database, Family, Query, Result } from "./engine";
import { matches, audiences, referenceFor } from "./engine";
import type { Text } from "./i18n";
import type { Item } from "./presentation";
import "./human.css";

export function referenceChoices(map: AtlasMap): readonly Family[] {
	return map.id === "professions" ? audiences : ["mean", "p50", "p90", "ratio", "raw"];
}

export function referenceName(family: Exclude<Family, "raw">, { t, locale }: Text) {
	if (family === "work") return t.taskRef;
	if (family === "sample") return t.sampleBest;
	if (family === "elite") return t.champions;
	if (family === "pro") return t.professionals;
	if (family === "team") return t.teams;
	if (family === "contest") return t.contests;
	if (family === "assisted") return t.assisted;
	if (family === "p50" || family === "p90") return t[family];
	if (locale === "zh-Hans") return "参测者均分";
	if (locale === "zh-Hant") return "參測者均分";
	if (locale === "en") return "Human mean";
	return t.mean;
}

export function referenceLabel(family: Family, text: Text) {
	if (family === "raw") return text.t.raw;
	return `AI ${family === "ratio" ? "÷" : "−"} ${referenceName(family, text)}`;
}

export function ReferenceSelect({
	map,
	db,
	query,
	text,
	change,
	compact,
}: {
	map: AtlasMap;
	db: Database;
	query: Query;
	text: Text;
	change: (value: Family) => void;
	compact?: boolean;
}) {
	const eligible = map.cells.filter((cell) =>
		db
			.get(map.id + "/" + cell.id)
			?.cell.events?.some(
				(e) =>
					e.date <= query.date && matches(query.system, e.model) && !(query.strict && e.estimated),
			),
	);
	return (
		<select
			className={compact ? "referenceSelect" : undefined}
			aria-label={compact ? text.t.human : text.t.reference}
			value={query.family}
			onChange={(e) => change(e.target.value as Family)}
		>
			{referenceChoices(map).map((f) => {
				const n = eligible.filter(
					(c) =>
						f === "raw" ||
						(f === "ratio" ? (c.human?.mean ?? 0) > 0 : referenceFor(c, f) !== undefined),
				).length;
				return (
					<option key={f} value={f}>
						{map.id === "professions"
							? f === "work"
								? text.t.opponents
								: referenceName(f as Exclude<Family, "raw">, text)
							: referenceLabel(f, text)}{" "}
						· {n}
					</option>
				);
			})}
		</select>
	);
}

export function HumanLegend({ items, text: { t } }: { items: Item[]; text: Text }) {
	let estimated = 0,
		higher = 0,
		lower = 0,
		tied = 0;
	for (const {
		result: { raw, baseline, status },
	} of items) {
		if (raw === undefined || baseline === undefined) continue;
		if (status === "estimated") {
			estimated++;
			continue;
		}
		if (raw > baseline) higher++;
		else if (raw < baseline) lower++;
		else tied++;
	}
	return (
		<>
			<span className="evidence measured">
				{t.measured} <b>{higher + lower + tied}</b>
			</span>
			<span className="ahead">
				AI {t.higher} <b>{higher}</b>
			</span>
			<span className="behind">
				AI {t.lower} <b>{lower}</b>
			</span>
			{tied > 0 && (
				<span>
					= <b>{tied}</b>
				</span>
			)}
			{estimated > 0 && (
				<span className="evidence estimated">
					{t.estimated} <b>{estimated}</b>
				</span>
			)}
			<span className="evidence unknown">
				{t.unknown} <b>{items.length - higher - lower - tied - estimated}</b>
			</span>
		</>
	);
}

export function Pair({ result, family, text }: { result: Result; family: Family; text: Text }) {
	const { raw, baseline } = result;
	if (raw === undefined || baseline === undefined || family === "raw") return null;
	return (
		<div className="scorePair">
			{[raw, baseline].map((value, i) => (
				<div key={i}>
					<span>{i === 0 ? "AI" : referenceName(family, text)}</span>
					<span className="scoreBar">
						<i style={{ width: value * 100 + "%" }} />
					</span>
					<bdi>{text.pct(value, 2)}</bdi>
				</div>
			))}
		</div>
	);
}
