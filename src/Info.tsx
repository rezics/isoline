import { ArrowUpRight, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { type Evidence, readPart, type Release } from "./data";

export function Modal({
	title,
	close,
	children,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		return () => dialog.close();
	}, []);
	return (
		<dialog
			aria-label={title}
			ref={ref}
			onCancel={close}
			onClick={(e) => {
				if (e.target === ref.current) close();
			}}
		>
			<div>
				<header>
					<h2>{title}</h2>
					<button title="关闭" onClick={close}>
						<X size={19} />
					</button>
				</header>
				<div className="prose">{children}</div>
			</div>
		</dialog>
	);
}

function Link({ url, children }: { url: string; children: ReactNode }) {
	return (
		<a href={url} target="_blank" rel="noreferrer">
			{children} <ArrowUpRight size={13} />
		</a>
	);
}
function Studies({ evidence: e }: { evidence: Evidence }) {
	const [imo, setImo] = useState(1),
		[physics, setPhysics] = useState(0),
		[work, setWork] = useState(6);
	const [median, setMedian] = useState(true);
	const math = e.imo.ai[imo]!,
		ref = e.imo.human.find((h) => h.edition === math.edition)!;
	const dist = ref.distributions.find((r) => r.item === "total")!;
	const gap = math.score - (median ? dist.p50 : dist.p90);
	const phy = e.phybench.ai[physics]!;
	const pair = e.gdpval.ai[work]!;
	return (
		<>
			<h4>国际数学奥林匹克 · IMO {math.edition}</h4>
			<select aria-label="IMO 评测系统" value={imo} onChange={(ev) => setImo(+ev.target.value)}>
				{e.imo.ai.map((m, i) => (
					<option key={m.system} value={i}>
						{m.edition} · {m.system}
					</option>
				))}
			</select>
			<p>
				{math.score} / 42 分。同届 {dist.n} 名选手中，同分折半后的百分位为 P
				{math.midrank_pct.toFixed(2)}。
			</p>
			<div className="reference">
				<div className="switch compact">
					{[true, false].map((m) => (
						<button key={String(m)} aria-pressed={median === m} onClick={() => setMedian(m)}>
							{m ? "P50" : "P90"}
						</button>
					))}
				</div>
				<strong>
					{median ? dist.p50 : dist.p90} 分 ·{" "}
					{gap === 0 ? "与基准持平" : (gap > 0 ? "高于" : "低于") + "基准 " + Math.abs(gap) + " 分"}
				</strong>
			</div>
			<Link url={ref.source}>选手成绩</Link>　<Link url={math.source}>系统成绩</Link>
			<h4>物理推理 · PHYBench</h4>
			<select
				aria-label="PHYBench 评测系统"
				value={physics}
				onChange={(ev) => setPhysics(+ev.target.value)}
			>
				{e.phybench.ai.map((m, i) => (
					<option key={m.system} value={i}>
						{m.system}
					</option>
				))}
			</select>
			<p>
				正确率 {phy.accuracy_pct}%，{e.phybench.human.people} 名学生抽样均值{" "}
				{e.phybench.human.mean_accuracy_pct}%，相差 {phy.accuracy_gap_pp.toFixed(1)}{" "}
				个百分点。模型与学生的作答范围不同。
			</p>
			<Link url={e.phybench.source}>论文图 1 与第 4.2 节</Link>
			<h4>专业工作 · GDPval Gold</h4>
			<select
				aria-label="GDPval 评测系统"
				value={work}
				onChange={(ev) => setWork(+ev.target.value)}
			>
				{e.gdpval.ai.map((m, i) => (
					<option key={m.system} value={i}>
						{m.system}
					</option>
				))}
			</select>
			<p>
				在 220 项任务的总体配对评审中，胜出或打平的比例为 {pair.win_or_tie_pct}%。未分配给单个职业。
			</p>
			<Link url={e.gdpval.source}>评测说明</Link>　
			<Link url="https://arxiv.org/html/2510.04374v1">论文图 5</Link>
			{e.supplement?.map((r) => (
				<div className="entry" key={r.id}>
					<h4>
						{r.series} · {r.metric}
					</h4>
					<p>
						{r.subject} · {r.value}
						{r.unit}。{r.scope}
					</p>
					<Link url={r.url}>
						{r.locator} · {r.date}
					</Link>
				</div>
			))}
		</>
	);
}
export function Sources({ data }: { data: Release }) {
	const [evidence, setEvidence] = useState<Evidence>();
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		readPart<Evidence>(data.atlas.hash)
			.then(setEvidence)
			.catch(() => setFailed(true));
	}, [data]);
	return (
		<>
			<h3>能力曲面 · 示意数据</h3>
			<p>
				100 项任务由模拟函数生成，仅演示地形与时间的关系。分值与位置不代表测量结论。视觉参考为 Wang
				Jie 的《人类与 AI 的工作能力对比》示意图。
			</p>
			<h3>实测峰值 · Epoch AI</h3>
			<p>
				{data.series.length} 项评测，{data.count.toLocaleString("en-US")} 条带日期的记录。另有{" "}
				{data.undated} 条缺少开始时间，未放入回放。仅选用 Epoch AI 自有评测数据，按 UTC
				开始日计算各表 mean_score 的历史最高值。
			</p>
			<Link url={data.source.source}>{data.source.credit}</Link>　
			<Link url={data.source.license}>CC BY 4.0</Link>
			<p className="small">
				采集于 {data.source.collectedAt.slice(0, 10)} UTC · 版本 {data.id.slice(0, 12)}
			</p>
			<h3>人机对照 · 研究样本</h3>
			<p>Atlas 快照 {data.atlas.snapshot}。这 30 条成绩仅适用于对应任务及参照组，独立于地图。</p>
			{evidence ? (
				<Studies evidence={evidence} />
			) : failed ? (
				<p role="alert">研究样本读取失败</p>
			) : (
				<p>正在读取研究样本…</p>
			)}
		</>
	);
}
export function Method() {
	return (
		<>
			<h3>怎么看这张图？</h3>
			<p>
				能力曲面把 100 个任务放在固定位置。下层是任务格，中间的半透明网格代表假设的人类基准
				1.00×。上层曲面离基准面越高，模拟比值越大。曲面与基准面相交的线标出两者相等的位置。
			</p>
			<p>
				从青绿到赭色，颜色随模拟比值连续变化。点选任务可查看该格中心的值。拖动「层间距」会让曲面和基准面一起升降，数值保持不变。选择「单看底图」可以从上方查看全部任务。
			</p>
			<h3>实测峰值怎么算？</h3>
			<p>
				每格只比较同一评测表内的记录。截至所选日期，取 mean_score
				最高的一次运行，并列时保留先出现的记录。各格可能来自不同模型、预算与运行配置。方柱表示各自量表上的分数，不能合成总分，也不能推断人类水平。
			</p>
			<h3>时间轴表示什么？</h3>
			<p>
				实测图按评测开始日（UTC）回看，同一日显示截至当天的峰值。月视图用月末，末月截止到最后一条评测。刻度上方标记有新峰值的时间。首次记录前留空，此后没有更新时保留上次峰值。评测开始日与成绩公开日可能不同。
			</p>
			<p>
				分享链接会固定资料版本和所选日期。新收录的历史记录可能修正新版曲线，已发布的旧版仍可按原链接查看。
			</p>
		</>
	);
}
