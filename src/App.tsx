import { useEffect, useMemo, useRef, useState } from "react";
import {
	BookOpen,
	ChartNoAxesColumnIncreasing,
	Check,
	ChevronDown,
	Database,
	Download,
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
import { evidenceRows, inventory, present, type Compare } from "./presentation";
import type { Frame } from "./terrain";
import type { MapControls } from "./scene";
import { machine, options, type Text } from "./i18n";
import { About, Method, Modal, Sources, Inspector } from "./Info";
import { Viewer, Finder } from "./Viewer";
import { Timeline } from "./Timeline";
import { download, imageExport } from "./export";
const params = new URLSearchParams(location.search);
type Panel =
	| "sources"
	| "method"
	| "about"
	| "share"
	| "allMaps"
	| "filters"
	| "compare"
	| "explore"
	| "language"
	| "custom"
	| null;
const modes = ["terrain", "contours", "columns", "table"] as const;
const icons = [Mountain, Layers, ChartNoAxesColumnIncreasing, Table2];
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
	const d = raw && validDay(raw) && raw >= data.from && raw <= data.to ? raw : data.to;
	return monthly ? (monthEnd(d) > data.to ? data.to : monthEnd(d)) : d;
}
export function App({ data, text }: { data: Release; text: Text }) {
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
		modes.find((m) => m === params.get("mode")) ??
			(params.get("flat") === "1"
				? "table"
				: params.get("view") === "runs"
					? "columns"
					: "terrain"),
	);
	const [failed, setFailed] = useState(false);
	const table = mode === "table" || failed;
	const [plane, setPlane] = useState(params.get("plane") !== "off");
	const [base, setBase] = useState(params.get("base") === "1");
	const [gap, setGap] = useState(() => Math.min(3, Math.max(0.2, Number(params.get("gap")) || 1)));
	const [monthly, setMonthly] = useState(params.get("step") !== "day");
	const [date, setDate] = useState(() => normalizeDay(params.get("date"), data, monthly));
	const [selected, select] = useState(params.get("task") ?? "");
	const [playing, play] = useState(false);
	const [strict, measured] = useState(params.get("evidence") === "measured");
	const [model, system] = useState(params.get("system") ?? "");
	const [family, scale] = useState<Family>(
		(["mean", "p50", "p90", "ratio"] as const).find((f) => f === params.get("ref")) ?? "raw",
	);
	const [panel, setPanel] = useState<Panel>(null);
	const [copied, setCopied] = useState(false);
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
	const engine = useRef<MapControls | null>(null);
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
		setDate(day);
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
			if (next.id !== "human") scale("raw");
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
	const models = useMemo(
		() => [...new Set(sources.flatMap((r) => (r.cell.events ?? []).map((e) => e.model)))].sort(),
		[sources],
	);
	const dates = useMemo(
		() =>
			[
				...new Set(
					sources.flatMap((r) =>
						(r.cell.events ?? []).filter((e) => matches(model, e.model)).map((e) => e.date),
					),
				),
			].sort(),
		[sources, model],
	);
	const query = useMemo(
		() => ({
			date,
			system: model,
			family: map.id === "human" ? family : ("raw" as Family),
			strict,
		}),
		[date, model, family, strict, map.id],
	);
	const items = useMemo(
		() =>
			present(
				map,
				data.db,
				query,
				text,
				comparison
					? {
							db: comparison.mode === "release" ? (secondary?.db ?? data.db) : data.db,
							query: {
								...query,
								date: comparison.mode === "date" ? comparison.date : date,
								system: comparison.mode === "model" ? comparison.system : model,
							},
						}
					: undefined,
			),
		[map, data, query, text, comparison, secondary, date, model],
	);
	const { counts, area } = useMemo(() => inventory(items), [items]);
	const index = items.findIndex((c) => c.key === selected);
	const current = items[index];
	const delta = !!comparison;
	const familyName = query.family === "raw" ? label(map.metric) : t[query.family];
	const subtitle = delta ? t.delta : familyName;
	const ref = delta ? 0 : 0.5;
	const frame = useMemo(
		() =>
			({
				cells: items,
				plane,
				separation: gap,
				baseOnly: base && mode === "terrain",
				mode: mode === "table" ? ("terrain" as const) : mode,
				delta,
				reference: ref,
				referenceLabel: delta
					? t.difference + " 0"
					: query.family === "raw"
						? t.midline + " · " + pct(0.5)
						: t.human,
				id: map.id,
				locale,
				strict,
				selected: index,
			}) satisfies Frame,
		[
			items,
			plane,
			gap,
			base,
			mode,
			delta,
			ref,
			t,
			query.family,
			map.id,
			locale,
			strict,
			index,
			pct,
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
		...(model ? { system: model } : {}),
		...(current ? { task: current.key } : {}),
		...(strict ? { evidence: "measured" } : {}),
		...(query.family !== "raw" ? { ref: query.family } : {}),
		...(!plane ? { plane: "off" } : {}),
		...(frame.baseOnly ? { base: "1" } : {}),
		...(gap !== 1 ? { gap: String(gap) } : {}),
		...(map.id === "custom" ? { collection } : {}),
		...(comparison?.mode === "date"
			? { date2: comparison.date }
			: comparison?.mode === "model"
				? { system2: comparison.system }
				: comparison
					? { release2: comparison.release }
					: {}),
	}).toString();
	const meta = {
		map: map.id,
		date,
		release: data.id,
		metric: familyName,
		system: model || t.best,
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
			if (e.key === "Escape" && !panel) select("");
		};
		window.addEventListener("keydown", esc);
		return () => window.removeEventListener("keydown", esc);
	}, [panel]);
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
	async function copy() {
		try {
			await navigator.clipboard.writeText(url.href);
			setCopied(true);
			setTimeout(() => setCopied(false), 2200);
		} catch {
			document.querySelector<HTMLInputElement>("#permalink")?.select();
		}
	}
	const formats = ["raw", "mean", "p50", "p90", "ratio"] as const;
	const nScored = counts.measured + counts.estimated;
	const isReduced = !!model || strict || delta || query.family !== "raw";
	return (
		<div className="app">
			<header className="topbar">
				<a className="brand" href={"/?lang=" + locale}>
					<img src="/isoline.svg" alt="" />
					ISOLINE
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
						<button
							key={k}
							className={k === "atlas" ? "active" : k}
							title={t[k]}
							aria-label={t[k]}
							onClick={() => {
								if (k === "atlas") {
									open("allMaps");
								} else open(k);
							}}
						>
							<Icon />
							<span>{t[k]}</span>
						</button>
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
					<button
						className="share"
						title={t.share}
						aria-label={t.share}
						onClick={() => open("share")}
					>
						<Link2 />
						<span>{t.share}</span>
					</button>
				</div>
			</header>
			<main>
				<div className="heading">
					<div className="lead">
						<h1>
							<button title={t.changeMap} aria-haspopup="dialog" onClick={() => open("allMaps")}>
								<span>{label(map.name)}</span>
								<ChevronDown />
							</button>
						</h1>
						<button className="legend" onClick={() => open("filters")} title={t.coverage}>
							{(["measured", "estimated", "unknown"] as const).map((k) => (
								<span className={"evidence " + k} key={k}>
									{t[k]} <b>{counts[k]}</b>
								</span>
							))}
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
							aria-pressed={!!model || strict || query.family !== "raw"}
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
					frame={frame}
					table={table}
					engine={engine}
					failed={failed}
					fail={() => setFailed(true)}
					select={inspect}
					text={text}
					togglePlane={() => setPlane((v) => !v)}
					gap={setGap}
					toggleBase={() => {
						select("");
						setBase((v) => !v);
					}}
				/>
				{isReduced && !table && (
					<div className="activeChoice">
						<button onClick={() => open(delta ? "compare" : "filters")}>
							{[
								model || t.best,
								strict ? t.only : "",
								delta ? "Δ " + compareLabel : "",
								query.family !== "raw" ? familyName : "",
							]
								.filter(Boolean)
								.join(" · ")}
						</button>
						<button
							title={t.clear}
							onClick={() => {
								measured(false);
								system("");
								scale("raw");
								setComparison(undefined);
							}}
						>
							<RotateCcw />
						</button>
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
				<button className="credit" onClick={() => open("sources")}>
					{subtitle} · {date}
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
						source={() => open("sources")}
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
				onSeek={setDate}
				onStep={setMonthly}
			/>
			{panel && (
				<Modal
					key={panel}
					title={t[panel]}
					close={() => open(null)}
					wide={["explore", "allMaps", "language"].includes(panel)}
				>
					{panel === "method" && <Method text={text} />}
					{panel === "about" && <About text={text} />}
					{panel === "sources" && <Sources data={data} text={text} map={map} />}
					{panel === "explore" && (
						<Finder
							text={text}
							items={items}
							explore
							select={(i) => {
								inspect(i);
								open(null);
								if (!table) engine.current?.focus(i);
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
											url.searchParams.set("lang", o.locale);
											location.assign(url.href);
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
											<small>{label(m.metric)}</small>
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
							{map.id === "human" && (
								<label>
									{t.reference}
									<select
										aria-label={t.reference}
										value={family}
										onChange={(e) => scale(e.target.value as Family)}
									>
										{formats.map((f) => (
											<option value={f} key={f}>
												{t[f]}
											</option>
										))}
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
							<form
								className="compareForm"
								onSubmit={(e) => {
									e.preventDefault();
									const dd = new FormData(e.currentTarget).get("date2") as string;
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
									defaultValue={comparison?.mode === "date" ? comparison.date : data.from}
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
						<>
							<p>{t.shareNote}</p>
							<input
								readOnly
								id="permalink"
								aria-label={t.permalink}
								value={url.href}
								onFocus={(e) => e.target.select()}
							/>
							<div className="actions">
								<button className="primary" onClick={copy}>
									{copied ? <Check /> : <Link2 />}
									{copied ? t.copied : t.copy}
								</button>
							</div>
							<h3>{t.export}</h3>
							<div className="actions">
								{!table && (
									<button
										onClick={() => {
											if (engine.current)
												imageExport(
													engine.current.snapshot(),
													"ISOLINE   /   " + label(map.name),
													[date, subtitle, model || t.best, compareLabel]
														.filter(Boolean)
														.join("  ·  "),
													"isoline.telic.cc   ·   " +
														data.id.slice(0, 12) +
														"   ·   " +
														t.measured +
														" " +
														counts.measured +
														"   ·   " +
														t.estimated +
														" " +
														counts.estimated +
														"   ·   " +
														t.unknown +
														" " +
														counts.unknown,
												);
										}}
									>
										<Download />
										PNG
									</button>
								)}
								{(["json", "csv"] as const).map((k) => (
									<button key={k} onClick={() => download(items, meta, k)}>
										<Download />
										{k.toUpperCase()}
									</button>
								))}
							</div>
						</>
					)}
				</Modal>
			)}
		</div>
	);
}
