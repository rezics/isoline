import { useState } from "react";
import { ArrowUpRight, History, Search } from "lucide-react";
import {
	audiences,
	milestone,
	reportDay,
	type Audience,
	type MapCell,
	type Observation,
	type Query,
} from "./engine";
import { referenceName } from "./Human";
import type { Text } from "./i18n";
import { format, type Item } from "./presentation";
import "./professions.css";

type Entry = NonNullable<ReturnType<typeof milestone>>;
type Context = { text: Text; query: Query; items: Item[] };

function titles({ t }: Text) {
	return {
		crossed: t.firstLead,
		ahead: t.alreadyAhead,
		behind: t.noLead,
		estimate: t.plotEstimate,
	};
}
function leads({ items }: Context) {
	return items.flatMap((item, index) => {
		const result = item.lead;
		return result ? [{ ...result, item, index }] : [];
	});
}

export function LeadButton(props: Context & { show: () => void }) {
	const count = leads(props).filter((x) => x.state === "crossed" || x.state === "ahead").length;
	return (
		<button className="leadButton" onClick={props.show} title={props.text.t.milestones}>
			<History size={15} />
			<span>{props.text.t.milestones}</span>
			<bdi>{count}</bdi>
		</button>
	);
}

function taskTitle(item: Item) {
	return item.name === item.group ? item.name : item.group + " · " + item.name;
}

export function LeadBrowser(
	props: Context & {
		choose: (index: number) => void;
		change: (audience: Audience) => void;
	},
) {
	const { query, text, choose, change } = props;
	const { t } = text;
	const [term, search] = useState("");
	const [field, setField] = useState("");
	const [filter, select] = useState<Entry["state"]>();
	const rows = leads(props);
	const names = titles(text);
	const order = ["crossed", "ahead", "behind", "estimate"] as const;
	const groups = [...new Set(rows.map((r) => r.item.group))];
	const selected = rows.filter(
		({ item, event }) =>
			(!field || item.group === field) &&
			[
				taskTitle(item),
				item.row.cell.label,
				item.row.cell.group,
				item.row.cell.population,
				referenceName(item.row.cell.opponent!.kind, text),
				item.key,
				text.label(item.row.cell.population!),
				event.model,
				item.row.cell.humanRef,
			]
				.join(" ")
				.toLocaleLowerCase()
				.includes(term.toLocaleLowerCase().trim()),
	);
	const visible = selected.filter((r) => !filter || r.state === filter);
	return (
		<section className="leads">
			<div className="leadToolbar">
				<label>
					<Search size={16} />
					<input
						type="search"
						aria-label={t.search}
						placeholder={t.search}
						value={term}
						onChange={(e) => search(e.target.value)}
					/>
				</label>
				<select
					aria-label={t.opponents}
					value={query.family}
					onChange={(e) => {
						setField("");
						select(undefined);
						change(e.target.value as Audience);
					}}
				>
					{audiences.map((f) => (
						<option key={f} value={f}>
							{f === "work" ? t.opponents : referenceName(f, text)}
						</option>
					))}
				</select>
				<select value={field} aria-label={t.group} onChange={(e) => setField(e.target.value)}>
					<option value="">{t.allFields}</option>
					{groups.map((g) => (
						<option key={g}>{g}</option>
					))}
				</select>
			</div>
			<p className="small">
				<bdi>{query.date}</bdi> · {query.system || t.best} · {t.leadNote}
			</p>
			<div className="leadTotals">
				{order.map((state) => (
					<button
						key={state}
						className={state}
						aria-pressed={filter === state}
						onClick={() => select(state === filter ? undefined : state)}
					>
						<bdi>{selected.filter((x) => x.state === state).length}</bdi>
						{names[state]}
					</button>
				))}
			</div>
			{!visible.length && <p>{t.noData}</p>}
			{order.map((state) => {
				const group = visible
					.filter((x) => x.state === state)
					.sort(
						(a, b) =>
							(state === "crossed" || state === "ahead"
								? a.event.date.localeCompare(b.event.date)
								: 0) || b.event.score - b.threshold - (a.event.score - a.threshold),
					);
				if (!group.length) return null;
				return (
					<section key={state} className={"leadSection " + state}>
						<h3>
							{names[state]} · {group.length}
						</h3>
						{group.map(({ index, item, event, prior, threshold }) => {
							const diff = event.score - threshold;
							return (
								<button
									key={item.key}
									className="leadRow"
									onClick={() => choose(index)}
									data-task={item.key}
								>
									<span className="leadDate">
										{prior && <small>{reportDay(prior)} →</small>}
										<bdi>{reportDay(event)}</bdi>
									</span>
									<span className="leadTask">
										<strong>
											{item.name}
											{query.family === "sample" && " · " + t.sampleBest}
										</strong>
										<small>
											{text.label(item.row.cell.population!)} · {t.taskRef}{" "}
											<bdi>{referencePoints(item.row.cell, threshold, text)}</bdi>
										</small>
									</span>
									<span className="leadSystem">
										<bdi>{event.model}</bdi>
										<small>
											{prior && (
												<>
													<bdi>{points(item.row.cell, prior.score, text)}</bdi> →{" "}
												</>
											)}
											<bdi>
												{event.estimated ? "≈" : ""}
												{points(item.row.cell, event.score, text)}
											</bdi>
										</small>
									</span>
									<bdi className={diff > 0 ? "positive" : diff < 0 ? "negative" : ""}>
										{event.estimated ? "≈" : ""}
										{diff === 0 && !event.estimated ? "= " + t.ties : format(text, "work", diff)}
									</bdi>
									<ArrowUpRight size={14} />
								</button>
							);
						})}
					</section>
				);
			})}
		</section>
	);
}

