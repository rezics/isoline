# AI 能力地图 · 项目资料包

**从 [企划书.md](企划书.md) 开始。** 本包整理了截至 2026-12-29 的调研、两份原始快照、可直接读取的布局与评测样本，以及离线校验工具。项目名为暂定名。

| 用途 | 文件 |
|---|---|
| 产品范围、用户路径、首发方案 | [企划书](企划书.md) |
| 数据入口、使用边界、署名要求 | [来源索引](docs/01-Sources.md) |
| 字段、参照组、计算示例 | [评分与数据字典](docs/02-Measurement.md) |
| 定期更新、版本和验收方案 | [工程说明](docs/03-Operations.md) |
| 两份未经改写的调研数据 | [地图资料](data/Capability-Maps.json) · [人机对照](data/Human-AI-Baselines.json) |
| 前端可读文件 | [矩形坐标](derived/layouts.json) · [30 条观测](derived/observations.csv) · [月份索引](derived/document-months.json) |
| 复核 | [离线脚本](tools/build.py) · [文件指纹](SHA256SUMS.txt) |

## 本地验证

在解压后的 Atlas 目录运行。只需要 Python 3.9 或更新版本，无需联网或安装第三方包。

```bash
python3 tools/build.py
```

Windows 可使用 `py -3 tools/build.py`。默认只读，检查两份原始 JSON、三套底图、17 项技能、职业映射、IMO 分布与模型排名、PHYBench 差值及月份索引。要重新生成 derived 目录内三个文件，执行 `python3 tools/build.py --write`。脚本中的条数约束针对本次快照，换批次时按新来源更新并保留旧版本。

## 阅读时注意

- 1,024 个地图单元是三套布局的合计。30 条历史结果只给出对应评测范围的对照，不能直接映射到所有单元。
- 月份索引展示文献收录时间，未部署采集系统。资料包不包含网站代码、完整第三方数据库或原始试题。
- SHA256SUMS.txt 记录除清单自身外所有文件的 SHA-256。原始署名与再分发边界见来源索引。
