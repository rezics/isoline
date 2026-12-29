import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	BookOpen,
	Boxes,
	ChevronDown,
	Database,
	Globe2,
	Info,
	Link2,
	Map as MapIcon,
	Mountain,
	Search,
	SlidersHorizontal,
	Table2,
	ArrowLeftRight,
	SquareStack,
	Minus,
	Layers,
	RotateCcw,
} from "lucide-react";
import { load, monthEnd, validDay, type Release } from "./data";
import { customMap, provider, matches, type AtlasMap, type Family, type Row } from "./engine";
import {
	evidenceRows,
	inventory,
	present,
	referencePlane,
	type Compare,
	type Item,
} from "./presentation";
import { maxOffset, type Frame } from "./terrain";
import type { MapControls } from "./scene";
import { machine, options, type Text } from "./i18n";
import { Modal, Inspector } from "./Info";
import { About, Method, Sources } from "./Pages";
import { useNavigation, useRoute, type Route } from "./navigation";
import { LeadBrowser, LeadButton } from "./Professions";
import { HumanLegend, ReferenceSelect, referenceLabel, referenceChoices } from "./Human";
import { Viewer, Finder } from "./Viewer";
import { Timeline } from "./Timeline";
import { baseline, recordDates } from "./replay";
import { Share } from "./Share";
import { ProgressButton, ProgressPanel, trendLabels } from "./Progress";
import { progress, changes } from "./trends";
type Panel =
	| "milestones"
	| "timeSeries"
	| "share"
	| "allMaps"
	| "filters"
	| "compare"
	| "language"
	| "custom"
	| null;