function points(cell: MapCell, value: number, text: Text) {
	return cell.unitMax
		? text.number(cell.unitMax * value) + " / " + cell.unitMax
		: text.pct(value, 2);
}

// A parity line is a proportion of possible points. Showing half a
// participant would give it the appearance of a person's observed score.
function referencePoints(cell: MapCell, value: number, text: Text) {
	return value === 0.5 && (cell.opponent?.kind === "pro" || cell.opponent?.kind === "elite")
		? text.pct(value, 2)
		: points(cell, value, text);
}

export function LeadDetail({
	item,
	query,
	text,
	jump,
	changeRef,
}: {
	item: Item;
	query: Query;
	text: Text;
	jump: (day: string) => void;
	changeRef: (value: Audience) => void;
}) {
	const { t, label } = text;
	const cell = item.row.cell;
	const ref = cell.opponent!;
	const mark = item.lead;
	const best = milestone(cell, { ...query, family: "sample" });
	const names = titles(text);
	const usingBest = query.family === "sample";
	const line = (event: Observation, caption: string) => (
		<div className="leadEvidence">
			<button className="leadJump" title={t.openDate} onClick={() => jump(event.date)}>
				<span>
					{caption} · <bdi>{reportDay(event)}</bdi> <ArrowUpRight size={12} />
				</span>
				<b>
					<bdi>{event.model}</bdi> ·{" "}
					<bdi>
						{event.estimated ? "≈" : ""}
						{points(cell, event.score, text)}
					</bdi>
				</b>
			</button>
			{event.url && (
				<a
					href={event.url}
					target="_blank"
					rel="noreferrer"
					title={event.ref}
					aria-label={t.source + " · " + event.model}
				>
					<ArrowUpRight size={15} />
				</a>
			)}
		</div>
	);
	const e = item.result.samples[0]?.event;
	return (
		<div className="leadDetail">
			<div className="versus">
				<small>
					{t.opponent} · {usingBest ? t.sampleBest : referenceName(ref.kind, text)}
				</small>
				<strong>
					{label(cell.population!)} {cell.humanN && <bdi> · n={cell.humanN}</bdi>}
				</strong>
				{!mark ? (
					<p>{t.unpaired}</p>
				) : (
					<>
						{mark.prior && line(mark.prior, t.priorReport)}
						{line(mark.event, names[mark.state])}
						{e && e.score > mark.event.score && line(e, t.best)}
					</>
				)}
				{mark && cell.unitMax && item.result.raw != null && (
					<small>
						AI · {points(cell, item.result.raw, text)}　{t.taskRef} ·{" "}
						{referencePoints(cell, mark.threshold, text)}
					</small>
				)}
				{ref.best != null && (
					<button className="alternateRef" onClick={() => changeRef(usingBest ? "work" : "sample")}>
						<span>
							{usingBest ? referenceName(ref.kind, text) : t.sampleBest} ·{" "}
							{points(cell, usingBest ? ref.value : ref.best, text)} →
						</span>
						{!usingBest && best && (
							<small>
								{names[best.state]}
								{best.state === "crossed" ? " · " + reportDay(best.event) : ""}
							</small>
						)}
					</button>
				)}
				{mark && cell.teamScores && (
					<small>
						{t.teams} · {cell.teamScores.join(" / ")}
					</small>
				)}
				{e?.win != null && e.tie != null && (
					<div className="verdict">
						<div>
							<i style={{ width: e.win * 100 + "%" }} />
							<i style={{ width: e.tie * 100 + "%" }} />
						</div>
						<small>
							{e.estimated ? "≈ " : ""}
							{t.wins} {text.pct(e.win)} · {t.ties} {text.pct(e.tie)} · {t.losses}{" "}
							{text.pct(1 - e.win - e.tie)}
						</small>
					</div>
				)}
				<a href={cell.humanUrl} target="_blank" rel="noreferrer">
					{t.taskRef} · {t.source} ↗
				</a>
			</div>
		</div>
	);
}
