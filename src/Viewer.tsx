import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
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
	UnfoldVertical,
} from "lucide-react";
import type { MapControls } from "./scene";
import type { Frame } from "./terrain";
import type { Item } from "./presentation";
import type { Text } from "./i18n";
export function Finder({
	items,
	select,
	text,
	searchState,
	visibleRows,
}: {
	items: Item[];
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
			[c.key, c.name, c.group, c.row.cell.label, c.row.cell.group]
				.join(" ")
				.toLocaleLowerCase()
				.includes(q.toLocaleLowerCase().trim()),
		);
	const key = (c: Item) =>
		order.k === "name"
			? c.name
			: order.k === "group"
				? c.group
				: order.k === "evidence"
					? c.status
					: order.k === "date"
						? (c.result.date ?? "")
						: (c.value ?? -99);
	if (order.k)
		rows.sort((a, b) => {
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
				<table>
					<thead>
						<tr>
							{(["name", "group", "evidence", "date", "score"] as const).map((k) => (
								<th
									key={k}
									className={k}
									aria-sort={order.k !== k ? "none" : order.d > 0 ? "ascending" : "descending"}
								>
									<button
										onClick={() =>
											sort({ k, d: order.k === k ? -order.d : k === "score" ? -1 : 1 })
										}
									>
										{t[k]}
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
								</td>
								<td className="group">{c.group}</td>
								<td>
									<span className={"evidence " + c.status}>{t[c.status]}</span>
								</td>
								<td className="dateCell">{c.result.date}</td>
								<td>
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
export function Viewer({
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
	gap,
	toggleBase,
}: {
	frame: Frame & { cells: Item[] };
	table: boolean;
	tableRows: RefObject<Item[] | null>;
	engine: RefObject<MapControls | null>;
	focusOnOpen: RefObject<boolean>;
	failed: boolean;
	fail: () => void;
	select: (n: number) => void;
	text: Text;
	togglePlane: () => void;
	gap: (n: number) => void;
	toggleBase: () => void;
}) {
	const { t } = text;
	const canvas = useRef<HTMLCanvasElement>(null),
		overlay = useRef<HTMLCanvasElement>(null);
	const latest = useRef({ frame, select, fail });
	latest.current = { frame, select, fail };
	useEffect(() => {
		if (table) return;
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
	}, [table, engine, focusOnOpen]);
	useEffect(() => {
		engine.current?.update(frame);
	}, [frame, engine]);
	return (
		<>
			<div className={"viewport" + (table ? " flat" : "")}>
				{table ? (
					<Finder items={frame.cells} select={select} text={text} visibleRows={tableRows} />
				) : (
					<>
						<canvas ref={canvas} className="scene" aria-label={t[frame.mode]} />
						<canvas ref={overlay} className="overlay" aria-hidden />
					</>
				)}
			</div>
			{!table && (
				<>
					{frame.mode === "terrain" && (
						<div className="separation">
							<label>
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
								onClick={() => gap(1)}
							>
								{frame.separation.toFixed(1)}×
							</button>
							<button className="baseSwitch" aria-pressed={frame.baseOnly} onClick={toggleBase}>
								{frame.baseOnly ? <Box /> : <MapIcon />}
								{frame.baseOnly ? t.surface : t.base}
							</button>
						</div>
					)}
					<div className="tools" aria-label={t.controls}>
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
			<div className="hint">
				{failed ? (
					t.fallback
				) : table ? (
					t.select
				) : (
					<>
						<Mouse />
						<span className="desktop">{t.drag}</span>
						<span className="touch">{t.touch}</span>
					</>
				)}
			</div>
		</>
	);
}
