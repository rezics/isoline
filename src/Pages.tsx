import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { readPart, type Evidence, type Release } from "./data";
import type { AtlasMap } from "./engine";
import type { Text } from "./i18n";
import { Link } from "./Info";
import type { Navigation } from "./navigation";
import "./pages.css";

const repo = "https://github.com/rezics/isoline";
type PageProps = { data: Release; text: Text };

// Short display names only. The selected release supplies the inventory,
// original links, full attribution, revision notes and license terms.
const sourceNames: Record<string, string> = {
	frontier: "Epoch AI · O*NET® · GDPval · SIMPLER · LIBERO · MMLU-Pro · MLE-bench · LiveBench",
	benchmarks: "Epoch AI · Capabilities & benchmarking",
	professions:
		"FrontierMath · IMO · GPQA · GDPval · MClass-D · PaperBench · LawGeex · ForecastBench",
	research: "arXiv · Category Taxonomy",
	academic: "OpenAlex · Subfields",
	subjects: "TIGER-Lab · MMLU-Pro",
	math: "LiveBench v1",
	engineering: "OpenAI · MLE-bench",
	livebench: "LiveBench v2",
	extended: "Epoch AI · Precision Chess",
	onet: "Computer tasks from every job, done by AI · O*NET®",
	demanding: "Computer tasks from every job, done by AI · O*NET®",
	employment: "BLS · National Employment Matrix · O*NET®",
	skills: "BLS · Skills Data · O*NET®",
	gdpval: "Computer tasks from every job, done by AI · OpenAI GDPval · BLS",
	economy: "BLS · Employment Projections",
	education: "NCES · CIP · BLS",
	embodied: "SIMPLER · LIBERO · CogACT · OpenVLA · OpenVLA-OFT · X-VLA",
};

function domain(href: string) {
	return new URL(href).hostname.replace(/^www\./, "");
}
function sourceName(map: AtlasMap) {
	if (map.id === "human" && map.cells.some((c) => c.series))
		return "BIG-bench · OSWorld · Agent S · BLINK · MANBench · DNC · LifePrompt · GPQA Diamond · OpenAI · Epoch AI · IMO · PHYBench · GDPval";
	if (map.id === "human" && map.defaultReference)
		return "BIG-bench · OSWorld · BLINK · MANBench · DNC · LifePrompt · IMO · PHYBench · GDPval";
	return sourceNames[map.id] ?? map.credit.split(". ")[0] ?? domain(map.source);
}
// A map can combine several papers or leaderboard revisions. Keep distinct
// record links even when many cells refer to the same file.
function Citations({ map }: { map: AtlasMap }) {
	const links = new Set<string>();
	for (const cell of map.cells) {
		if (cell.humanUrl) links.add(cell.humanUrl);
		if (cell.series === "benchmarks/gpqa_diamond")
			links.add("https://epoch.ai/benchmarks/gpqa-diamond/review");
		// Link the pinned task directory here. Each inspector links its exact score files.
		if (cell.humanUrl?.endsWith("/bigbench/benchmark_tasks/task_human_eval.pkl")) {
			links.add(new URL(".", cell.humanUrl).href.replace("/blob/", "/tree/"));
			for (const e of cell.events ?? [])
				if (e.url) links.add(new URL("../../", e.url).href.replace("/blob/", "/tree/"));
			continue;
		}
		for (const event of cell.events ?? []) if (event.url) links.add(event.url);
	}
	links.delete(map.source);
	if (!links.size) return null;
	return (
		<div className="citations" dir="ltr">
			{[...links].map((href) => {
				const parts = new URL(href).pathname.split("/").filter(Boolean);
				const file = parts.at(-1);
				const suffix = file?.endsWith(".csv") ? parts.at(-2)?.slice(0, 12) + "/" + file : file;
				return (
					<Link key={href} href={href}>
						{domain(href)}
						{suffix && suffix.length < 45 ? " / " + suffix : ""}
					</Link>
				);
			})}
		</div>
	);
}
function Credit({ value }: { value: string }) {
	return (
		<>
			{value.split(/(https:\/\/[^\s·)]+)/g).map((chunk, i) =>
				chunk.startsWith("https://") ? (
					<Link key={i} href={chunk.replace(/[.,]$/, "")}>
						{chunk.split("/")[2]}
					</Link>
				) : (
					chunk
				),
			)}
		</>
	);
}
function Archive({ data, text }: PageProps) {
	const { t, label } = text;
	const [notes, setNotes] = useState<Evidence["supplement"]>();
	useEffect(() => {
		readPart<Evidence>(data.atlas.hash)
			.then((e) => setNotes(e.supplement))
			.catch(() => setNotes([]));
	}, [data]);
	return (
		<section className="archive">
			<h2>{t.origin}</h2>
			<Link href={repo + "/tree/main/research/atlas-2026-12-29"}>
				AI Capability Atlas · {data.atlas.snapshot}
			</Link>
			<p>Wang Jie · 人类与 AI 的工作能力对比 · 2026</p>
			{notes?.map((n) => (
				<div key={n.id}>
					<h3>
						{t.supplement} · {n.series}
					</h3>
					<p>
						{label(n.subject)} · {label(n.metric)} · {n.value}
						{n.unit} · {label(n.scope)}
					</p>
					<Link href={n.url}>
						{n.locator} · {n.date}
					</Link>
				</div>
			))}
		</section>
	);
}

