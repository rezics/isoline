import { useState } from "react";
import { ChevronDown, ArrowUpRight, TrendingUp } from "lucide-react";
import { referenceName } from "./Human";
import { reportDay, type Family } from "./engine";
import type { Text } from "./i18n";
import type { Batch, progress } from "./trends";
import { format } from "./presentation";

type Trends = ReturnType<typeof progress>;

export function trendLabels({ t, locale }: Text) {
	if (locale === "zh-Hans")
		return {
			title: "能力变化",
			multiple: "多期记录",
			up: "最高分提高",
			flat: "最高分不变",
			note: "每项任务从首批最高分追踪到所选日期，组内各项等权。仅统计有多期记录的任务。不同批次可能来自不同模型和团队。",
			archive: "计入 BIG-bench 的归档批次",
			timing: "归档日期仅表示成绩何时公开。",
			reports: "各批成绩",
			day: "当批最高",
			high: "历次最高",
			single: "当前只有一个报告日期",
			first: "首批",
			added: "首次收录",
			improved: "刷新最高分",
		};
	if (locale === "zh-Hant")
		return {
			title: "能力變化",
			multiple: "多期紀錄",
			up: "最高分提高",
			flat: "最高分不變",
			note: "每項任務從首批最高分追蹤到所選日期，組內各項等權。僅統計有多期紀錄的任務。不同批次可能來自不同模型和團隊。",
			archive: "計入 BIG-bench 的歸檔批次",
			timing: "歸檔日期僅表示成績何時公開。",
			reports: "各批成績",
			day: "當批最高",
			high: "歷次最高",
			single: "目前只有一個報告日期",
			first: "首批",
			added: "首次收錄",
			improved: "刷新最高分",
		};
	if (locale === "en")
		return {
			title: "Progress",
			multiple: "Multiple dates",
			up: "Higher peak",
			flat: "Unchanged peak",
			note: "Each task counts once. Compare the best AI score in its first report with the record by the selected date. Only tasks with multiple report dates qualify. Models and teams can vary.",
			archive: "Include BIG-bench archive revisions",
			timing: "Archive dates indicate when scores became public.",
			reports: "Report history",
			day: "Batch best",
			high: "Record",
			single: "Only one report date",
			first: "First report",
			added: "First reports",
			improved: "New records",
		};
	return {
		title: t.timeSeries,
		multiple: t.date + " ≥ 2",
		up: t.higher,
		flat: "=",
		note: t.datesNote,
		archive: "BIG-bench",
		timing: "",
		reports: t.timeSeries,
		day: t.date,
		high: t.record,
		single: t.date + " × 1",
		first: t.earlier,
		added: t.measured,
		improved: t.record,
	};
}

export function ProgressButton({
	text,
	stats,
	show,
}: {
	text: Text;
	stats: Trends;
	show: () => void;
}) {
	const words = trendLabels(text);
	return (
		<button className="trendButton" title={words.title} onClick={show}>
			<TrendingUp size={16} />
			<span>{words.title}</span>
			<bdi>{stats.improved}</bdi>
		</button>
	);
}

export function ProgressPanel({
	text,
	stats: full,
	date,
	family,
	select,
}: {
	text: Text;
	stats: Trends;
	date: string;
	family: Family;
	select: (i: number) => void;
}) {
	const { t, pct } = text;
	const words = trendLabels(text);
	const [active, toggle] = useState(0);
	const [includeArchive, setArchive] = useState(true);
	const stats = !includeArchive && full.withoutArchive ? full.withoutArchive : full;
	return (
		<section className={"trendPanel" + (family === "raw" ? "" : " withRef")}>
			<div className="trendHead">
				{[
					[words.multiple, stats.total],
					[words.up, stats.improved],
					[words.flat, stats.total - stats.improved],
				].map(([name, n]) => (
					<div key={name}>
						{name}
						<bdi>{n}</bdi>
					</div>
				))}
			</div>
			<p>
				<bdi>{date}</bdi> · {words.note}
			</p>
			{full.withoutArchive && (
				<label className="toggle archiveFilter">
					<input
						type="checkbox"
						checked={includeArchive}
						onChange={(e) => {
							setArchive(e.target.checked);
							toggle(0);
						}}
					/>
					<span>
						{words.archive} · <bdi>{full.total - full.withoutArchive.total}</bdi>
						<small>{words.timing}</small>
					</span>
				</label>
			)}
			<div className="trendColumns">
				<span>{t.group}</span>
				<span>AI · {words.first}</span>
				<span title={date}>AI · {words.high}</span>
				{family !== "raw" && (
					<span className="humanCol">
						{referenceName(family === "ratio" ? "mean" : family, text)}
					</span>
				)}
				<span>{t.delta}</span>
			</div>
			{stats.groups.map((g, i) => (
				<div key={g.name} className="trendGroup">
					<button
						className="trendColumns"
						aria-expanded={active === i}
						onClick={() => toggle(active === i ? -1 : i)}
					>
						<span>
							<ChevronDown size={15} />
							<span>
								{g.name} · {g.tasks.length}
								<small dir="ltr">
									{g.from} – {g.to}
								</small>
							</span>
						</span>
						<bdi>{pct(g.before, 2)}</bdi>
						<bdi>{pct(g.after, 2)}</bdi>
						{g.reference != null && <bdi className="humanCol">{pct(g.reference, 2)}</bdi>}
						<bdi>{format(text, "raw", g.gain, true)}</bdi>
					</button>
					{active === i &&
						g.tasks.map((task) => (
							<button
								key={task.item.key}
								className="trendColumns trendTask"
								onClick={() => select(task.index)}
							>
								<span>
									<ArrowUpRight size={13} />
									{task.item.name}
								</span>
								<bdi>{pct(task.before, 2)}</bdi>
								<bdi>{pct(task.after, 2)}</bdi>
								{task.item.result.baseline != null && (
									<bdi className="humanCol">{pct(task.item.result.baseline, 2)}</bdi>
								)}
								<bdi>{format(text, "raw", task.gain, true)}</bdi>
							</button>
						))}
				</div>
			))}
		</section>
	);
}

