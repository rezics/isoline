# 月度更新与工程方案

[企划书](../企划书.md) · [来源与授权](01-Sources.md) · [数据口径](02-Measurement.md)

以下是拟议实现。随包脚本只处理离线数据，不发起网络请求，也未创建后台定时任务。

## 1　从静态原型开始

前端可以使用 TypeScript、React 和 Vite。二维画布读取布局，专题页读取 CSV 和 JSON，筛选状态写入分享链接。第一版只需静态托管。三维视图与二维视图共用单元 ID、单位和颜色图例。

原型可以用三条路径测试交互。

- 切到科研图，点击 Mathematics 组，在专题面板展示两届 IMO 的分布。不要把总分显示为 math.NT 的高度。
- 切到就业图，搜索 19-2012，定位 Physicists 并按 17 项技能展开。切换固定月份时，面积保持不变。
- 切到 GDPval 图，点击 Mechanical engineers 查看所属行业和职业编码。总成绩标题始终显示 220 项任务，避免让人误以为这是机械工程师分项成绩。

若后续开始定期采集，建议用 Bun 或 Python 作为采集器、PostgreSQL 存规范记录、R2 存获准留存的原始快照和静态发布物。将采集和前端构建分离，避免上游故障拖垮在线网站。

## 2　采集与发布顺序

| 环节 | 动作 | 失败时 |
|---|---|---|
| 发现 | 每日检查 Epoch、MathArena、专项仓库。按官方发布节奏检查底图 | 记录最后成功时间，重试单个失败源 |
| 留档 | 保存来源 URL、文件散列、版本、采集时间、响应状态与许可 | 无法确认再分发权限时仅留必要元数据 |
| 解析 | 校验列名、单位、主键、分母、模型快照、工具和采样次数 | 结构变化时隔离该批次，保留历史快照 |
| 去重 | 优先定位原始运行，区分独立评测、厂商报告和汇总网站转录 | 出现冲突时并列保存来源，等待核实 |
| 配对 | 匹配相同题集、题目子集、评分规则、人类群体与实验条件 | 不可比记录降为单独成绩或关联卡 |
| 审核 | 对比上批数据的新增、删除、修订、缺失率、重大跳变 | 单独复核异常项，不能让空表覆盖上批 |
| 发布 | 生成月表、引用页、覆盖率与摘要，完成校验后更新 latest 指针 | 指针回到最近通过校验的版本，记录原因 |

每月结束后冻结已知信息，建议采用 UTC 统一存储和月界，前端标出时区。当天、当月尚未结束时标记为暂定。

## 3　时间字段和回放

| 字段 | 含义 |
|---|---|
| model_released_at | 模型快照或代理系统对外发布的时间 |
| evaluated_at | 实际执行评测的时间，未知时为空 |
| result_published_at | 成绩可证实公开的时间 |
| first_seen_at | 项目首次成功采集的时间 |
| document_month | 文献或公告月份。现有离线样例使用此字段 |
| snapshot_month、revision | 项目月度快照及其修订编号 |

**补测情景**　某模型于 3 月发布，8 月完成测试，9 月公布，10 月采集。若可验证 9 月公告，按公开日期重建的历史图最早在 9 月显示。按本站当时记录查看，10 月才出现。按发布代际查看，允许放回 3 月并标注 9 月补录来源。没有可靠公开日期时，使用首次采集日期并说明依据。

文献月演示覆盖 2025-05 至 2026-12。5 个文献月份有新增，分别为 2025-05 的 19 条、2025-07 的 2 条、2025-09 的 7 条、2026-09 和 2026-12 各 1 条。空月表示本包没有新增资料。此索引没有追溯每条结果首次公开的日期。

## 4　建议的数据实体

| 实体 | 核心字段 |
|---|---|
| source_snapshot | source_id、URL、content_hash、retrieved_at、license、redistribution_status |
| map_version / map_cell | map_id、version、cell_id、parent、alias_of、weight、layout、unit |
| capability | capability_id、label、task_definition、boundary |
| benchmark_series | benchmark_id、version、subset、metric、unit、direction、protocol_hash |
| human_reference | reference_id、series_id、population、n_people、n_responses、distribution、sampling |
| system_run | system_id、model_snapshot、harness、tools、budget、attempts、grader、时间字段 |
| observation | run_id、series_id、value、uncertainty、source_snapshot_id、source_location |
| mapping | map_version、cell_id、capability_id、series_id、scope、evidence、review_status |
| monthly_snapshot | month、revision、map_version、result_set_hash、coverage、published_at |

设计时将 series_id 与完整运行配置联合用于比较。一个系统更换工具、推理预算或外部代理框架后保留独立记录。人类实验更换人群或题集时发布新参照版本，保留旧版本。

## 5　验收清单

- [ ] 切换月份，锁定同一底图的坐标和面积。
- [ ] 对照人群可见，缺少分布时禁止选择人类分位数。
- [ ] 同一个评测被多个站点转录时，结果只计一次。
- [ ] 就业人数、岗位技能需求和评测得分分别显示。
- [ ] 补测和勘误均保留原版本与来源，不替换已冻结的月表。
- [ ] 新成绩可追踪到题集、模型、工具、人群、时间和计分方式。
- [ ] 上游超时、空表、无权分发时，网站仍可读取上一版。
- [ ] 导出图表带有日期口径、样本范围、数据版本和来源。
