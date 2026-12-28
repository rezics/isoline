import { asOf, type Peak, type Release } from "./data";

// Stable visual design fixture. Never fed to the measurement or publication pipeline.
export const TASKS = [
	"代码审查 算法设计 训练模型 数据建模 创作小说 撰写文档 分析风险 评估企业 设计界面 平面设计",
	"编写代码 数学推理 优化查询 统计分析 撰写报告 阅读理解 处理投诉 识别图像 解读图纸 排版设计",
	"系统配置 逻辑证明 调试程序 检索文献 摘要提取 语言翻译 客户服务 影像判读 剪辑视频 制作动画",
	"测试软件 排查故障 核对账目 审查合同 讲解习题 校对书稿 整理证据 模式识别 修复图像 规划路线",
	"调试电路 配置资产 审批预算 估算误差 咨询答疑 主持会议 现场采访 分析客户 安排班次 组织活动",
	"装配电机 统计库存 制定战略 评估政策 制作样机 教授课程 谈判报价 指导演员 设计住宅 调度货运",
	"维修设备 验收工程 调配物资 采购原料 焊接钢材 撒播种子 带客看房 训练球员 检修汽车 驾驶飞机",
	"搬运货物 车辆保养 产品质检 组装家具 铺设管道 修剪树篱 清洁厨房 熨烫衣物 烹饪菜肴 修整头发",
	"操作机床 驾驶货车 安装门窗 铺设地板 灌溉农田 采摘果蔬 端菜上桌 绘画写生 协助翻身 照顾幼儿",
	"修补墙面 搭建支架 更换轮胎 组装电脑 测量裁衣 整理花园 维修水管 辅导健身 现场救援 照护老人",
].flatMap((row) => row.split(" "));

export type Cell = { key: string; name: string; value: number | null; run?: Peak };
export type Frame = {
	measured: boolean;
	cells: Cell[];
	size: number;
	progress: number;
	plane: boolean;
	separation: number;
	baseOnly: boolean;
};

function hill(x: number, z: number, width: number, depth: number) {
	return Math.exp(-((x / width) ** 2 + (z / depth) ** 2));
}

// Coordinates are fractions of the task map, sampled at each tile's center.
export function surface(u: number, v: number, t: number) {
	const x = u * 10,
		z = v * 10;
	const ripple =
		0.046 * Math.cos(x * 2.5 + z * 1.6) +
		0.04 * Math.sin(z * 3.2 - x * 0.8) +
		0.025 * Math.cos(x * 4 - z);
	return (
		0.18 +
		0.19 * t +
		(0.26 + 0.12 * t) * (1 - v) +
		ripple +
		(0.48 + 1.16 * t ** 1.35) * hill(x - 1.48, z - 1.55, 1.52, 2.19) +
		(0.34 + 0.65 * Math.sqrt(t)) * hill(x - 5.46, z - 2.6, 1.34, 1.83) +
		(0.08 + 0.7 * t * t) * hill(x - 7.72, z - 1.8, 1.14, 1.5) +
		(0.13 + 0.46 * t) * hill(x - 2.2, z - 4.65, 1.32, 1.6) +
		(0.04 + 0.26 * t) * hill(x - 6.48, z - 6.18, 1.7, 1.66) +
		0.14 * hill(x - 9, z - 7.15, 1.4, 2.55)
	);
}
export function makeFrame(
	data: Release,
	date: string,
	measured: boolean,
	plane: boolean,
	separation = 1,
	baseOnly = false,
): Frame {
	const progress =
		(Date.parse(date) - Date.parse(data.from)) /
		Math.max(Date.parse(data.to) - Date.parse(data.from), 1);
	if (measured) {
		return {
			measured,
			baseOnly: false,
			separation: 1,
			size: 4,
			progress,
			plane: false,
			cells: data.series.map((s) => {
				const run = asOf(s.peaks, date);
				return { key: s.key, name: s.name, run, value: run?.score ?? null };
			}),
		};
	}
	return {
		measured,
		size: 10,
		progress,
		plane: plane && !baseOnly,
		separation,
		baseOnly,
		cells: TASKS.map((name, i) => ({
			key: "t" + i,
			name,
			value: surface(((i % 10) + 0.5) / 10, (Math.floor(i / 10) + 0.5) / 10, progress),
		})),
	};
}
export function formatValue(value: number | null, measured: boolean) {
	return value === null
		? "暂无记录"
		: measured
			? (100 * value).toFixed(1) + "%"
			: value.toFixed(2) + "×";
}
