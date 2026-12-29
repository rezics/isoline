import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, Clipboard, Download, Link2, LoaderCircle, RotateCw } from "lucide-react";
import type { Text } from "./i18n";
import type { MapControls } from "./scene";
import type { Frame } from "./terrain";
import type { Item } from "./presentation";
import type { CardInfo } from "./card";
import { download, save } from "./export";

type Preview = { blob: Blob; src: string };
export function Share({
	text,
	title,
	frame,
	engine,
	table,
	tableRows,
	meta,
}: {
	text: Text;
	title: string;
	frame: Frame & { cells: Item[] };
	engine: RefObject<MapControls | null>;
	table: boolean;
	tableRows: RefObject<Item[] | null>;
	meta: CardInfo;
}) {
	const { t } = text;
	const [preview, setPreview] = useState<Preview>();
	const [failed, setFailed] = useState(false);
	const [attempt, retry] = useState(0);
	const [feedback, setFeedback] = useState<"link" | "png" | "error" | null>(null);
	const link = useRef<HTMLInputElement>(null);
	useEffect(() => {
		const request = new AbortController();
		let src: string | undefined;
		let waiting = 0;
		setPreview(undefined);
		setFailed(false);
		async function create() {
			const empty = !frame.cells.some((c) => c.value !== null);
			if (!table && !empty && !engine.current) {
				// The user can open Share while the viewer module is loading.
				waiting = requestAnimationFrame(create);
				return;
			}
			try {
				const source = table
					? { rows: tableRows.current ?? frame.cells }
					: empty
						? null
						: { scene: engine.current! };
				const { renderCard } = await import("./card");
				request.signal.throwIfAborted();
				const blob = await renderCard(meta, title, frame, source, text, request.signal);
				if (request.signal.aborted) return;
				src = URL.createObjectURL(blob);
				setPreview({ blob, src });
			} catch {
				if (!request.signal.aborted) setFailed(true);
			}
		}
		void create();
		return () => {
			request.abort();
			cancelAnimationFrame(waiting);
			if (src) URL.revokeObjectURL(src);
		};
	}, [frame, engine, table, tableRows, meta, title, text, attempt]);
	useEffect(() => {
		if (!feedback || feedback === "error") return;
		const timer = window.setTimeout(() => setFeedback(null), 2200);
		return () => clearTimeout(timer);
	}, [feedback]);
	async function copy(kind: "png" | "link") {
		try {
			// The PNG is ready before this gesture, including in browsers
			// that require clipboard.write to run directly in a click handler.
			if (kind === "png") {
				if (!preview) return;
				await navigator.clipboard.write([new ClipboardItem({ "image/png": preview.blob })]);
			} else await navigator.clipboard.writeText(meta.url);
			setFeedback(kind);
		} catch {
			setFeedback("error");
			if (kind === "link") link.current?.select();
		}
	}
	return (
		<div className="shareCard">
			<div className="preview" aria-busy={!preview && !failed}>
				{preview ? (
					<a href={preview.src} target="_blank" rel="noopener" title={t.image + " · PNG"}>
						<img src={preview.src} alt={[title, meta.metric, meta.date].join(" · ")} />
					</a>
				) : failed ? (
					<div role="alert">
						{t.imageFailed}
						<button onClick={() => retry((n) => n + 1)}>
							<RotateCw />
							{t.retry}
						</button>
					</div>
				) : (
					<LoaderCircle role="status" aria-label={t.image + " · PNG"} />
				)}
			</div>
			<div className="actions imageActions">
				<button className="primary" disabled={!preview} onClick={() => copy("png")}>
					{feedback === "png" ? <Check /> : <Clipboard />}
					{feedback === "png" ? t.pngCopied : t.copyPng}
				</button>
				<button
					disabled={!preview}
					onClick={() =>
						preview && save("isoline-" + meta.map + "-" + meta.date + ".png", preview.blob)
					}
				>
					<Download />
					{t.download} PNG
				</button>
				<div className="dataActions">
					{(["csv", "json"] as const).map((k) => (
						<button key={k} onClick={() => download(frame.cells, meta, k)}>
							<Download />
							{k.toUpperCase()}
						</button>
					))}
				</div>
			</div>
			{feedback === "error" && (
				<div role="alert" className="copyError">
					{t.copyFailed}
				</div>
			)}
			<div className="actions linkActions">
				<input
					ref={link}
					readOnly
					id="permalink"
					dir="ltr"
					aria-label={t.permalink}
					title={t.shareNote}
					value={meta.url}
					onFocus={(e) => e.target.select()}
				/>
				<button onClick={() => copy("link")}>
					{feedback === "link" ? <Check /> : <Link2 />}
					{feedback === "link" ? t.copied : t.copy}
				</button>
			</div>
			<span className="srOnly" role="status">
				{feedback === "link" ? t.copied : feedback === "png" ? t.pngCopied : ""}
			</span>
		</div>
	);
}
