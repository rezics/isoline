import {
	CalendarDays,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Pause,
	Play,
	Layers,
	ChartSpline,
	ChartNoAxesCombined,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { between, duration } from "./replay";
import type { MapControls } from "./scene";
import type { Cell } from "./terrain";
import "./playback.css";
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
	smooth: boolean;
	onSmooth: (smooth: boolean) => void;
	engine: RefObject<MapControls | null>;
	getCells: (date: string) => Cell[];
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
	smooth,
	onSmooth,
	engine,
	getCells,
	onPlay,
	onSeek,
	onStep,
}: Props) {
	const [speed, setSpeed] = useState(1);
	const first = dates[0];
	const last = dates.at(-1);
	const from = first ?? data.to;
	const steps = useMemo(() => calendar(from, data.to, monthly), [from, data.to, monthly]);
	const max = steps.length - 1;
	const index = Math.max(0, steps.indexOf(date));
	const beforeStart = date < from;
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
	const rail = useRef<HTMLDivElement>(null);
	const readout = useRef<HTMLSpanElement>(null);
	const restart = useRef(false);
	const prior = useRef<Cell[] | undefined>(undefined);
	const cursor = useRef(date);
	const rate = useRef(speed);
	rate.current = speed;
	function togglePlay() {
		if (playing) {
			onPlay(false);
			onSeek(cursor.current);
			return;
		}
		if (!first || !last) return;
		// Automatic playback uses exact days, even for records in the same month.
		prior.current = undefined;
		restart.current = snapshot || date >= last || date <= first;
		const start = restart.current
			? first
			: smooth
				? date
				: (dates.findLast((d) => d <= date) ?? first);
		cursor.current = start;
		onStep(false);
		onSeek(start);
		onPlay(true);
	}
	useLayoutEffect(() => {
		if (!playing) return;
		const next = dates.find((d) => d > date);
		// Multi-date playback starts with the first known cells already in place.
		// At each boundary the new day owns the animation of its arrivals.
		const target = smooth ? getCells(next ?? date) : null;
		const intro = restart.current && !next && smooth ? (engine.current?.introMs ?? 1280) : 0;
		const hold = !next ? (intro ? 0 : 1120) : smooth ? duration(date, next) : 850;
		const progress = rail.current!;
		const text = readout.current!;
		const endIndex = next ? steps.indexOf(next) : index;
		let raf = 0,
			elapsed = 0,
			previous = performance.now();
		cursor.current = date;
		function tick(now: number) {
			// Avoid fast-forwarding the map on return from a suspended tab.
			elapsed += Math.max(0, Math.min(100, now - previous)) * rate.current;
			previous = now;
			if (elapsed < intro) {
				engine.current?.preview(null, elapsed / intro);
			} else if (elapsed < intro + hold) {
				if (target) {
					const phase = (elapsed - intro) / hold;
					engine.current?.preview(target, phase, prior.current);
					if (next) {
						const at = between(date, next, phase);
						if (at !== cursor.current) {
							cursor.current = at;
							text.textContent = at.replaceAll("-", ".");
						}
						const offset = index + phase * (endIndex - index);
						progress.style.setProperty("--played", (100 * offset) / Math.max(1, max) + "%");
					}
				}
			} else {
				restart.current = false;
				prior.current = next && smooth ? getCells(date) : undefined;
				if (next) onSeek(next);
				else onPlay(false);
				return;
			}
			raf = requestAnimationFrame(tick);
		}
		if (intro) engine.current?.preview(null, 0);
		else if (target) engine.current?.preview(target, 0, prior.current);
		raf = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(raf);
			progress.style.removeProperty("--played");
		};
	}, [playing, smooth, dates, date, engine, getCells, index, max, steps, onPlay, onSeek]);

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
					disabled={!first || (!snapshot && index <= 0)}
					onClick={() => seek(snapshot ? index : index - 1)}
				>
					<ChevronLeft />
				</button>
				<button
					className="play"
					title={playing ? t.pause : t.play}
					aria-label={playing ? t.pause : t.play}
					disabled={!first}
					onClick={togglePlay}
				>
					{playing ? (
						<Pause size={18} fill="currentColor" />
					) : (
						<Play size={18} fill="currentColor" />
					)}
				</button>
				<button
					title={monthly ? t.nextMonth : t.nextDay}
					disabled={!first || (!beforeStart && index >= max)}
					onClick={() => seek(beforeStart ? 0 : index + 1)}
				>
					<ChevronRight />
				</button>
			</div>
			<label className="date" dir="ltr">
				<CalendarDays size={17} />
				<span key={playing && smooth ? date : "selected"} ref={readout}>
					{date.slice(0, showMonth ? 7 : 10).replaceAll("-", ".")}
				</span>
				<ChevronDown size={14} />
				<input
					type={showMonth ? "month" : "date"}
					aria-label={t.chooseDate}
					disabled={!first}
					min={from.slice(0, showMonth ? 7 : 10)}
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
				<div ref={rail} className={"rail" + (playing && smooth ? " flowing" : "")}>
					<span className="filled" style={{ width: "var(--played," + position + "%)" }} />
					{first &&
						steps.map((day, i) => {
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
					{first &&
						Array.from({ length: Math.min(max + 1, 7) }, (_, i) => {
							const n = Math.round((max * i) / Math.max(1, Math.min(max, 6)));
							return (
								<span
									key={n}
									className={"tickLabel" + (n === 0 || n === max ? " endpoint" : "")}
									style={{ left: (n / Math.max(1, max)) * 100 + "%" }}
								>
									{(!monthly && max < 186 ? steps[n]!.slice(5) : steps[n]!.slice(0, 7)).replace(
										"-",
										".",
									)}
								</span>
							);
						})}
					<input
						type="range"
						disabled={!first || max === 0}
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
				<label className="playStyle" title={smooth ? t.motionNote : t.keyframes}>
					{smooth ? <ChartSpline /> : <ChartNoAxesCombined />}
					<span>{smooth ? t.smooth : t.keyframes}</span>
					<ChevronDown />
					<select
						aria-label={t.play + " · " + (smooth ? t.smooth : t.keyframes)}
						value={smooth ? "smooth" : "records"}
						onChange={(e) => {
							onPlay(false);
							onSmooth(e.target.value === "smooth");
						}}
					>
						<option value="smooth">{t.smooth}</option>
						<option value="records">{t.keyframes}</option>
					</select>
				</label>
				<div className="switch compact" aria-label={t.step}>
					<button disabled={!first} aria-pressed={showMonth} onClick={() => changeInterval(true)}>
						{t.month}
					</button>
					<button
						disabled={!first}
						aria-pressed={!monthly && !snapshot}
						onClick={() => changeInterval(false)}
					>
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
