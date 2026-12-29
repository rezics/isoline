import { ArrowUpRight, ChevronLeft, ChevronRight, Crosshair, Plus, Minus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LeadDetail } from "./Professions";
import {
	reportDay,
	referenceFor,
	type Audience,
	history as series,
	contributors,
	type Query,
	type Row,
	type Sample,
} from "./engine";
import type { Release } from "./data";
import type { Text } from "./i18n";
import { batches } from "./trends";
import { Reports } from "./Progress";
import { Pair, referenceLabel } from "./Human";
import { format, type Item } from "./presentation";
export function Modal({
	title,
	close,
	children,
	wide = false,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
	wide?: boolean;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	return (
		<dialog
			ref={ref}
			aria-label={title}
			className={wide ? "wide" : ""}
			onCancel={close}
			onClick={(e) => {
				if (e.target === ref.current) close();
			}}
		>
			<div>
				<header>
					<h2>{title}</h2>
					<button aria-label={title + " ×"} onClick={close}>
						<X size={18} />
					</button>
				</header>
				<div className="prose">{children}</div>
			</div>
		</dialog>
	);
}
export function Link({ href, children }: { href: string; children: ReactNode }) {
	if (!href.startsWith("https://")) return <span>{children}</span>;
	return (
		<a href={href} target="_blank" rel="noreferrer">
			{children}
			<ArrowUpRight size={13} />
		</a>
	);
}
function EventDetail({ sample, source, text }: { sample: Sample; source: Row; text: Text }) {
	const { t, label, pct } = text,
		{ event: e } = sample;
	return (
		<div className="event">
			<b>
				{label(source.cell.label)} · {pct(e.score, source.cell.human ? 2 : 1)}
			</b>
			<p>
				<bdi>{e.model}</bdi>
				<br />
				<bdi>{reportDay(e)}</bdi>
				{e.n != null && (
					<>
						{" "}
						· {t.samples} {e.n}
					</>
				)}
			</p>
			<Link href={e.url ?? source.map.source}>{label(source.map.name)}</Link>
			<p className="small">
				<bdi>{e.ref}</bdi>
			</p>
		</div>
	);
}
export function Inspector({
	item,
	text,
	data,
	query,
	close,
	focus,
	selected,
	change,
	jump,
	changeRef,
	source,
	go,
}: {
	item: Item;
	text: Text;
	data: Release;
	query: Query;
	close: () => void;
	focus?: () => void;
	selected: boolean;
	change: () => void;
	jump: (day: string) => void;
	changeRef: (ref: Audience) => void;
	source: () => void;
	go: (r: Row) => void;
}) {
	const { t, label, pct, number } = text;
	const { row, result, previous } = item;
	const frontier = row.map.id === "frontier";
	const actual = row.cell.direct ? (data.db.get(row.cell.direct) ?? row) : row;
	const history = useMemo(
		() =>
			series(data.db, row, {
				system: query.system,
				strict: query.strict,
				family: query.family,
				date: data.to,
				timeline: frontier,
			}),
		[data, row, query.system, query.strict, query.family, frontier],
	);
	const graphLabel = row.cell.links?.length
		? t.estimated + " · " + (frontier ? t.timeSeries : t.timeline)
		: t.records;
	const graphY = (score: number) =>
		44 -
		40 *
			(query.family === "ratio"
				? score / (1 + score)
				: query.family === "raw"
					? score
					: 0.5 + score * 0.5);
	const days = useMemo(
		() =>
			(row.map.id === "human" || row.cell.opponent) && history.length
				? batches(row.cell, { ...query, date: data.to })
				: [],
		[row, query, data.to, history],
	);
	const available = days.length ? days.map((d) => d.event) : history;
	const earlier = available.findLast((e) => e.date < query.date),
		later = available.find((e) => e.date > query.date);
	const [all, setAll] = useState(false);
	const start = history[0]?.date ?? data.from;
	const path = (date: string) =>
		((Date.parse(date) - Date.parse(start)) /
			Math.max(86400000, Date.parse(data.to) - Date.parse(start))) *
			236 +
		2;
	const past = history.filter((e) => e.date <= query.date);
	const scoreLabel =
		query.family === "raw" ? label(row.map.metric) : referenceLabel(query.family, text);
	return (
		<aside className="inspector" aria-label={t.details}>
			<div className="section">
				<span className="eyebrow">{item.group}</span>
				<button title={t.close} onClick={close}>
					<X />
				</button>
			</div>
			<h2>{item.name}</h2>
			<div className="value">
				<bdi>{item.display}</bdi>
			</div>
			<span className={"evidence " + item.status}>{t[item.status]}</span>
			{item.older && <small> · {t.older}</small>}
			{previous && (
				<p>
					{t.baseline} <bdi>{format(text, query.family, previous.score)}</bdi> → {t.current}{" "}
					<bdi>{format(text, query.family, result.score)}</bdi>
				</p>
			)}
			<p>
				{scoreLabel}
				{query.family !== "raw" && query.family !== "ratio" && " · " + t.unitPoints}
			</p>
			<Pair result={result} family={query.family} text={text} />
			{row.cell.opponent && query.family !== "raw" && (
				<LeadDetail item={item} query={query} text={text} jump={jump} changeRef={changeRef} />
			)}
			{days.length > 0 && (!row.cell.opponent || days.length > 1) && (
				<Reports days={days.filter((d) => d.event.date <= query.date)} text={text} jump={jump} />
			)}
			{frontier && !!row.cell.links?.length && <p className="small">{t.snapshotNote}</p>}
			{row.cell.detail && <p>{label(row.cell.detail)}</p>}
			{row.cell.weight != null && (
				<p>
					{t.weight} · {number(row.cell.weight)} {row.map.id === "employment" ? t.unitJobs : null}
				</p>
			)}
			{actual.cell.human && (
				<div className="event">
					<b>{t.human}</b>
					<p>
						{label(actual.cell.population!)}
						{actual.cell.humanN != null && (
							<bdi> · n={actual.cell.humanN.toLocaleString(text.locale)}</bdi>
						)}
					</p>
					{(["mean", "p50", "p90"] as const).map((k) =>
						actual.cell.human?.[k] !== undefined ? (
							<p key={k}>
								{t[k]} ·{" "}
								{actual.cell.unitMax
									? number(actual.cell.human[k]! * actual.cell.unitMax) +
										" / " +
										actual.cell.unitMax
									: pct(actual.cell.human[k]!, 2)}
							</p>
						) : null,
					)}
					{actual.cell.unitMax && result.raw != null && (
						<p>
							AI · {number(result.raw * actual.cell.unitMax)} / {actual.cell.unitMax}
						</p>
					)}
					<Link href={actual.cell.humanUrl!}>{t.source}</Link>
					{actual.cell.humanRef && (
						<p className="small">
							<bdi>{actual.cell.humanRef}</bdi>
						</p>
					)}
				</div>
			)}
			{result.status === "unknown" && (
				<p>
					{query.family !== "raw" && referenceFor(actual.cell, query.family) === undefined
						? t.human + " · " + t.unknown
						: t.noData}
				</p>
			)}
			{result.status === "estimated" && !row.cell.opponent && (
				<>
					<p>{t.proxy}</p>
					{result.range && (
						<p>
							{t.spread} · {pct(result.range[0])} – {pct(result.range[1])}
						</p>
					)}
					<h4>
						{t.estSources} · {result.samples.length} /{" "}
						{contributors(data.db, row, query.timeline).length}
					</h4>
				</>
			)}
			{result.samples.slice(0, all ? undefined : 4).map((s) => {
				const src = data.db.get(s.key)!;
				return (
					<div key={s.key}>
						<EventDetail sample={s} source={src} text={text} />
						{s.key !== row.path && (
							<button className="textLink" onClick={() => go(src)}>
								{t.openMap} →
							</button>
						)}
					</div>
				);
			})}
			{!all && result.samples.length > 4 && (
				<button className="textLink" onClick={() => setAll(true)}>
					{t.showAll}
				</button>
			)}
			{history.length > 0 && (
				<div className={"history" + (row.cell.links?.length ? " proxyHistory" : "")}>
					<div className="section">
						{graphLabel}
						<div dir="ltr">
							<button
								title={row.cell.links?.length || days.length ? t.earlier : t.previousRecord}
								disabled={!earlier}
								onClick={() => earlier && jump(earlier.date)}
							>
								<ChevronLeft />
							</button>
							<button
								title={row.cell.links?.length || days.length ? t.later : t.nextRecord}
								disabled={!later}
								onClick={() => later && jump(later.date)}
							>
								<ChevronRight />
							</button>
						</div>
					</div>
					{past[0] && (
						<svg viewBox="0 0 240 48" role="img" aria-label={graphLabel}>
							<path d="M0 4H240 M0 24H240 M0 44H240" stroke="#d9dcd3" />
							<path
								d={
									"M" +
									path(past[0].date) +
									" " +
									graphY(past[0].score) +
									past
										.slice(1)
										.map((e) => " H" + path(e.date) + " V" + graphY(e.score))
										.join("") +
									" H" +
									path(query.date)
								}
								fill="none"
								stroke="currentColor"
								strokeDasharray={row.cell.links?.length ? "4 2" : undefined}
								strokeWidth="1.8"
							/>
							{past.map((e, i) => (
								<circle key={i} cx={path(e.date)} cy={graphY(e.score)} r="2" fill="currentColor" />
							))}
						</svg>
					)}
				</div>
			)}
			<div className="actions">
				{focus && (
					<button title={t.focus} onClick={focus}>
						<Crosshair />
					</button>
				)}
				<button onClick={change} title={selected ? t.remove : t.add}>
					{selected ? <Minus /> : <Plus />}
					{t.custom}
				</button>
				<button onClick={source}>{t.sources}</button>
			</div>
		</aside>
	);
}