const modes = ["terrain", "contours", "columns", "table"] as const;
const icons = [Mountain, Layers, Boxes, Table2];
type Mode = (typeof modes)[number];
function readCollection(raw: string | null): Record<string, number> {
	try {
		return Object.fromEntries(
			Object.entries(JSON.parse(raw ?? "{}") as Record<string, number>)
				.filter(([key, n]) => key.includes("/") && typeof n === "number" && n >= 1 && n <= 1000)
				.slice(0, 32),
		);
	} catch {
		return {};
	}
}
function ModelChoice({
	choices,
	choice,
	change,
	text,
}: {
	choices: string[];
	choice: string;
	change: (name: string) => void;
	text: Text;
}) {
	const vendors = [...new Set(choices.map(provider).filter(Boolean))].sort();
	return (
		<select aria-label={text.t.model} value={choice} onChange={(e) => change(e.target.value)}>
			<option value="">{text.t.best}</option>
			{choice && !choices.some((name) => matches(choice, name)) && (
				<option value={choice}>{choice}</option>
			)}
			{vendors.length > 0 && (
				<optgroup label={text.t.provider}>
					{vendors.map((o) => (
						<option key={o} value={"@" + o}>
							{o}
						</option>
					))}
				</optgroup>
			)}
			<optgroup label={text.t.systems}>
				{choices.map((c) => (
					<option key={c}>{c}</option>
				))}
			</optgroup>
		</select>
	);
}
function normalizeDay(raw: string | null, data: Release, monthly: boolean) {
	// A link from before the first observation must never show today's scores.
	const d = raw && validDay(raw) && raw <= data.to ? raw : data.to;
	return monthly ? (monthEnd(d) > data.to ? data.to : monthEnd(d)) : d;
}
type AppProps = { data: Release; text: Text };
export function App(props: AppProps) {
	const route = useRoute(props.text);
	return <Workspace key={route.visit} {...props} route={route} />;
}
function Workspace({ data, text, route }: AppProps & { route: Route }) {
	const params = useMemo(() => new URLSearchParams(location.search), []);
	const { t, label, locale, pct } = text;
	const [selection, setSelection] = useState(() => {
		let raw = params.get("collection");
		if (raw === null)
			try {
				raw = localStorage.getItem("isoline.collection");
			} catch {
				/* Storage may be disabled. */
			}
		return readCollection(raw);
	});
	const custom = useMemo(() => customMap(data.db, selection), [data, selection]);
	const entries = custom.cells.length;
	const [id, setId] = useState(
		params.get("map") ?? (params.get("view") === "runs" ? "benchmarks" : data.maps[0]!.id),
	);
	const map =
		(id === "custom" && entries ? custom : data.maps.find((m) => m.id === id)) ?? data.maps[0]!;
	const [mode, view] = useState<Mode>(
		(params.get("mode") === "blocks" ? "columns" : modes.find((m) => m === params.get("mode"))) ??
			(params.get("flat") === "1"
				? "table"
				: params.get("view") === "runs" || map.defaultReference
					? "columns"
					: "terrain"),
	);
	const [failed, setFailed] = useState(false);
	const table = mode === "table" || failed;
	const [plane, setPlane] = useState(params.get("plane") !== "off");
	const [fixed, setFixed] = useState(params.get("level") === "midpoint");
	const [base, setBase] = useState(params.get("base") === "1");
	const [gap, setGap] = useState(() => Math.min(3, Math.max(0.2, Number(params.get("gap")) || 1)));
	const [offset, setOffset] = useState(() =>
		Math.min(maxOffset, Math.max(-maxOffset, Math.round(Number(params.get("offset"))) || 0)),
	);
	const [monthly, setMonthly] = useState(params.get("step") !== "day");
	const [picked, setDate] = useState(() => normalizeDay(params.get("date"), data, monthly));
	// The landing view is the full atlas. Explicit dates are replay frames.
	// Existing pinned links without a basis retain their original evidence.
	const [snapshot, setSnapshot] = useState(() =>
		params.has("basis")
			? params.get("basis") === "snapshot"
			: !params.has("date") || params.has("release"),
	);
	const seek = useCallback((day: string) => {
		setSnapshot(false);
		setDate(day);
	}, []);
	const [selected, select] = useState(params.get("task") ?? "");
	const [playing, play] = useState(false);
	const [overhead, setOverhead] = useState(params.get("top") === "1");
	const [smooth, setSmooth] = useState(() => {
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
		const preference = params.get("playback");
		if (preference) return preference !== "records";
		try {
			return localStorage.getItem("isoline.playback") !== "records";
		} catch {
			return true;
		}
	});
	function playback(value: boolean) {
		setSmooth(value);
		try {
			localStorage.setItem("isoline.playback", value ? "smooth" : "records");
		} catch {
			/* Playback still works without storage. */
		}
	}
	const [strict, measured] = useState(params.get("evidence") === "measured");
	const [model, system] = useState(params.get("system") ?? "");
	const [family, scale] = useState<Family>(
		referenceChoices(map).find((f) => f === params.get("ref")) ?? map.defaultReference ?? "raw",
	);
	const [panel, setPanel] = useState<Panel>(
		route.page === "atlas" && map.id === "professions" && params.get("milestones") === "1"
			? "milestones"
			: null,
	);
	const previousPage = useRef(route.page);
	const [draft, setDraft] = useState(params.get("release2") ?? "");
	const [secondary, other] = useState<Release>();
	const [waiting, setWaiting] = useState(false);
	const [problem, issue] = useState(false);
	const [comparison, setComparison] = useState<Compare | undefined>(() => {
		const date2 = params.get("date2"),
			system2 = params.get("system2");
		if (date2 || system2 !== null)
			return {
				mode: date2 ? "date" : "model",
				date: normalizeDay(date2, data, false),
				system: system2 ?? "",
				release: "",
			};
		return undefined;
	});
	const frontier = map.id === "frontier";
	const replay = frontier && (!snapshot || comparison?.mode === "date");
	const engine = useRef<MapControls | null>(null);
	const tableRows = useRef<Item[] | null>(null);
	function open(next: Panel) {
		play(false);
		setPanel(next);
		issue(false);
	}
	function inspect(i: number) {
		play(false);
		select(map.cells[i]?.id ?? "");
	}
	function jump(day: string) {
		play(false);
		setMonthly(false);
		seek(day);
	}
	function change(next: AtlasMap, task = "") {
		if (map.id !== next.id) {
			if (
				model &&
				!evidenceRows(data.db, next).some((r) =>
					r.cell.events?.some((e) => matches(model, e.model)),
				)
			)
				system("");
			scale(next.defaultReference ?? "raw");
			if (next.defaultReference && !table) {
				setBase(false);
				view("columns");
			}
			if (
				comparison?.mode === "model" ||
				(comparison?.mode === "release" &&
					next.id !== "custom" &&
					!secondary?.maps.some((m) => m.id === next.id))
			)
				setComparison(undefined);
		}
		setId(next.id);
		select(task);
		open(null);
	}
	function locate(r: Row) {
		change(r.map, r.cell.id);
		if (table && !failed) view("terrain");
	}
	const sources = useMemo(() => evidenceRows(data.db, map), [data, map]);
	const timedSources = useMemo(
		() => (frontier ? evidenceRows(data.db, map, true) : sources),
		[data, map, sources, frontier],
	);
	const activeSources = replay ? timedSources : sources;
	const models = useMemo(
		() =>
			[...new Set(activeSources.flatMap((r) => (r.cell.events ?? []).map((e) => e.model)))].sort(),
		[activeSources],
	);
	const selectionQuery = useMemo(
		() => ({
			system: model,
			family: map.id === "human" || map.id === "professions" ? family : ("raw" as Family),
			strict,
			timeline: replay,
		}),
		[model, family, strict, map.id, replay],
	);
	const dates = useMemo(
		() =>
			recordDates(
				map,
				data.db,
				{ ...selectionQuery, date: data.to, timeline: frontier },
				comparison,
				secondary?.db,
			),
		[map, data, selectionQuery, frontier, comparison, secondary],
	);
	// Keep an explicit historical link intact. When changing maps or filters
	// inside the atlas, advance a blank leading interval to its first score.
	const linked =
		params.has("date") &&
		normalizeDay(params.get("date"), data, monthly) === picked &&
		(params.get("map") ?? data.maps[0]?.id) === map.id;
	const date =
		!linked && dates[0] && picked < dates[0] && !(frontier && !replay)
			? normalizeDay(dates[0], data, monthly)
			: picked;
	const query = useMemo(() => ({ ...selectionQuery, date }), [selectionQuery, date]);
	const getCells = useCallback(
		(day: string) => {
			const at = { ...selectionQuery, date: day };
			return present(map, data.db, at, text, baseline(data.db, at, comparison, secondary?.db));
		},
		[data, map, selectionQuery, text, comparison, secondary],
	);
	const items = useMemo(() => getCells(date), [getCells, date]);
	const { counts, area, cellMean } = useMemo(() => inventory(items), [items]);
	const index = items.findIndex((c) => c.key === selected);
	const current = items[index];
	const delta = !!comparison;
	const trends = useMemo(
		() => (map.id === "human" && !delta ? progress(items, query) : null),
		[map.id, items, query, delta],
	);
	const batch = trends && playing ? changes(items, query) : null;
	const words = trendLabels(text);
	const record = batch?.highlight;
	const marked = index < 0 && record ? items.indexOf(record) : index;
	const workMap = data.maps.find((m) => m.id === "professions");
	const professional = map.id === "professions";
	const humanMap = data.maps.find((m) => m.id === "human");
	const paired = query.family !== "raw" && !delta ? query.family : undefined;
	const familyName =
		query.family === "raw" ? label(map.metric) : referenceLabel(query.family, text);
	const subtitle = delta ? t.delta : familyName;
	const frame = useMemo(
		() =>
			({
				cells: items,
				arrivalLabel: { date, measured: t.measured, estimated: t.estimated },
				basis: frontier ? (replay ? "timeline" : "snapshot") : undefined,
				plane,
				separation: gap,
				offset,
				baseOnly: base && mode === "terrain",
				mode: mode === "table" ? ("terrain" as const) : mode,
				delta,
				...referencePlane(cellMean, query.family, delta, fixed, text),
				meanPlane: query.family === "raw" && !delta && !fixed,
				id: map.id,
				locale,
				strict,
				selected: marked,
				smooth,
				playing,
				overhead: (mode === "columns" || mode === "terrain") && overhead,
			}) satisfies Frame,
		[
			items,
			date,
			t,
			frontier,
			replay,
			plane,
			gap,
			offset,
			base,
			mode,
			delta,
			cellMean,
			fixed,
			text,
			query.family,
			map.id,
			locale,
			strict,
			smooth,
			playing,
			overhead,
			marked,
		],
	);
	const compareLabel =
		comparison?.mode === "date"
			? comparison.date
			: comparison?.mode === "model"
				? comparison.system || t.best
				: comparison?.release.slice(0, 9);
	const collection = JSON.stringify(selection);
	const url = new URL("/", location.origin);
	url.search = new URLSearchParams({
		release: data.id,
		map: map.id,
		lang: locale,
		date,
		step: monthly ? "month" : "day",
		mode,
		...(frame.basis ? { basis: frame.basis } : {}),
		...(model ? { system: model } : {}),
		...(current ? { task: current.key } : {}),
		...(panel === "milestones" ? { milestones: "1" } : {}),
		...(strict ? { evidence: "measured" } : {}),
		...(map.id === "human" || professional ? { ref: query.family } : {}),
		...(!plane ? { plane: "off" } : {}),
		...(fixed ? { level: "midpoint" } : {}),
		...(frame.baseOnly ? { base: "1" } : {}),
		...(frame.overhead ? { top: "1" } : {}),
		playback: smooth ? "smooth" : "records",
		...(gap !== 1 ? { gap: String(gap) } : {}),
		...(offset ? { offset: String(offset) } : {}),
		...(map.id === "custom" ? { collection } : {}),
		...(comparison?.mode === "date"
			? { date2: comparison.date }
			: comparison?.mode === "model"
				? { system2: comparison.system }
				: comparison
					? { release2: comparison.release }
					: {}),
	}).toString();
	const nav = useNavigation(route, locale, url, data.maps[0]!.id, data.to);
	const { page } = route;
	const atlas = page === "atlas";
	const focusOnOpen = useRef(false);
	useEffect(() => {
		if (previousPage.current !== page) open(null);
		previousPage.current = page;
	}, [page]);
	const meta = {
		map: map.id,
		date,
		release: data.id,
		metric: familyName,
		system: model || t.best,
		basis: frame.basis ?? "",
		comparison: compareLabel ?? "",
		url: url.href,
	};
	async function compareRelease(input: string) {
		const key = input.trim().match(/^(?:.*[?&]release=)?([a-f0-9]{64})(?:&.*)?$/)?.[1];
		if (!key) {
			issue(true);
			return;
		}
		setWaiting(true);
		try {
			const prev = await load(key);
			if (!prev.maps.some((m) => m.id === map.id) && map.id !== "custom") throw new Error();
			other(prev);
			setComparison({ mode: "release", date, system: model, release: key });
			open(null);
		} catch {
			issue(true);
			setPanel("compare");
		} finally {
			setWaiting(false);
		}
	}
	useEffect(() => {
		if (draft) void compareRelease(draft);
	}, []);
	useEffect(() => {
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !panel && atlas) select("");
		};
		window.addEventListener("keydown", esc);
		return () => window.removeEventListener("keydown", esc);
	}, [panel, atlas]);
	useEffect(() => {
		try {
			if (
				!params.has("collection") ||
				collection !== JSON.stringify(readCollection(params.get("collection")))
			)
				localStorage.setItem("isoline.collection", collection);
		} catch {
			/* Links still preserve the map. */
		}
	}, [collection]);
	function setWeight(key: string, n: number) {
		const next = { ...selection };
		if (n === 0) {
			delete next[key];
		} else next[key] = Math.max(1, Math.min(n, 1000));
		if (Object.keys(next).length > 32) {
			open("custom");
			return;
		}
		setSelection(next);
		if (id === "custom" && !Object.keys(next).length) change(data.maps[0]!);
	}

	const nScored = counts.measured + counts.estimated;
	const filtersActive = !!model || strict || query.family !== (map.defaultReference ?? "raw");
	const older = paired ? items.filter((c) => c.older && c.value !== null).length : 0;
	return (
		<div className={atlas ? "app" : "page"}>
			<header className="topbar">
				<a className="brand" {...nav.link("atlas")} aria-label="ISOLINE">
					<img src="/isoline.svg" alt="" />
					<span>ISOLINE</span>
				</a>
				<span className="byline">
					by <strong>REZICS</strong>
				</span>
				<nav>
					{(
						[
							["atlas", Mountain],
							["explore", Search],
							["sources", Database],
							["method", BookOpen],
							["about", Info],
						] as const
					).map(([k, Icon]) => (
						<a
							key={k}
							className={k}
							title={t[k]}
							aria-label={t[k]}
							aria-current={page === k ? "page" : undefined}
							{...nav.link(k)}
						>
							<Icon />
							<span>{t[k]}</span>
						</a>
					))}
				</nav>
				<div className="right">
					<button
						className="lang"
						title={t.language}
						aria-label={t.language}
						onClick={() => open("language")}
					>
						<Globe2 />
						<span>
							{locale.startsWith("zh")
								? locale === "zh-Hant"
									? "繁"
									: "简"
								: locale.toUpperCase()}
						</span>
					</button>
					{atlas && (
						<button
							className="share"
							title={t.share}
							aria-label={t.share}
							onClick={() => open("share")}
						>
							<Link2 />
							<span>{t.share}</span>
						</button>
					)}
				</div>
			</header>
			{!atlas && (
				<main className={"document " + page} tabIndex={-1}>
					{page === "about" && <About data={data} text={text} nav={nav} />}
					{page === "method" && <Method text={text} />}
					{page === "sources" && (
						<Sources data={data} text={text} map={map} source={route.source} />
					)}
					{page === "explore" && (
						<>
							<div className="exploreHeader">
								<h1>{t.explore}</h1>
								<button
									className="control"
									title={t.changeMap}
									aria-haspopup="dialog"
									onClick={() => open("allMaps")}
								>
									{label(map.name)} <ChevronDown />
								</button>
								<bdi>{date}</bdi>
							</div>
							<Finder
								paired={paired}
								searchState={nav.searchState}
								text={text}
								items={items}
								select={(i) => {
									inspect(i);
									focusOnOpen.current = !table;
									const target = new URL(nav.href("atlas"), location.origin);
									target.searchParams.set("task", items[i]!.key);
									nav.navigate(target.href);
								}}
							/>
						</>
					)}
				</main>
			)}
			{atlas && (
				<>
					<main
						className={
							table
								? undefined
								: mode === "columns"
									? "blockView"
									: mode === "terrain"
										? "terrainView"
										: undefined
						}
						tabIndex={-1}
					>
						<div className="heading">
							<div className="lead">
								<div className="titleRow">
									<h1>
										<button
											title={t.changeMap}
											aria-haspopup="dialog"
											onClick={() => open("allMaps")}
										>
											<span>{label(map.name)}</span>
											<ChevronDown />
										</button>
									</h1>
									{(map.id === "human" || professional) && (
										<ReferenceSelect
											db={data.db}
											compact
											map={map}
											query={query}
											text={text}
											change={(f) => {
												play(false);
												scale(f);
											}}
										/>
									)}
									{professional && !delta && (
										<LeadButton
											items={items}
											text={text}
											query={query}
											show={() => open("milestones")}
										/>
									)}
									{trends && trends.total > 0 && (
										<ProgressButton text={text} stats={trends} show={() => open("timeSeries")} />
									)}
									{frontier && humanMap?.defaultReference && (
										<button className="vsLink" onClick={() => change(humanMap)}>
											{label(humanMap.name)} <ArrowLeftRight size={14} />
										</button>
									)}
									{(frontier || map.id === "human" || map.id === "gdpval") && workMap && (
										<button className="vsLink jobsLink" onClick={() => change(workMap)}>
											{label(workMap.name)} <ArrowLeftRight size={14} />
										</button>
									)}
								</div>
								<button className="legend" onClick={() => open("filters")} title={t.coverage}>
									{paired ? (
										<HumanLegend items={items} text={text} />
									) : (
										(["measured", "estimated", "unknown"] as const).map((k) => (
											<span className={"evidence " + k} key={k}>
												{t[k]} <b>{counts[k]}</b>
											</span>
										))
									)}
									{frontier && (
										<span className="basisTag" title={t.snapshotNote}>
											{replay ? t.timeSeries : t.snapshot}
											<Info />
										</span>
									)}
								</button>
							</div>
							<div className="viewOptions">
								<div className="switch modes">
									{modes.map((k, i) => {
										const Icon = icons[i]!;
										return (
											<button
												key={k}
												aria-label={t[k]}
												title={t[k]}
												disabled={failed && k !== "table"}
												aria-pressed={table ? k === "table" : mode === k}
												onClick={() => {
													setBase(false);
													view(k);
												}}
											>
												<Icon />
												<span>{t[k]}</span>
											</button>
										);
									})}
								</div>
								<button
									className="control"
									aria-label={t.filters}
									title={t.filters}
									aria-pressed={filtersActive}
									onClick={() => open("filters")}
								>
									<SlidersHorizontal />
									<span>{t.filters}</span>
								</button>
								<button
									className="control"
									aria-label={t.compare}
									title={t.compare}
									aria-pressed={delta}
									onClick={() => open("compare")}
								>
									<ArrowLeftRight />
									<span>{t.compare}</span>
								</button>
							</div>
						</div>
						<Viewer
							paired={paired}
							frame={frame}
							table={table}
							engine={engine}
							focusOnOpen={focusOnOpen}
							tableRows={tableRows}
							failed={failed}
							fail={() => setFailed(true)}
							select={inspect}
							text={text}
							toggleTop={() => setOverhead((v) => !v)}
							togglePlane={() => setPlane((v) => !v)}
							gap={setGap}
							offset={setOffset}
							toggleBase={() => {
								select("");
								setBase((v) => !v);
							}}
						/>
						{(filtersActive || delta || paired) && !table && (
							<div className="activeChoice">
								<button onClick={() => open(delta ? "compare" : "filters")}>
									{[
										model || t.best,
										strict ? t.only : "",
										delta ? "Δ " + compareLabel : "",
										batch?.added ? words.added + " +" + batch.added : "",
										record?.result.raw != null
											? record.name + " " + text.pct(record.result.raw, 2) + " ↑"
											: batch?.improved
												? words.improved + " +" + batch.improved
												: "",
										!batch && older ? `${t.older} · ${older}/${nScored}` : "",
									]
										.filter(Boolean)
										.join(" · ")}
								</button>
								{(filtersActive || delta) && (
									<button
										title={t.clear}
										onClick={() => {
											measured(false);
											system("");
											scale(map.defaultReference ?? "raw");
											setComparison(undefined);
										}}
									>
										<RotateCcw />
									</button>
								)}
							</div>
						)}
						{!table && !nScored && (
							<div className="noScores">
								<p>{delta ? t.noMatch : t.noData}</p>
								{dates[0] && date < dates[0] && (
									<button onClick={() => jump(dates[0]!)}>
										{t.firstData} · {dates[0]}
									</button>
								)}
								{strict && <button onClick={() => measured(false)}>{t.showEstimates}</button>}
							</div>
						)}
						<button className="credit" onClick={() => nav.navigate(nav.href("sources"))}>
							{subtitle}
							{(mode === "columns" || mode === "terrain") &&
							(paired || delta) &&
							query.family !== "ratio"
								? " · " + t.unitPoints
								: ""}{" "}
							· {date}
						</button>
						{current && (
							<Inspector
								key={current.row.path}
								item={current}
								data={data}
								text={text}
								query={query}
								close={() => select("")}
								focus={table ? undefined : () => engine.current?.focus(index)}
								selected={!!selection[current.row.path]}
								change={() => setWeight(current.row.path, selection[current.row.path] ? 0 : 1)}
								jump={jump}
								changeRef={(f) => {
									play(false);
									scale(f);
								}}
								source={() => nav.navigate(nav.href("sources", current.row.map.id))}
								go={locate}
							/>
						)}
					</main>
					<Timeline
						t={t}
						data={data}
						date={date}
						dates={dates}
						monthly={monthly}
						playing={playing}
						onPlay={play}
						engine={engine}
						smooth={smooth}
						onSmooth={playback}
						getCells={getCells}
						onSeek={seek}
						onStep={setMonthly}
						snapshot={frame.basis === "snapshot"}
						onSnapshot={
							frontier && comparison?.mode !== "date"
								? () => {
										play(false);
										if (!snapshot) setDate(data.to);
										setSnapshot(!snapshot);
									}
								: undefined
						}
					/>
				</>
			)}
			{panel && (
				<Modal
					key={panel}
					title={
						panel === "milestones" ? t.milestones : panel === "timeSeries" ? words.title : t[panel]
					}
					close={() => open(null)}
					wide={["milestones", "allMaps", "language", "share", "timeSeries"].includes(panel)}
				>
					{panel === "milestones" && (
						<LeadBrowser
							items={items}
							query={query}
							text={text}
							choose={(i) => {
								open(null);
								inspect(i);
							}}
							change={(f) => {
								select("");
								scale(f);
							}}
						/>
					)}
					{panel === "timeSeries" && trends && (
						<ProgressPanel
							family={query.family}
							stats={trends}
							text={text}
							date={date}
							select={(i) => {
								open(null);
								inspect(i);
							}}
						/>
					)}
					{panel === "language" && (
						<>
							<div className="choiceList languages">
								{options.map((o) => (
									<button
										key={o.locale}
										lang={o.locale}
										aria-pressed={locale === o.locale}
										onClick={() => {
											location.assign(nav.href(page, route.source, o.locale));
										}}
									>
										<span>{o.native}</span>
										<small>
											{machine(o.locale) ? "✦ " : ""}
											{o.locale}
										</small>
									</button>
								))}
							</div>
							<p className="small">✦ {t.automatic}</p>
						</>
					)}
					{panel === "allMaps" && (
						<>
							<div className="choiceList maps">
								{data.maps.map((m) => (
									<button
										key={m.id}
										data-map={m.id}
										aria-pressed={map.id === m.id}
										onClick={() => change(m)}
									>
										<div>
											<b>{label(m.name)}</b>
											<small>
												{m.defaultReference
													? referenceLabel(m.defaultReference, text)
													: label(m.metric)}
											</small>
										</div>
										<code>{m.cells.length}</code>
									</button>
								))}
								<button onClick={() => open("custom")}>
									<div>
										<b>{t.custom}</b>
										<small>{t.edit}</small>
									</div>
									<SquareStack />
								</button>
							</div>
							<p className="small">{t.estimateNote}</p>
						</>
					)}
					{panel === "custom" && (
						<>
							{!entries && <p>{t.empty}</p>}
							{entries === 32 && <p>{t.limit}</p>}
							{custom.cells.map((c) => (
								<div className="pick" key={c.id}>
									<div>
										{label(c.label)}
										<small>{label(c.group)}</small>
									</div>
									<input
										aria-label={t.weight + " " + c.label}
										type="number"
										min="1"
										max="1000"
										value={c.weight}
										onChange={(e) => setWeight(c.id, +e.target.value || 1)}
									/>
									<button title={t.remove} onClick={() => setWeight(c.id, 0)}>
										<Minus />
									</button>
								</div>
							))}
							<div className="actions">
								<button
									disabled={!entries}
									onClick={() =>
										setSelection(Object.fromEntries(custom.cells.map((c) => [c.id, 1])))
									}
								>
									{t.equal}
								</button>
								<button className="primary" disabled={!entries} onClick={() => change(custom)}>
									<MapIcon />
									{t.openMap}
								</button>
							</div>
						</>
					)}
					{panel === "filters" && (
						<>
							<label>
								{t.model}
								<ModelChoice choices={models} choice={model} change={system} text={text} />
							</label>
							{(map.id === "human" || professional) && (
								<>
									<label>
										{t.reference}
										<ReferenceSelect
											db={data.db}
											map={map}
											query={query}
											text={text}
											change={(f) => {
												play(false);
												scale(f);
											}}
										/>
									</label>
									<p className="small">{label(map.about)}</p>
								</>
							)}
							{query.family === "raw" && !delta && (
								<label>
									{t.level}
									<select
										aria-label={t.level}
										value={plane ? (fixed ? "midpoint" : "mean") : "off"}
										onChange={(e) => {
											setPlane(e.target.value !== "off");
											if (e.target.value !== "off") setFixed(e.target.value === "midpoint");
										}}
									>
										<option value="mean">
											{t.cellMean} · {cellMean === null ? "—" : pct(cellMean)}
										</option>
										<option value="midpoint">
											{t.midline} · {pct(0.5)}
										</option>
										<option value="off">{t.off}</option>
									</select>
								</label>
							)}
							<label className="toggle">
								<input type="checkbox" checked={strict} onChange={() => measured((s) => !s)} />
								{t.only}
							</label>
							<h3>
								{t.coverage} · {label(map.name)}
							</h3>
							<table>
								<thead>
									<tr>
										<th>{t.evidence}</th>
										<th>{t.cells}</th>
										<th>{t.area}</th>
									</tr>
								</thead>
								<tbody>
									{(["measured", "estimated", "unknown"] as const).map((k) => (
										<tr key={k}>
											<td>
												<span className={"evidence " + k}>{t[k]}</span>
											</td>
											<td>{counts[k]}</td>
											<td>{pct(area[k])}</td>
										</tr>
									))}
								</tbody>
							</table>
							<p className="small">{t.estimateNote}</p>
							{frontier && (
								<p className="small">
									<b>{replay ? t.timeSeries : t.snapshot} · </b>
									{t.snapshotNote}
								</p>
							)}
							<div className="actions">
								<button onClick={() => open("custom")}>
									<SquareStack />
									{t.custom} · {entries}
								</button>
								<button className="primary" onClick={() => open(null)}>
									{t.apply}
								</button>
							</div>
						</>
					)}
					{panel === "compare" && (
						<>
							<h3>{t.compareDate}</h3>
							{frontier && <p className="small">{t.snapshotNote}</p>}
							<form
								className="compareForm"
								onSubmit={(e) => {
									e.preventDefault();
									const dd = new FormData(e.currentTarget).get("date2") as string;
									setSnapshot(false);
									setComparison({ mode: "date", date: dd, release: "", system: "" });
									open(null);
								}}
							>
								<input
									aria-label={t.baseline}
									type="date"
									required
									min={data.from}
									max={data.to}
									name="date2"
									defaultValue={
										comparison?.mode === "date" ? comparison.date : (dates[0] ?? data.from)
									}
								/>
								<button className="primary">{t.apply}</button>
							</form>
							<h3>{t.compareModel}</h3>
							<ModelChoice
								text={text}
								choice={comparison?.mode === "model" ? comparison.system : model}
								choices={models}
								change={(choice) => {
									setComparison({ mode: "model", date, release: "", system: choice });
									open(null);
								}}
							/>
							<h3>{t.compareRelease}</h3>
							<div className="compareForm">
								<input
									placeholder={t.otherRelease}
									aria-label={t.otherRelease}
									value={draft}
									onChange={(e) => setDraft(e.target.value)}
								/>
								<button
									className="primary"
									disabled={waiting || !draft}
									onClick={() => void compareRelease(draft)}
								>
									{t.apply}
								</button>
							</div>
							{problem && <p role="alert">{t.unavailable}</p>}
							<div className="actions">
								{delta && (
									<button
										onClick={() => {
											setComparison(undefined);
											open(null);
										}}
									>
										{t.clear}
									</button>
								)}
							</div>
							<p className="small">
								Δ = {t.current} − {t.baseline} · pp = {t.unitPoints}
							</p>
						</>
					)}
					{panel === "share" && (
						<Share
							text={text}
							title={label(map.name)}
							frame={frame}
							engine={engine}
							table={table}
							tableRows={tableRows}
							meta={meta}
						/>
					)}
				</Modal>
			)}
		</div>
	);
}
