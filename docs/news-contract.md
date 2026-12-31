# HorizonTomorrow 资讯接入说明（v1 / v2 双版本）

`monicasite` 同时支持读取 HorizonTomorrow 导出的 **契约 v2（推荐，`news.v2.json`）** 与 **历史契约 v1（只读兼容回退，`news.v1.json`）**，在构建期通过 `NEWS_SNAPSHOT_PATH` 严格校验并静态生成资讯栏目与按月检索索引，不连接外部数据库，也不将原始快照放入 `public/`。

## 1. 构建参数与版本切换

| 模式 | 环境变量 | 行为 |
| --- | --- | --- |
| v2 资讯构建模式（默认推荐） | `NEWS_ENABLED=true` 且 `NEWS_SNAPSHOT_PATH=.../news.v2.json` | 识别 `version: 2`，严格按 Zod `strictObject` 校验 4 个 Profile（`ai-creator`、`tech-news`、`tech-blog`、`finance-news`）、全量公开事件（允许空数组与超过 12 条）、UTC `Z` 时间戳、`published_at`（可空）/ `collected_at`（必填）、严格递增修订与公开 HTTP(S) 原链。无固定期号与上海日期分桶。 |
| v1 兼容回退模式 | `NEWS_ENABLED=true` 且 `NEWS_SNAPSHOT_PATH=.../news.v1.json` | 识别 `version: 1`，按原 v1 契约严格校验与展示历史三栏目（`ai`、`tech`、`guide`），不猜测 Profile，不生成私人栏目。 |
| 显式关闭资讯 | `NEWS_ENABLED=false` | 跳过快照读取，站点保留可访问的空态 `/news/` 入口与正常手写文章、工具页面。 |
| 独立本地开发默认 | 未设置上述变量 | 默认不加载离线测试样例，避免误将 `example.org` 样例发布到生产产物。 |

本地固定路径配置（参考 `.env.example`）：可在本地 `.env`（已纳入 `.gitignore`，隔离构建不复制）中设置默认 `NEWS_ENABLED=true` 与 `NEWS_SNAPSHOT_PATH=~/.local/share/horizon-news/export/news.v2.json`。环境变量读取顺序为「命令行 `process.env` 优先，其次 `.env`（`import.meta.env`）」，因此随时可通过命令行切换或回退。

### 版本切换与回退步骤

1. **先升级消费端（`monicasite`）**：确保当前站点同时通过 v1 与 v2 契约校验（`node --experimental-strip-types --test tests/news-contract.test.ts`）。
2. **再切换生产端（`HorizonTomorrow`）**：导出到独立文件 `news.v2.json`（生产端禁止向 `news.v1.json` 或已有 v1 文件写入 v2 内容，保留旧文件供随时回退）：
   ```bash
   python -m src.news export --config /path/to/news.config.json --output ~/.local/share/horizon-news/export/news.v2.json
   ```
3. **验证构建**：
   ```bash
   NEWS_ENABLED=true NEWS_SNAPSHOT_PATH=~/.local/share/horizon-news/export/news.v2.json npm run build
   ```
4. **快速回退到 v1 或关闭资讯**：
   - 回退 v1：将 `NEWS_SNAPSHOT_PATH` 指向保留的 `news.v1.json` 并重新构建（或执行 `python -m src.news export --format v1 --output .../news.v1.json`）。
   - 临时关闭资讯：执行 `NEWS_ENABLED=false npm run build`（或 `npm run dev`），普通文章与工具页面保持完全可用。
   - 若构建期校验失败，构建立即中止，不替换上一次已生成的有效站点产物。

## 2. 公开路由与检索边界

