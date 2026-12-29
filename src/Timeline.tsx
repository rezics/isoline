import {
	CalendarDays,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Pause,
	Play,
	Layers,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { calendar, monthEnd, type Release } from "./data";

import type { Messages } from "./i18n";
type Props = {
	t: Messages;
	dates: string[];
	data: Release;
	date: string;
	monthly: boolean;
	snapshot: boolean;
	onSnapshot?: () => void;
	playing: boolean;
	onPlay: (play: boolean) => void;
	onSeek: (date: string) => void;
	onStep: (monthly: boolean) => void;
};
export function Timeline({
	t,
	dates,
	data,
	date,
	monthly,
	snapshot,
	onSnapshot,
	playing,
	onPlay,
	onSeek,
	onStep,
}: Props) {
	const [speed, setSpeed] = useState(1);
	const steps = useMemo(() => calendar(data.from, data.to, monthly), [data, monthly]);
	const max = steps.length - 1;
	const index = steps.indexOf(date);
	const showMonth = monthly && !snapshot;
	const seek = (i: number) => {
		onPlay(false);
		onSeek(steps[i]!);
	};
	const position = (index / Math.max(1, max)) * 100;
	const marks = useMemo(
		() => new Set(dates.map((day) => day.slice(0, monthly ? 7 : 10))),
		[dates, monthly],
	);
	useEffect(() => {
		if (!playing) return;
		if (index === max) {
			onPlay(false);
			return;
		}
		const id = window.setTimeout(() => onSeek(steps[index + 1]!), (monthly ? 740 : 105) / speed);
		return () => clearTimeout(id);
	}, [playing, speed, index, max, monthly, steps, onSeek, onPlay]);
	function changeInterval(next: boolean) {
		if (next === monthly && !snapshot) return;
		onPlay(false);
		onStep(next);
		if (next) onSeek(monthEnd(date) > data.to ? data.to : monthEnd(date));
		else onSeek(date);
	}
	return (
		<footer className={"timeline" + (snapshot ? " inSnapshot" : "")}>
			<div dir="ltr" className="transport">
				<button
					title={snapshot ? t.timeSeries : monthly ? t.prevMonth : t.prevDay}
					disabled={!snapshot && index <= 0}
					onClick={() => seek(snapshot ? index : index - 1)}
				>
					<ChevronLeft />
				</button>
				<button
					className="play"
					title={playing ? t.pause : t.play}
					onClick={() => {
						if (index === max || snapshot) onSeek(steps[0]!);
						onPlay(!playing);
					}}
				>
					{playing ? (
						<Pause size={18} fill="currentColor" />
					) : (
						<Play size={18} fill="currentColor" />
					)}
				</button>
				<button
					title={monthly ? t.nextMonth : t.nextDay}
					disabled={index >= max}
					onClick={() => seek(index + 1)}
				>
					<ChevronRight />
				</button>
			</div>
			<label className="date" dir="ltr">
				<CalendarDays size={17} />
				<span>{date.slice(0, showMonth ? 7 : 10).replaceAll("-", ".")}</span>
				<ChevronDown size={14} />
				<input
					type={showMonth ? "month" : "date"}
					aria-label={t.chooseDate}
					min={data.from.slice(0, showMonth ? 7 : 10)}
					max={data.to.slice(0, showMonth ? 7 : 10)}
					value={date.slice(0, showMonth ? 7 : 10)}
					onClick={(e) => {
						try {
							e.currentTarget.showPicker?.();
						} catch {
							/* Native picker remains available. */
						}
					}}
					onChange={(e) => {
						const value = e.target.value;
						if (!value) return;
						if (snapshot && e.target.validity.valid) {
							onPlay(false);
							onStep(false);
							onSeek(value);
							return;
						}
						const chosen = steps.find((d) => (monthly ? d.startsWith(value) : d === value));
						if (chosen) {
							onPlay(false);
							onSeek(chosen);
						}
					}}
				/>
			</label>
			<div className="track" dir="ltr">
				<div className="rail">
					<span className="filled" style={{ width: position + "%" }} />
					{steps.map((day, i) => {
						const event = marks.has(day.slice(0, monthly ? 7 : 10));
						if (!monthly && !day.endsWith("-01") && !event) return null;
						return (
							<span
								key={day}
								className={"tick" + (event ? " event" : "")}
								style={{ left: (i / Math.max(1, max)) * 100 + "%" }}
							/>
						);
					})}
					{Array.from({ length: Math.min(max + 1, 7) }, (_, i) => {
						const n = Math.round((max * i) / Math.max(1, Math.min(max, 6)));
						return (
							<span
								key={n}
								className={"tickLabel" + (n === 0 || n === max ? " endpoint" : "")}
								style={{ left: (n / Math.max(1, max)) * 100 + "%" }}
							>
								{steps[n]!.slice(0, 7).replace("-", ".")}
							</span>
						);
					})}
					<input
						type="range"
						min={0}
						max={max}
						value={index}
						onChange={(e) => seek(+e.target.value)}
						onClick={snapshot ? (e) => seek(+e.currentTarget.value) : undefined}
						aria-label={t.timeline}
						aria-valuetext={snapshot ? t.snapshot : date}
					/>
				</div>
				{onSnapshot && (
					<button
						type="button"
						className="snapshotSwitch"
						dir="auto"
						title={t.snapshotNote}
						aria-label={t.snapshot}
						aria-pressed={snapshot}
						onClick={onSnapshot}
					>
						<Layers />
						<span>{t.snapshot}</span>
					</button>
				)}
			</div>
			<div className="timeOptions">
				<div className="switch compact" aria-label={t.step}>
					<button aria-pressed={showMonth} onClick={() => changeInterval(true)}>
						{t.month}
					</button>
					<button aria-pressed={!monthly && !snapshot} onClick={() => changeInterval(false)}>
						{t.day}
					</button>
				</div>
				<label className="speed">
					{speed}× <ChevronDown size={14} />
					<select aria-label={t.speed} value={speed} onChange={(e) => setSpeed(+e.target.value)}>
						{[0.5, 1, 2, 4].map((n) => (
							<option key={n} value={n}>
								{n}×
							</option>
						))}
					</select>
				</label>
			</div>
		</footer>
	);
}