function Version({ data, text }: PageProps) {
	return (
		<p className="version">
			{text.t.version} · <code title={data.id}>{data.id.slice(0, 16)}</code> ·{" "}
			<bdi>{data.to} UTC</bdi>
		</p>
	);
}

export function About({ text, data, nav }: PageProps & { nav: Navigation }) {
	const { t, label } = text;
	return (
		<>
			<div className="introduction">
				<div>
					<h1>
						{t.about} <bdi>ISOLINE</bdi>
					</h1>
					<p className="tagline">{t.tagline}</p>
					<p>{t.intro}</p>
					<div className="references">
						<Link href={repo}>{t.repository}</Link>
						<Link href="https://github.com/rezics">REZICS</Link>
						<Link href="https://www.dictionaryofcolorcombinations.com/#combination-263">
							<span className="swatches" aria-hidden />
							Sanzo Wada · 263
						</Link>
					</div>
				</div>
				<img src="/isoline.svg" alt="" />
			</div>
			<section aria-labelledby="source-index">
				<div className="indexHeader">
					<h2 id="source-index">{t.sources}</h2>
					<Version data={data} text={text} />
				</div>
				<ul className="sourceIndex">
					{data.maps.map((m) => (
						<li key={m.id}>
							<a {...nav.link("sources", m.id)} title={t.details}>
								<strong>{label(m.name)}</strong>
								<bdi>{sourceName(m)}</bdi>
								<ChevronRight />
							</a>
							<Link href={m.source}>{domain(m.source)}</Link>
						</li>
					))}
				</ul>
			</section>
			<Archive data={data} text={text} />
		</>
	);
}

export function Sources({
	text,
	data,
	map,
	source,
}: PageProps & { map: AtlasMap; source: string }) {
	const { t, label } = text;
	const first =
		data.maps.find((m) => m.id === source) ?? (map.id === "custom" ? data.maps[0]! : map);
	return (
		<>
			<h1>{t.sources}</h1>
			<p>{t.sourceNote}</p>
			<Version data={data} text={text} />
			<section className="sourceDocs" key={first.id}>
				{[first, ...data.maps.filter((m) => m.id !== first.id)].map((m, i) => (
					<details key={m.id} className="srcDoc" id={m.id} open={i === 0}>
						<summary>
							<strong>{label(m.name)}</strong>
							<bdi>{sourceName(m)}</bdi>
							<ChevronDown />
						</summary>
						<div>
							<p>{label(m.about)}</p>
							{m.id === "frontier" && <p>{t.snapshotNote}</p>}
							<div className="references">
								<Link href={m.source}>{domain(m.source)}</Link>
								{["academic", "research", "subjects", "engineering", "math", "livebench"].includes(
									m.id,
								) && <Link href={repo + "/tree/main/data/science"}>{t.data}</Link>}
								<span>
									{t.cells} · {text.number(m.cells.length)}
								</span>
							</div>
							<p className="attribution" dir="auto">
								<Credit value={m.credit} />
							</p>
							<Citations map={m} />
							{m.id === "benchmarks" && (
								<small>
									{data.count.toLocaleString(text.locale)} · {data.source.collectedAt.slice(0, 10)}{" "}
									UTC · {data.undated} {t.unknown}
								</small>
							)}
						</div>
					</details>
				))}
			</section>
			<Archive data={data} text={text} />
		</>
	);
}

export function Method({ text }: { text: Text }) {
	const { t } = text;
	return (
		<>
			<h1>{t.method}</h1>
			<section>
				<h2>{t.read}</h2>
				<p>{t.readBody}</p>
				<div className="references">
					{(["measured", "estimated", "unknown"] as const).map((k) => (
						<span className={"evidence " + k} key={k}>
							{t[k]}
						</span>
					))}
				</div>
			</section>
			<section>
				<h2>{t.units}</h2>
				<p>{t.unitsBody}</p>
				<p className="referenceNote">
					<b>{t.level}</b> · {t.cellMean} ({t.measured} + {t.estimated})
				</p>
			</section>
			<section>
				<h2>{t.estimated}</h2>
				<p>{t.estimateRule}</p>
				<p>{t.notHuman}</p>
				<Link href={repo + "/blob/main/docs/backtest.md"}>
					{t.estimated} · {text.label("Occupational skills")} · MAE
				</Link>
			</section>
			<section>
				<h2>{t.time}</h2>
				<p>{t.snapshotNote}</p>
				<p>{t.timeBody}</p>
				<p>{t.datesNote}</p>
				<Link href={repo + "/blob/main/docs/methodology.md"}>{t.method}</Link>
			</section>
		</>
	);
}
