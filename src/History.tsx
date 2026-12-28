import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Peak, Release } from "./data";

type Props = { peaks: Peak[]; date: string; data: Release; jump: (date: string) => void };

// Establishing a first record and improving an old high are separate events.
export function History({ peaks, date, data, jump }: Props) {
	const days = [...new Set(peaks.map((p) => p.started.slice(0, 10)))];
	const before = days.findLast((day) => day < date);
	const after = days.find((day) => day > date);
	const duration = Math.max(1, Date.parse(data.to) - Date.parse(data.from));
	const x = (day: string) => ((Date.parse(day) - Date.parse(data.from)) / duration) * 228 + 2;
	const y = (peak: Peak) => 48 - peak.score * 44;
	const events = peaks.filter((p) => p.started.slice(0, 10) <= date);
	const first = events[0];
	const path = first
		? "M " +
			x(first.started.slice(0, 10)) +
			" " +
			y(first) +
			events
				.slice(1)
				.map((p) => " H " + x(p.started.slice(0, 10)) + " V " + y(p))
				.join("") +
			" H " +
			x(date)
		: "";
	return (
		<div className="history">
			<div className="section">
				<span>峰值变化 · {date}</span>
				<div>
					<button title="上个纪录日" disabled={!before} onClick={() => before && jump(before)}>
						<ChevronLeft />
					</button>
					<button title="下个纪录日" disabled={!after} onClick={() => after && jump(after)}>
						<ChevronRight />
					</button>
				</div>
			</div>
			<svg
				viewBox="0 0 232 50"
				role="img"
				aria-label={"截至 " + date + " 已出现 " + events.length + " 次首次纪录或新高"}
			>
				<path d="M2 4H230 M2 26H230 M2 48H230" stroke="#dce3ef" strokeWidth="1" fill="none" />
				<path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" />
				{events.map((p) => (
					<circle key={p.id} cx={x(p.started.slice(0, 10))} cy={y(p)} r={2} fill="currentColor" />
				))}
			</svg>
		</div>
	);
}
