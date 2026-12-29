import {
	useEffect,
	useLayoutEffect,
	useImperativeHandle,
	useRef,
	useState,
	type RefObject,
} from "react";
import {
	Box,
	ChevronDown,
	Layers2,
	Map as MapIcon,
	Minus,
	Mouse,
	Plus,
	RotateCcw,
	Search,
	UnfoldHorizontal,
	UnfoldVertical,
} from "lucide-react";
import type { MapControls } from "./scene";
import { maxOffset, type Frame } from "./terrain";
import { reportDay } from "./engine";
import type { Family } from "./engine";
import type { Item } from "./presentation";
import type { Text } from "./i18n";
import { referenceName } from "./Human";
export function Finder({
	paired,
	items,
	select,
	text,
	searchState,
	visibleRows,
}: {
	items: Item[];
	paired?: Exclude<Family, "raw">;
	select: (i: number) => void;
	text: Text;
	searchState?: [string, (value: string) => void];
	visibleRows?: RefObject<Item[] | null>;
}) {
	const { t } = text;
	const localSearch = useState("");
	const [q, search] = searchState ?? localSearch;
	const [order, sort] = useState({ k: "", d: 1 });
	const rows = items
		.map((c, i) => ({ c, i }))
		.filter(({ c }) =>
			[
				c.key,
				c.name,
				c.group,
				c.row.cell.label,
				c.row.cell.group,
				c.row.cell.population && text.label(c.row.cell.population),
				...(paired
					? [c.row.cell.humanRef, c.result.samples[0]?.event.ref, c.result.samples[0]?.event.model]
					: []),
			]
				.join(" ")
				.toLocaleLowerCase()
				.includes(q.toLocaleLowerCase().trim()),
		);
	const columns = [
		"name",
		"group",
		"evidence",
		"date",
		...(paired ? (["ai", "human"] as const) : []),
		"score",
	] as const;
	const heading = (k: (typeof columns)[number]) => {
		if (k === "ai") return "AI";
		if (paired && k === "human") return referenceName(paired, text);
		if (paired && k === "score") return paired === "ratio" ? t.ratio : t.difference;
		return t[k];
	};
	const key = (c: Item) => {
		switch (order.k) {
			case "ai":
				return c.result.raw ?? -99;
			case "human":
				return c.result.baseline ?? -99;
			case "name":
				return c.name;
			case "group":
				return c.group;
			case "evidence":
				return c.status;
			case "date":
				return c.result.date ?? "";
			default:
				return c.value ?? -99;
		}
	};
	if (order.k)
		rows.sort((a, b) => {
			if (paired && (a.c.value === null) !== (b.c.value === null))
				return a.c.value === null ? 1 : -1;
			const x = key(a.c),
				y = key(b.c);
			return (
				order.d * (typeof x === "number" ? x - Number(y) : x.localeCompare(String(y), text.locale))
			);
		});
	useImperativeHandle(visibleRows, () => rows.map(({ c }) => c));
	return (
		<div className="finder">
			<label className="searchLine">
				<Search />
				<input
					type="search"
					aria-label={t.search}
					placeholder={t.search}
					value={q}
					onChange={(e) => search(e.target.value)}
				/>
				<small>{rows.length}</small>
			</label>
			<div className="scrollTable">
				<table className={paired ? "paired" : undefined}>
					<thead>
						<tr>
							{columns.map((k) => (
								<th
									key={k}
									className={k}
									aria-sort={order.k !== k ? "none" : order.d > 0 ? "ascending" : "descending"}
								>
									<button
										onClick={() =>
											sort({
												k,
												d: order.k === k ? -order.d : ["score", "ai", "human"].includes(k) ? -1 : 1,
											})
										}
									>
										{heading(k)}
										{order.k === k ? (
											<span>{order.d === 1 ? "↑" : "↓"}</span>
										) : (
											<ChevronDown size={12} />
										)}
									</button>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map(({ c, i }) => (
							<tr key={c.key} onClick={() => select(i)}>
								<td>
									<button
										title={c.row.cell.label}
										onClick={(e) => {
											e.stopPropagation();
											select(i);
										}}
									>
										{c.name}
									</button>
									{paired && c.result.samples[0] && (
										<small>
											<bdi>{c.result.samples[0].event.model}</bdi>
											<span className="mobileYear"> · {c.result.date?.slice(0, 4)}</span>
										</small>
									)}
								</td>
								<td className="group">{c.group}</td>
								<td className={paired ? "statusCell" : undefined}>
									<span className={"evidence " + c.status}>{t[c.status]}</span>
								</td>
								<td className="dateCell">
									{c.row.cell.opponent && c.result.samples[0]
										? reportDay(c.result.samples[0].event)
										: c.result.date}
								</td>
								{paired && (
									<>
										<td>
											<bdi>{c.result.raw == null ? "—" : text.pct(c.result.raw, 2)}</bdi>
										</td>
										<td>
											<bdi>{c.result.baseline == null ? "—" : text.pct(c.result.baseline, 2)}</bdi>
										</td>
									</>
								)}
								<td
									className={
										paired && c.value != null
											? c.value > 0.5
												? "positive"
												: c.value < 0.5
													? "negative"
													: undefined
											: undefined
									}
								>
									<bdi>{c.display}</bdi>
								</td>
							</tr>
						))}
					</tbody>
				</table>
				{!rows.length && <p className="noRows">{t.noResults}</p>}
			</div>
		</div>
	);
}
const layerText: Record<string, [string, string]> = {
	en: ["Horizontal offset", "Reset horizontal offset"],
	"zh-Hans": ["水平偏移", "水平偏移归零"],
	"zh-Hant": ["水平偏移", "水平偏移歸零"],
	ja: ["横ずれ", "横ずれをリセット"],
	ko: ["가로 이동", "가로 이동 초기화"],
	de: ["Seitlicher Versatz", "Versatz zurücksetzen"],
	es: ["Desplazamiento", "Restablecer desplazamiento horizontal"],
	fr: ["Décalage", "Réinitialiser le décalage horizontal"],
	ar: ["الإزاحة الأفقية", "إعادة ضبط الإزاحة الأفقية"],
};

export function Viewer({
	paired,
	frame,
	table,
	tableRows,
	engine,
	focusOnOpen,
	failed,
	fail,
	select,
	text,
	togglePlane,
	toggleTop,
	gap,
	offset,
	toggleBase,
}: {
	frame: Frame & { cells: Item[] };
	paired?: Exclude<Family, "raw">;
	table: boolean;
	tableRows: RefObject<Item[] | null>;
	engine: RefObject<MapControls | null>;
	focusOnOpen: RefObject<boolean>;
	failed: boolean;
	fail: () => void;
	select: (n: number) => void;
	text: Text;
	togglePlane: () => void;
	toggleTop: () => void;
	gap: (n: number) => void;
	offset: (n: number) => void;
	toggleBase: () => void;
}) {
	const { t } = text;
	const [offsetLabel, resetOffset] = layerText[text.locale] ?? layerText.en!;
	const canvas = useRef<HTMLCanvasElement>(null),
		overlay = useRef<HTMLCanvasElement>(null);
	const empty = !frame.cells.some((c) => c.value !== null);
	const latest = useRef({ frame, select, fail });
	latest.current = { frame, select, fail };
	useEffect(() => {
		if (table || empty) return;
		const node = canvas.current!;
		const lost = () => latest.current.fail();
		node.addEventListener("webglcontextlost", lost);
		let stopped = false;
		async function init() {
			const { createMap } = await import("./scene");
			await document.fonts.ready;
			if (stopped) return;
			engine.current = createMap(canvas.current!, overlay.current!, latest.current.frame, (i) =>
				latest.current.select(i),
			);
			if (focusOnOpen.current) {
				focusOnOpen.current = false;
				engine.current.focus(latest.current.frame.selected ?? -1);
			}
		}
		init().catch((e) => {
			console.error(e);
			if (!stopped) latest.current.fail();
		});
		return () => {
			stopped = true;
			node.removeEventListener("webglcontextlost", lost);
			engine.current?.dispose();
			engine.current = null;
		};
	}, [table, engine, focusOnOpen, empty]);
	useLayoutEffect(() => {
		if (!table && !empty) engine.current?.update(frame);
	}, [frame, engine, table, empty]);
	return (
		<>
			<div className={"viewport" + (table ? " flat" : "")}>
				{table ? (
					<Finder
						paired={paired}
						items={frame.cells}
						select={select}
						text={text}
						visibleRows={tableRows}
					/>
				) : empty ? null : (
					<>
						<canvas ref={canvas} className="scene" aria-label={t[frame.mode]} />
						<canvas ref={overlay} className="overlay" aria-hidden />
					</>
				)}
			</div>
			{!table && !empty && (
				<>
					{frame.mode === "terrain" && (
						<div className="separation">
							<label title={t.gap}>
								<UnfoldVertical />
								<span>{t.gap}</span>
								<input
									type="range"
									min=".2"
									max="3"
									step=".1"
									aria-label={t.gap}
									disabled={frame.baseOnly}
									value={frame.separation}
									onChange={(e) => gap(e.target.valueAsNumber)}
								/>
							</label>
							<button
								disabled={frame.baseOnly}
								className="readout"
								title={t.defaultGap}
								aria-label={t.defaultGap}
								onClick={() => gap(1)}
							>
								{frame.separation.toFixed(1)}×
							</button>
							<label className="sideOffset" title={offsetLabel}>
								<UnfoldHorizontal />
								<span>{offsetLabel}</span>
								<input
									type="range"
									dir="ltr"
									min={-maxOffset}
									max={maxOffset}
									step="1"
									aria-label={offsetLabel}
									aria-valuetext={text.pct(frame.offset / 100)}
									disabled={frame.baseOnly}
									value={frame.offset}
									onChange={(e) => offset(e.target.valueAsNumber)}
								/>
							</label>
							<button
								disabled={frame.baseOnly}
								className="readout offsetValue"
								title={resetOffset}
								aria-label={resetOffset}
								onClick={() => offset(0)}
							>
								{frame.offset}%
							</button>
							<button
								className="baseSwitch"
								aria-pressed={frame.baseOnly}
								title={frame.baseOnly ? t.surface : t.base}
								aria-label={frame.baseOnly ? t.surface : t.base}
								onClick={toggleBase}
							>
								{frame.baseOnly ? <Box /> : <MapIcon />}
								<span>{frame.baseOnly ? t.surface : t.base}</span>
							</button>
						</div>
					)}
					<div className="tools" aria-label={t.controls}>
						{(frame.mode === "columns" || frame.mode === "terrain") && (
							<>
								<button title={t.overhead} aria-pressed={!!frame.overhead} onClick={toggleTop}>
									<MapIcon />
								</button>
								<span />
							</>
						)}
						{frame.mode === "terrain" && !frame.baseOnly && (
							<>
								<button
									title={t.level}
									aria-description={frame.referenceLabel}
									aria-pressed={frame.plane}
									onClick={togglePlane}
								>
									<Layers2 />
								</button>
								<span />
							</>
						)}
						<button title={t.zoomIn} onClick={() => engine.current?.zoom(1.2)}>
							<Plus />
						</button>
						<button title={t.zoomOut} onClick={() => engine.current?.zoom(1 / 1.2)}>
							<Minus />
						</button>
						<span />
						<button title={t.reset} onClick={() => engine.current?.reset()}>
							<RotateCcw />
						</button>
					</div>
				</>
			)}
			{(!empty || table) && (
				<div className="hint">
					{failed ? (
						t.fallback
					) : frame.playing && frame.smooth ? (
						t.motionNote
					) : table || frame.overhead || frame.mode === "contours" ? (
						t.select
					) : (
						<>
							<Mouse />
							<span className="desktop">{t.drag}</span>
							<span className="touch">{t.touch}</span>
						</>
					)}
				</div>
			)}
		</>
	);
}
