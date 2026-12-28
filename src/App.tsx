import { useEffect, useMemo, useRef, useState } from "react";

import {
	BookOpen,
	Box,
	ChartNoAxesColumnIncreasing,
	Check,
	Database,
	Grid2X2,
	Layers2,
	Link2,
	Minus,
	Mountain,
	Mouse,
	Plus,
	RotateCcw,
	X,
	UnfoldVertical,
	Map as MapIcon,
} from "lucide-react";
import { monthEnd, validDay, type Release } from "./data";
import { formatValue, makeFrame, type Frame } from "./terrain";
import { Method, Modal, Sources } from "./Info";
import { paint, relief } from "./palette";
import { History } from "./History";
import { Timeline } from "./Timeline";
import type { MapControls } from "./scene";

const params = new URLSearchParams(location.search);
type Panel = "sources" | "method" | "share" | null;
function Grid({ frame, onSelect }: { frame: Frame; onSelect: (i: number) => void }) {
	return (
		<div className={"tiles " + (frame.measured ? "columns" : "")} aria-label="平面任务图">
			{frame.cells.map((cell, i) => {
				const { fill, ink } = paint(cell.value, frame.measured);
				return (
					<button
						key={cell.key}
						style={{ background: fill, color: ink }}
						onClick={() => onSelect(i)}
					>
						{cell.name}
						<strong>{formatValue(cell.value, frame.measured)}</strong>
					</button>
				);
			})}
		</div>
	);
}
function MapView({
	frame,
	table,
	onTable,
	onSelect,
	onPlane,
}: {
	frame: Frame;
	table: boolean;
	onTable: (v: boolean) => void;
	onSelect: (i: number) => void;
	onPlane: () => void;
}) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const labels = useRef<HTMLCanvasElement>(null);
	const engine = useRef<MapControls | null>(null);
	const [failed, setFailed] = useState(false);
	const latest = useRef(frame);
	latest.current = frame;
	useEffect(() => {
		if (table || failed) return;
		let cancelled = false;
		async function init() {
			const { createMap } = await import("./scene");
			await document.fonts.ready;
			if (cancelled) return;
			engine.current = createMap(canvas.current!, labels.current!, latest.current, onSelect);
		}
		init().catch((e) => {
			console.error(e);
			if (!cancelled) setFailed(true);
		});
		return () => {
			cancelled = true;
			engine.current?.dispose();
			engine.current = null;
		};
	}, [table, failed, onSelect]);
	useEffect(() => {
		engine.current?.update(frame);
	}, [frame]);
	const flat = table || failed;
	return (
		<>
			<div className={"viewport" + (flat ? " flat" : "")}>
				{flat ? (
					<Grid frame={frame} onSelect={onSelect} />
				) : (
					<>
						<canvas
							className="scene"
							ref={canvas}
							aria-label={frame.measured ? "实测峰值三维图" : "模拟能力三维曲面"}
						/>
						<canvas className="overlay" ref={labels} aria-hidden="true" />
					</>
				)}
			</div>
			<div className="tools">
				{!failed && (
					<button title={flat ? "三维视图" : "平面视图"} onClick={() => onTable(!flat)}>
						{flat ? <Box /> : <Grid2X2 />}
					</button>
				)}
				{!flat && (
					<>
						{!frame.measured && !frame.baseOnly && (
							<button aria-pressed={frame.plane} title="人类基准面" onClick={onPlane}>
								<Layers2 />
							</button>
						)}
						<span />
						<button title="放大" onClick={() => engine.current?.zoom(1.16)}>
							<Plus />
						</button>
						<button title="缩小" onClick={() => engine.current?.zoom(1 / 1.16)}>
							<Minus />
						</button>
						<span />
						<button title="复位视角" onClick={() => engine.current?.reset()}>
							<RotateCcw />
						</button>
					</>
				)}
			</div>
			<div className="hint">
				{failed ? (
					"三维渲染不可用，已切换到平面视图"
				) : flat ? (
					"选择格子查看详情"
				) : (
					<>
						<Mouse size={15} />
						<span className="desktop">拖动旋转　·　右键平移　·　滚轮缩放　·　点击查看详情</span>
						<span className="touch">拖动旋转　·　双指平移与缩放　·　轻触查看详情</span>
					</>
				)}
			</div>
		</>
	);
}
export function App({ data }: { data: Release }) {
	const [measured, setMeasured] = useState(params.get("view") === "runs");
	const [monthly, setMonthly] = useState(params.get("step") !== "day");
	const [date, setDate] = useState(() => {
		const d = params.get("date") ?? data.to;
		if (!validDay(d) || d < data.from || d > data.to) return data.to;
		return monthly && monthEnd(d) < data.to ? monthEnd(d) : monthly ? data.to : d;
	});
	const [panel, setPanel] = useState<Panel>(null);
	const [plane, setPlane] = useState(params.get("plane") !== "off");
	const [table, setTable] = useState(params.get("flat") === "1");
	const [playing, setPlaying] = useState(false);
	const [baseOnly, setBaseOnly] = useState(params.get("base") === "1");
	const [separation, setSeparation] = useState(() =>
		Math.min(3, Math.max(0.2, Number(params.get("gap")) || 1)),
	);
	const [copied, setCopied] = useState(false);
	const frame = useMemo(
		() => makeFrame(data, date, measured, plane, separation, baseOnly),
		[data, date, measured, plane, separation, baseOnly],
	);
	const [selected, select] = useState(() =>
		frame.cells.findIndex((c) => c.key === params.get("task")),
	);
	const inspect = useMemo(
		() => (i: number) => {
			setPlaying(false);
			select(i);
		},
		[],
	);
	const current = frame.cells[selected];
	const title = measured ? "评测峰值地图" : "AI 能力地形图";
	const url = new URL(location.pathname, location.origin);
	url.search = new URLSearchParams({
		release: data.id,
		view: measured ? "runs" : "demo",
		date,
		step: monthly ? "month" : "day",
		...(current ? { task: current.key } : {}),
		...(!plane ? { plane: "off" } : {}),
		...(table ? { flat: "1" } : {}),
		...(baseOnly ? { base: "1" } : {}),
		...(separation !== 1 ? { gap: String(separation) } : {}),
	}).toString();
	function open(panel: Panel) {
		setPlaying(false);
		setPanel(panel);
	}
	function changeMode(next: boolean) {
		if (next === measured) return;
		select(-1);
		setMeasured(next);
		setPlaying(false);
	}
	async function share() {
		try {
			await navigator.clipboard.writeText(url.href);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			open("share");
		}
	}
	useEffect(() => {
		function escape(e: KeyboardEvent) {
			if (e.key === "Escape" && !panel) select(-1);
		}
		window.addEventListener("keydown", escape);
		return () => window.removeEventListener("keydown", escape);
	}, [panel]);
	return (
		<div className="app">
			<header className="topbar">
				<a className="brand" href="/" aria-label="ISOLINE 首页">
					<img src="/isoline.svg" alt="" />
					ISOLINE
				</a>
				<span className="byline">
					by <strong>REZICS</strong>
				</span>
				<nav>
					<button
						className="active"
						aria-current="page"
						onClick={() => {
							select(-1);
							setTable(false);
							open(null);
						}}
					>
						<Mountain />
						能力地图
					</button>
					<button onClick={() => open("sources")} title="数据来源">
						<Database />
						<span>数据来源</span>
					</button>
					<button onClick={() => open("method")} title="方法说明">
						<BookOpen />
						<span>方法说明</span>
					</button>
				</nav>
				<button className="share" onClick={share} title="分享视图">
					{copied ? <Check /> : <Link2 />}
					<span>{copied ? "已复制" : "分享视图"}</span>
				</button>
				{copied && (
					<span className="toast" role="status">
						已复制版本链接
					</span>
				)}
			</header>
			<main>
				<div className="heading">
					<div>
						<div className="titleRow">
							<h1>{title}</h1>
							<button
								className={"status " + (measured ? "live" : "")}
								onClick={() => open(measured ? "sources" : "method")}
							>
								{measured ? "实测数据" : "示意数据"}
							</button>
						</div>
						{measured ? (
							<div className="legend">
								<span>16 项评测</span>
								<span>按评测开始日 · UTC</span>
								<span>各项历史最高分</span>
							</div>
						) : (
							<div className="legend">
								{["低于基准", "接近基准", "超过基准", "显著超过"].map((l, i) => (
									<span key={l}>
										<i style={{ background: [relief[1], relief[2], relief[3], relief[5]][i] }} />
										{l}
									</span>
								))}
							</div>
						)}
					</div>
					<div className="switch modes">
						<button aria-pressed={!measured} onClick={() => changeMode(false)}>
							<Mountain />
							能力曲面
						</button>
						<button aria-pressed={measured} onClick={() => changeMode(true)}>
							<ChartNoAxesColumnIncreasing />
							实测峰值
						</button>
					</div>
				</div>
				{!measured && !table && (
					<div className="separation">
						<label>
							<UnfoldVertical />
							层间距
							<input
								aria-label="图层间距"
								type="range"
								min=".2"
								max="3"
								step=".1"
								value={separation}
								disabled={baseOnly}
								onChange={(e) => setSeparation(e.target.valueAsNumber)}
							/>
						</label>
						<button
							className="readout"
							aria-label="恢复默认间距"
							title="恢复默认间距"
							disabled={baseOnly}
							onClick={() => setSeparation(1)}
						>
							{separation.toFixed(1)}×
						</button>
						<button
							className="baseSwitch"
							aria-pressed={baseOnly}
							onClick={() => {
								select(-1);
								setBaseOnly((v) => !v);
							}}
						>
							<MapIcon />
							{baseOnly ? "显示曲面" : "单看底图"}
						</button>
					</div>
				)}
				<MapView
					frame={frame}
					table={table}
					onTable={setTable}
					onSelect={inspect}
					onPlane={() => setPlane((v) => !v)}
				/>
				<button className="credit" onClick={() => open(measured ? "sources" : "method")}>
					{measured ? "Epoch AI · CC BY 4.0" : "100 项任务 · 人类基准 1.00×"}
				</button>
				{current && (
					<aside className="inspector">
						<div className="section">
							<h2>{current.name}</h2>
							<button title="关闭详情" onClick={() => select(-1)}>
								<X size={17} />
							</button>
						</div>
						<div className="value">{formatValue(current.value, measured)}</div>
						{!measured ? (
							<p>
								示意值 · 人类基准 1.00×
								<br />
								此任务尚未绑定实测记录。
							</p>
						) : current.run ? (
							<>
								<p>
									{current.run.model}
									<br />
									评测开始于 {current.run.started.slice(0, 10)} UTC
								</p>
								<details>
									<summary>来源记录</summary>
									<p>
										Epoch AI · {current.key}.csv
										<br />
										ID {current.run.id}
									</p>
								</details>
							</>
						) : (
							<p>截至 {date} 尚无带日期的评测。</p>
						)}
						{measured && (
							<History
								data={data}
								date={date}
								peaks={data.series[selected]!.peaks}
								jump={(day) => {
									setPlaying(false);
									setMonthly(false);
									setDate(day);
								}}
							/>
						)}
						<button className="textLink" onClick={() => open(measured ? "sources" : "method")}>
							{measured ? "数据来源" : "模拟方法"} →
						</button>
					</aside>
				)}
			</main>
			<Timeline
				data={data}
				date={date}
				measured={measured}
				monthly={monthly}
				playing={playing}
				onPlay={setPlaying}
				onSeek={setDate}
				onStep={setMonthly}
			/>
			{panel && (
				<Modal
					title={{ sources: "数据来源", method: "方法说明", share: "分享视图" }[panel]}
					close={() => setPanel(null)}
				>
					{panel === "sources" ? (
						<Sources data={data} />
					) : panel === "method" ? (
						<Method />
					) : (
						<input
							aria-label="版本链接"
							value={url.href}
							readOnly
							onFocus={(e) => e.target.select()}
						/>
					)}
				</Modal>
			)}
		</div>
	);
}
