# 数据来源与使用边界

[返回企划书](../企划书.md) · 调研记录截至 2026-12-29

为便于维护，先列随包数据，再列可持续接入的入口。第三方网址为上游入口，本包不含整站镜像、受限试题、完整模型回答或未公开专家材料。来源更新节奏是调研时的观察，不能当成服务承诺。

## A　决定地图构成的来源

| 编号 | 来源 | 可提取内容 | 随包状态与更新办法 |
|---|---|---|---|
| M01 | [arXiv Category Taxonomy](https://arxiv.org/category_taxonomy) | 分类代码、分组、物理分支、显式别名 | 已取目录。按季度比对分类变化，固定布局版本 |
| M02 | [OpenAlex 子学科](https://help.openalex.org/data/subfields/) · [API 实体](https://help.openalex.org/api/endpoints/) | 4 大域、26 学科、252 子学科、4,516 主题 | 候选。按实体 ID 导入，升级时重新核对规模 |
| M03 | [O*NET 职业目录](https://www.onetonline.org/find/all) · [数据库](https://www.onetcenter.org/database.html) · [版本档案](https://www.onetcenter.org/db_releases.html) | 职业、任务、任务评级、详细工作活动 | 已取 1,016 个目录项。季度更新，完整任务与评级表未收录 |
| M04 | [BLS Skills Data](https://www.bls.gov/emp/data/skills-data.htm) · [职业就业表](https://www.bls.gov/emp/tables/occupational-projections-and-characteristics.htm) | 2025 年 831 个职业就业数与 17 项技能重要度 | 已取并按职业编码交叉校验。职业名称、单项来源及推算标志在 JSON 中 |
| M05 | [O*NET 与 BLS 职业对照表](https://www.bls.gov/emp/classifications-crosswalks/nem-onet-to-soc-crosswalk.xlsx) | 不同职业分类间的官方映射 | 候选。不得简单截断 O*NET 代码后直接合计 |
| M06 | [BLS OEWS](https://www.bls.gov/oes/tables.htm) | 全国及行业中的职业就业、工资 | 候选。适合按行业分配面积。与 M04 的调查范围、统计口径分别记录 |
| M07 | [BEA 行业 GDP](https://www.bea.gov/data/gdp/gdp-industry) · [API](https://apps.bea.gov/api/) | 行业增加值、季度与年度序列 | 候选。面积优先选同期间现价增加值，不能把行业总值直接复制给下属职业 |
| M08 | [NCES CIP 与 SOC](https://nces.ed.gov/Ipeds/cipcode/post3.aspx?y=56) | 2020 教育专业与 2018 职业分类对应 | 候选。反映专业与职业的相关性，不能推算真实就业流向 |
| M09 | [GDPval 职业目录](https://openai.com/index/gdpval/) · [公开样本](https://huggingface.co/datasets/openai/gdpval) | 9 行业、44 职业、220 项公开任务 | 已取行业和职业名，并与 M04 唯一名称匹配。任务文件不随包分发 |

O*NET 31.1 在本次调查中的任务表有 18,838 条任务描述、165,780 条任务评级记录和 24,087 条任务到详细工作活动的映射。三种表的统计单位不同。M03 中的 1,016 个目录项并非都有同样详细的任务资料。

## B　同时具有 AI 结果和人类参照的样本

| 编号 | 一手资料 | 提取与复核方法 |
|---|---|---|
| H01 | [IMO 2025 参赛者成绩](https://www.imo-official.org/results/individual/year/2025/) · [IMO 2026 参赛者成绩](https://www.imo-official.org/results/individual/year/2026/) | 逐行读取六题及总分，检查六题加和，再按得分计数。只保存频数，未保留姓名 |
| H02 | [MathArena 对 IMO 2025 的评测](https://matharena.ai/imo/) · [DeepMind 特别版系统公告](https://deepmind.google/blog/advanced-version-of-gemini-with-deep-think-officially-achieves-gold-medal-standard-at-the-international-mathematical-olympiad/) | 两条不同系统和判分流程的结果。前者为独立评测，后者为厂商披露的 IMO 评分 |
| H03 | [Nemotron 研究论文](https://arxiv.org/abs/2609.10712) · [FM-Pochi-32B 研究论文](https://arxiv.org/abs/2612.17241) | 研究团队报告的 2026 题目成绩，预留预算和评分差异提示。系统成绩不能等同单模型一次作答 |
| H04 | [PHYBench 论文 v2](https://arxiv.org/pdf/2504.16074v2) · [官方仓库](https://github.com/phybench-official/phybench) · [题库](https://huggingface.co/datasets/Eureka-Lab/PHYBench) | 论文第 2 页图 1 与第 4.2 节，取 19 组模型结果、受试者平均正确率及 EED。代码与题库可用于研究复测 |
| H05 | [GDPval 首发说明](https://openai.com/index/gdpval/) · [论文](https://arxiv.org/html/2510.04374v1) · [图 5 总体](https://arxiv.org/html/2510.04374v1/assets/gdpval_winrates.png) | 7 组胜或平比例，保留原始指标。月份采用首发材料日期 |
| H06 | [图 10 行业](https://arxiv.org/html/2510.04374v1/assets/gdpval_pairwise_expert_preferences_by_sector_3x3.png) · [图 11 职业](https://arxiv.org/html/2510.04374v1/assets/gdpval_pairwise_expert_preferences_by_occupation_grid.png) | 保留查阅入口。图中文字过小，未从柱高逆推精确数值 |

## C　持续更新的候选来源

### 优先接入

| 来源 | 作用 | 接入风险与对策 |
|---|---|---|
| [Epoch AI 数据页](https://epoch.ai/benchmarks/use-this-data) · [CSV 压缩包](https://epoch.ai/data/benchmark_data.zip) · [Python 示例](https://github.com/epoch-research/epochai-python) | 通用模型成绩主源。调研快照显示 452 个模型、108 项评测 | 先取 CSV，分开记录自行执行和外部收录。Airtable 客户端需要相应访问条件 |
| [Benchmark Almanac](https://www.benchmarkalmanac.com/sql/) · [SQLite 压缩包](https://www.benchmarkalmanac.com/data/almanac.db.gz) · [采集说明](https://www.benchmarkalmanac.com/about/) | 发现评测、版本和测量来源。调研页面列出 14,033 个目录条目和 362,529 条运行记录 | 部分日期按模型发布日归档。排除隐藏条目，检查来源、运行设置与单条授权，避免重复收录 Epoch 成绩 |
| [MathArena 批次目录](https://matharena.ai/competitions) · [仓库](https://github.com/eth-sri/matharena) · [逐题输出示例](https://huggingface.co/datasets/MathArena/arxivmath-1026_outputs) | 新竞赛、研究计算题、Lean 形式证明、错误命题识别 | 按批次摄取，检查题目 ID、采样次数、公开输出覆盖率。题源月份不等于作答月份 |

调研中核对了这些入口和部分公开样本，未将 Epoch 与 Almanac 的整库下载、解压及逐条授权审计计入本次交付。上表规模仅供估算，不能作为已收录数量。

### 按能力补齐

| 方向 | 来源 | 适用范围 |
|---|---|---|
| 研究数学 | [FrontierMath](https://epoch.ai/frontiermath) · [MathArena](https://matharena.ai/competitions) | 区分研究级计算、形式证明、伪命题识别、开放问题。每个方向单独建系列 |
| 物理竞赛 | [HiPhO](https://phyarena.github.io/) · [代码](https://github.com/SciYu/HiPhO) | 理论部分与奖牌线。排除实验、作图题时，原比赛总分线不能直接当作同卷百分位 |
| 研究物理 | [CritPt](https://github.com/CritPt-Benchmark/CritPt) · [版本说明](https://epoch.ai/benchmarks/critpt-v2) · [FrontierPhysics](https://github.com/wenjun-ke/FrontierPhysics) | 从复杂推理到科研工作流。CritPt v1 与 v2 的工具配置不同，分段展示 |
| 跨学科 | [ScienceArena](https://arxiv.org/abs/2608.30517) · [GPQA Diamond](https://epoch.ai/benchmarks/gpqa-diamond) · [HLE](https://epoch.ai/benchmarks/hle) | 题目按学科标注后可补充科学评测。专家命题或验题不等于独立人类对照 |
| 交互推理 | [ARC-AGI-3 人类实验](https://arcprize.org/blog/arc-agi-3-human-dataset) · [计分方法](https://docs.arcprize.org/theory/scoring) | 458 人实验。区分可解率和相对动作效率 |
| 经验学习 | [EBR-bench](https://epoch.ai/benchmarks/ebr-bench) | 招募 15 人，两人早退并从发表数据排除。首局和练习后分开，记录评分改版 |
| 真实工作 | [GDPval 评分指南](https://evals.openai.com/gdpval/grading) · [Remote Labor Index](https://labs.scale.com/leaderboard/rli) · [Epoch Automation Reports](https://epoch.ai/benchmarks/epoch-automation-reports) | 分开处理专家偏好、客户验收和内部标准。RLI 的公开样例不等于私有评测集 |
| 模拟职业任务 | [O*NET Tasks](https://github.com/emollick/onet-tasks) · [交互地图](https://jagged-frontier-map.netlify.app/) | 10,643 份作业，涉及 806 个职业。模型出题、作答、评分，适合研究任务分布，不提供真人基线 |
| 机器学习工程 | [MLE-Bench](https://github.com/openai/mle-bench) | 历史 Kaggle 成绩可作竞赛参照。记录资源预算、数据版本与提交规则 |
| 质量审查 | [Human Baselines](https://github.com/kevinlwei/human-baselines) | 对照人类样本选择、实验执行、统计报告的检查项 |

### 只作为补充或历史来源

- [METR Time Horizons](https://metr.org/time-horizons/) 已停止主动更新。其时间跨度是特定成功概率对应的人类任务时长。
- [OpenAI 托管的 GDPval 旧榜](https://evals.openai.com/gdpval/leaderboard) 已停止运行。优先保留原始论文与可重复评分的材料。
- [LiveBench](https://github.com/LiveBench/LiveBench) 的 2.0 版改变了任务集与工具环境，[第一版评分](https://huggingface.co/datasets/livebench/model_judgment) 独立归档。
- [Artificial Analysis](https://artificialanalysis.ai/data-api) 的免费 API 授权范围有限。未经相应许可，不作为面向公众的分发源。

## D　署名和分发

保留原始作者、机构、版本、来源链接、获取时间、转换方法、授权链接与适用范围。只记录授权已确认的再分发能力，未明确的内容保留出处供核查。题库、代码、论文图表和成绩数据分别审查。

- [O*NET 31.1 许可说明](https://www.onetcenter.org/license_db.html) 说明了署名要求与例外。随包 JSON 保留英文署名，提取仅保留职业代码与英文名并转为 JSON。
- [Epoch AI](https://epoch.ai/benchmarks/use-this-data) 自有数据遵循其署名许可，第三方来源保留各自条件。Almanac 的软件许可不统一覆盖收录数据。
- 研究快照中未包含第三方原始示意图、论文截图、完整参赛人员清单、试题全文及专家交付文件。外部材料按表中链接查阅。

> Includes information from the [O*NET 31.1 Database](https://www.onetcenter.org/database.html) by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). O*NET® is a trademark of USDOL/ETA. This extract retains occupation codes and titles only and reformats them as JSON. USDOL/ETA has not approved, endorsed, or tested these modifications.
