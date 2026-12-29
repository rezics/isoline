import { ArrowUpRight, ChevronLeft, ChevronRight, Crosshair, Plus, Minus, X } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
	history as series,
	contributors,
	type AtlasMap,
	type Query,
	type Row,
	type Sample,
} from "./engine";
import { readPart, type Evidence, type Release } from "./data";
import type { Text } from "./i18n";
import { format, type Item } from "./presentation";
import { useState } from "react";
const repo = "https://github.com/rezics/isoline";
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
function Credit({ value }: { value: string }) {
	return (
		<>
			{value.split(/(https:\/\/[^\s·)]+)/g).map((chunk, i) =>
				chunk.startsWith("https://") ? (
					<Link key={i} href={chunk.replace(/[.,]$/, "")}>
						{chunk.split("/")[2]}
					</Link>
				) : (
					chunk
				),
			)}
		</>
	);
}
export function Sources({ text, data, map }: { text: Text; data: Release; map: AtlasMap }) {
	const { t, label } = text;
	const [notes, setNotes] = useState<Evidence["supplement"]>();
	useEffect(() => {
		readPart<Evidence>(data.atlas.hash)
			.then((e) => setNotes(e.supplement))
			.catch(() => setNotes([]));
	}, [data]);
	return (
		<>
			<p>{t.sourceNote}</p>
			{map.id === "frontier" && <p>{t.snapshotNote}</p>}
			<p className="small">
				{t.version} · <code>{data.id.slice(0, 16)}</code> · {data.to} UTC
			</p>
			{[map, ...data.maps.filter((m) => m.id !== map.id)]
				.filter((m) => m.id !== "custom")
				.map((m, i) => (
					<details key={m.id} className="srcDoc" open={i === 0}>
						<summary>
							{label(m.name)} <small>· {m.cells.length}</small>
						</summary>
						<p>{label(m.about)}</p>
						<Link href={m.source}>{t.source}</Link>
						<p className="small">
							<Credit value={m.credit} />
						</p>
						{m.id === "benchmarks" && (
							<small>
								{data.count.toLocaleString(text.locale)} · {data.source.collectedAt.slice(0, 10)}{" "}
								UTC · {data.undated} {t.unknown}
							</small>
						)}
						{["academic", "research", "subjects", "engineering", "math", "livebench"].includes(
							m.id,
						) && <Link href={repo + "/tree/main/data/science"}>{t.credits}</Link>}
					</details>
				))}
			<h3>{t.origin}</h3>
			<Link href={repo + "/tree/main/research/atlas-2026-12-29"}>
				AI Capability Atlas · {data.atlas.snapshot}
			</Link>
			{notes?.map((n) => (
				<div className="entry" key={n.id}>
					<h4>
						{t.supplement} · {n.series}
					</h4>
					<p>
						{label(n.subject)} · {label(n.metric)} · {n.value}
						{n.unit} · {label(n.scope)}
					</p>
					<Link href={n.url}>
						{n.locator} · {n.date}
					</Link>
				</div>
			))}
		</>
	);
}
export function Method({ text }: { text: Text }) {
	const { t } = text;
	return (
		<>
			<h3>{t.read}</h3>
			<p>{t.readBody}</p>
			<h3>{t.units}</h3>
			<p>{t.unitsBody}</p>
			<p className="small">
				<b>{t.level}</b> · {t.cellMean} ({t.measured} + {t.estimated})
			</p>
			<h3>{t.estimated}</h3>
			<p>{t.estimateRule}</p>
			<p>{t.notHuman}</p>
			<Link href={repo + "/blob/main/docs/backtest.md"}>
				{t.estimated} · {text.label("Occupational skills")} · MAE
			</Link>
			<h3>{t.time}</h3>
			<p>{t.snapshotNote}</p>
			<p>{t.timeBody}</p>
			<p>{t.datesNote}</p>
			<Link href={repo + "/blob/main/docs/methodology.md"}>{t.method}</Link>
		</>
	);
}
export function About({ text }: { text: Text }) {
	return (
		<>
			<div className="wordmark">
				<img src="/isoline.svg" width={52} alt="" />
				ISOLINE
			</div>
			<h3>{text.t.tagline}</h3>
			<p>{text.t.intro}</p>
			<Link href={repo}>{text.t.repository}</Link>
			<h3>{text.t.credits}</h3>
			<p>
				<Link href="https://github.com/rezics">REZICS</Link> ·{" "}
				<Link href="https://www.dictionaryofcolorcombinations.com/#combination-263">
					Sanzo Wada · 263
				</Link>
			</p>
			<p className="small">Wang Jie · 人类与 AI 的工作能力对比 · 2026</p>
		</>
	);
}
function EventDetail({ sample, source, text }: { sample: Sample; source: Row; text: Text }) {
	const { t, label, pct } = text,
		{ event: e } = sample;
	return (
		<div className="event">
			<b>
				{label(source.cell.label)} · {pct(e.score)}
			</b>
			<p>
				<bdi>{e.model}</bdi>
				<br />
				<bdi>{e.date}</bdi>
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
	const earlier = history.findLast((e) => e.date < query.date),
		later = history.find((e) => e.date > query.date);
	const [all, setAll] = useState(false);
	const path = (date: string) =>
		((Date.parse(date) - Date.parse(data.from)) /
			Math.max(86400000, Date.parse(data.to) - Date.parse(data.from))) *
			236 +
		2;
	const past = history.filter((e) => e.date <= query.date);
	const scoreLabel = label(row.map.metric);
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
			<p>{scoreLabel}</p>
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
						{label(actual.cell.population!)} · n={actual.cell.humanN}
					</p>
					{(["mean", "p50", "p90"] as const).map((k) =>
						actual.cell.human?.[k] !== undefined ? (
							<p key={k}>
								{t[k]} ·{" "}
								{actual.cell.unitMax
									? number(actual.cell.human[k]! * actual.cell.unitMax) +
										" / " +
										actual.cell.unitMax
									: pct(actual.cell.human[k]!)}
							</p>
						) : null,
					)}
					{actual.cell.unitMax && result.raw != null && (
						<p>
							AI · {number(result.raw * actual.cell.unitMax)} / {actual.cell.unitMax}
						</p>
					)}
					<Link href={actual.cell.humanUrl!}>{t.source}</Link>
				</div>
			)}
			{result.status === "unknown" && <p>{t.noData}</p>}
			{result.status === "estimated" && (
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
								title={row.cell.links?.length ? t.earlier : t.previousRecord}
								disabled={!earlier}
								onClick={() => earlier && jump(earlier.date)}
							>
								<ChevronLeft />
							</button>
							<button
								title={row.cell.links?.length ? t.later : t.nextRecord}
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