export function Reports({
	days,
	text,
	jump,
}: {
	days: Batch[];
	text: Text;
	jump: (day: string) => void;
}) {
	const { pct } = text;
	const words = trendLabels(text);
	const [all, setAll] = useState(false);
	const first = days[0];
	if (!first) return null;
	if (days.length === 1)
		return (
			<p className="small">
				{words.single} · <bdi>{reportDay(first.event)}</bdi>
			</p>
		);
	const end = days.at(-1)!;
	const start = Date.parse(first.event.date);
	const duration = Date.parse(end.event.date) - start;
	const x = (d: Batch) => 35 + ((Date.parse(d.event.date) - start) / duration) * 241;
	const y = (value: number) => 87 - 78 * value;
	const short = days.length > 5 && !all;
	const shown = short ? [first, ...days.slice(-3)] : days;
	return (
		<div className="reportSeries">
			<div className="section">
				<strong>
					{words.reports} · {days.length}
				</strong>
				<bdi>{format(text, "raw", end.best - first.best, true)}</bdi>
			</div>
			{days.length > 4 && (
				<svg
					className="reportPlot"
					viewBox="0 0 280 108"
					role="img"
					aria-label={words.reports}
					direction="ltr"
				>
					{[0, 0.5, 1].map((value) => (
						<g key={value}>
							<line x1="35" x2="276" y1={y(value)} y2={y(value)} stroke="#e3e6e0" strokeWidth="1" />
							<text x="30" y={y(value) + 3} textAnchor="end">
								{pct(value)}
							</text>
						</g>
					))}
					<text x="35" y="103">
						{first.event.date.slice(0, 7)}
					</text>
					<text x="276" y="103" textAnchor="end">
						{end.event.date.slice(0, 7)}
					</text>
					<path
						d={
							"M35 " +
							y(first.best) +
							days
								.slice(1)
								.map((d) => " H" + x(d) + " V" + y(d.best))
								.join("")
						}
						fill="none"
						stroke="#1b514b"
						strokeWidth="1.8"
					/>
					{days.map((d) => (
						<circle
							key={d.event.date}
							cx={x(d)}
							cy={y(d.event.score)}
							r={d.event.score === d.best ? 2.6 : 1.8}
							fill="#ce6b2b"
							opacity={d.event.score === d.best ? 1 : 0.68}
						>
							<title>
								{reportDay(d.event)} · {d.event.model} · {pct(d.event.score, 2)}
							</title>
						</circle>
					))}
				</svg>
			)}
			<div className="reportNumbers">
				<span>{text.t.date}</span>
				<span className="batchKey">{words.day}</span>
				<span className="recordKey">{words.high}</span>
			</div>
			{shown.map(({ event: e, best, count }) => (
				<div className="reportPoint" key={e.date}>
					{short && e === shown[1]!.event && (
						<button className="textLink expandBatches" onClick={() => setAll(true)}>
							{text.t.showAll} · {days.length}
							<ChevronDown size={13} />
						</button>
					)}
					<button className="reportNumbers" onClick={() => jump(e.date)} title={e.ref}>
						<bdi>{reportDay(e)}</bdi>
						<bdi>{pct(e.score, 2)}</bdi>
						<bdi>{pct(best, 2)}</bdi>
						<span className="reportBar" dir="ltr">
							<i style={{ width: 100 * e.score + "%" }} />
							<i style={{ left: 100 * best + "%" }} />
						</span>
					</button>
					<small>
						<a href={e.url} target="_blank" rel="noreferrer" title={e.ref}>
							<bdi>{e.model}</bdi> <ArrowUpRight size={12} />
						</a>
						{count > 1 && (
							<>
								{" "}
								· {text.t.model} × {count}
							</>
						)}
					</small>
				</div>
			))}
		</div>
	);
}