- `/news/`：展示更新时间、最近一次采集覆盖状态提示、今日精选（前 3 条）与其余全部公开条目（支持超过 12 条），支持标签筛选与重要度 / 时间切换；v1 保留期号显示，v2 移除固定期号与上海日期分桶。
- `/news/topic/[section]/`：
  - v2：`ai-creator`（AI 创作者）、`tech-news`（科技新闻）、`tech-blog`（技术博客）、`finance-news`（财经新闻）。
  - v1：`ai`（AI 行业）、`tech`（关注技术）、`guide`（教程与服务）。
- `/news/event/[id]/`：事件稳定详情页，包含一手原链、`published_at`（为空时 v2 显示 `采集于 collected_at`，v1 显示 `发现于 first_seen_at`）、独立最新修订时间、`AI 辅助整理` 标识、原生 `<details>` 修订历史与补充出处。
- `/news/archive/[month]/` 与 `/news/archive/`：按 `YYYY-MM` 月份归档，与手写文章 `/archives/` 互链。
- `/news/search/`：加载 `/news/index/manifest.json` 及带内容哈希的 `/news/index/YYYY-MM.<hash>.json`，默认加载最近一个有数据的月份并支持按需加载更早月份、URL 状态复现、失败重试与清空筛选。
- **Pagefind 隔离**：所有 `/news/*` 页面及首页「今日精选」区均标注 `data-pagefind-ignore`，`/search/` 仅索引手写文章与工具，并提供携带当前关键词切换到 `/news/search/` 的入口；`/rss.xml` 保持仅输出手写文章。

## 3. 读者时区、本地时段与跨月检索（v2）

- **单份快照、多时区读时计算**：`news.v2.json` 仅存带 `Z` 的 UTC 时间戳。浏览器按「用户显式选择的 IANA 时区 > 浏览器默认时区 > UTC 回退（带提示）」在读时计算当期窗口，同一份静态站无需为不同地区重复构建。
- **默认本地时段与滚动 24 小时**：默认提供 `早间 [00:00, 12:00)`、`午间 [12:00, 18:00)`、`晚间 [18:00, 24:00)`（左闭右开，支持夏令时 23/25 小时自然日与自定义跨午夜窗口），另设独立的「最近 24 小时」滚动视图（跨时区成员集合一致，仅本地时间标签不同）。
- **时区对照示例**：
  - 同一快照于 `2026-12-31T02:30:00Z` 打开：上海（`Asia/Shanghai`）为 `12-31 10:30` 早间 `[12-30 16:00Z, 12-31 04:00Z)`，纽约（`America/New_York`）为 `12-30 21:30` 晚间 `[12-30 23:00Z, 12-31 05:00Z)`；发布于 `2026-12-30T20:00:00Z` 的事件仅在上海当期可见。
  - 跨年事件 `2026-12-31T16:05:00Z`：上海归属 `2027-01`（`2027-01-01 00:05`），纽约归属 `2026-12`（`2026-12-31 11:05`）。归档与 `/news/search/` 自动加载覆盖本地范围的相邻 UTC 月分片并按事件 ID 去重，跨年不漏项。
- **空窗与覆盖状态**：无发布时间但已放行的条目回退首次 `collected_at` 并显式标注 `采集于`；空窗明确展示当前时段无资讯与最后更新时间，不借用上一期内容。
- **URL 读时参数（读者偏好与可复现验证）**：支持通过查询参数临时覆写阅读视图而不改动快照文件：`?tz=<IANA 时区>`（显式阅读时区）、`?now=<UTC ISO-8601>`（固定访问基准时刻，便于确定性复现）、`?view=window|rolling`（本地时段 / 最近 N 小时滚动视图，可配合 `&hours=24`）、`?windows=default|night_shift|<JSON 或 名称=HH:MM-HH:MM 列表>`（自定义本地时段方案，含跨午夜窗口，校验失败自动回退默认时段）。

## 4. 契约与时区单测

```bash
node --experimental-strip-types --test tests/*.test.ts
```

> **验收边界说明**：离线快照构建与无头浏览器验证不替代线上正式发布与真实生产环境巡检。
