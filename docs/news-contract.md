# HorizonTomorrow 资讯接入说明（Cloudflare Pages + D1 三分类双语动态架构）

`monicasite` 保持 `output: 'static'` 纯静态主站托管于 Cloudflare Pages（文章、工具页、Pagefind 索引与 `/rss.xml` 100% 静态隔离），通过同仓库只读 Pages Functions（`functions/api/news/*.ts`）查询 Cloudflare D1 边缘 SQLite 数据库，在中英文双语页面动态展示 HorizonTomorrow 同步的三分类极简资讯卡片。**更新资讯不再需要重新构建或部署 `monicasite`**，也不再依赖构建期 `NEWS_SNAPSHOT_PATH` 或静态快照文件。

## 1. D1 公开库 Schema（4 表 + 3 复合索引 + 6 列双语 FTS5 触发器）

HorizonTomorrow 仅将通过原子双语审核且未撤稿、满足启用时间边界的最小公开投影增量同步至 D1，绝不同步本地私有表、原文正文、来源评分明细或审核备注。所有时间列统一存储固定宽度带 `Z` 的 ISO-8601 UTC 字符串（`YYYY-MM-DDTHH:MM:SS.sssZ`）：

1. **`public_news`**（公开资讯主表，17 列）：
   - 字段：`id`（PK）、`profile`（`ai-tech` | `tool-skill` | `finance-economy`）、`title_zh`、`summary_zh`、`title_en`、`summary_en`、`url`（经安全校验的公开 `http/https` 原链）、`publisher`（可空，前端回退原文域名）、`tags_json`（稳定标签对象数组 `[{"id","zh","en"}]`）、`tags_zh_text`、`tags_en_text`、`effective_time`（`COALESCE(published_at, collected_at)`，强制索引列）、`published_at`（可空，绝不伪造）、`collected_at`（必填）、`score`、`revision_no`、`updated_at`。
   - 防全表扫描核心索引：
     - `idx_public_news_time ON public_news (effective_time DESC, id ASC)`
     - `idx_public_news_profile_time ON public_news (profile, effective_time DESC, id ASC)`
2. **`public_news_tags`**（规范化稳定标签关系表，支撑分页前 SQL 精确筛选）：
   - 字段：`tag_id`、`event_id`（`REFERENCES public_news(id) ON DELETE CASCADE`）、`effective_time`；主键 `(tag_id, event_id)`。
   - 复合索引：`idx_public_news_tags_lookup ON public_news_tags (tag_id, effective_time DESC, event_id ASC)`。
   - 中英文主题标签共用同一稳定 `tag_id`（如 `inflation` 对应中文 `通胀` 与英文 `Inflation`），在分页前精确过滤，避免仅正文提及该词的误命中，并确保中英文切换后成员与顺序完全一致。
3. **`public_news_fts`**（6 列双语 FTS5 全文检索虚表）：
   - 索引列：`title_zh, summary_zh, tags_zh_text, title_en, summary_en, tags_en_text`（`content='public_news'`、`content_rowid='rowid'`、`tokenize='unicode61'`）。
   - 通过 `AFTER INSERT` / `AFTER DELETE` / `AFTER UPDATE` 触发器（`public_news_ai` / `public_news_ad` / `public_news_au`）与 `public_news` 自动保持一致；撤稿物理 `DELETE` 会同步清理 FTS5 索引及 `public_news_tags` 关联行。
4. **`sync_meta`**（单行同步元信息表，`key = 'global'`）：
   - 字段：`last_synced_at`、`coverage`（`complete` | `partial` | `unknown`）、`total_count`（每条双语事件只计一次）、`available_months_json`（按降序排列的已覆盖 UTC 月份数组，如 `["2027-01","2026-12"]`）。

## 2. 只读 Pages Functions API（`/api/news/*`）

所有接口均通过 Cloudflare D1 绑定 `env.NEWS_DB` 执行参数化查询（`stmt.bind(...)`），强制校验三分类枚举与双语字段完整性，返回前再次校验公开 `http(s)` URL，禁止任何 `SCAN public_news` 或 `SCAN public_news_tags` 全表扫描：

| 路由 | 查询参数 | 约束与语义 |
| --- | --- | --- |
| `GET /api/news/window` | `start`（UTC ISO `Z`）、`end`（UTC ISO `Z`）、`profile`（可选）、`tag`（可选稳定 `tag_id`）、`cursor`（可选）、`limit`（默认 `30`，范围 `1..100`） | 查询 `effective_time >= start AND effective_time < end`，要求 `end - start <= 168h`；`profile` 与 `tag` 条件在分页前生效，按 `effective_time DESC, id ASC` 游标分页。 |
| `GET /api/news/archive` | `start`（UTC ISO `Z`）、`end`（UTC ISO `Z`）、`profile`（可选）、`tag`（可选稳定 `tag_id`）、`cursor`（可选）、`limit`（默认 `50`，范围 `1..100`） | 供按月归档页使用，要求 `end - start <= 32d`，`profile` 与 `tag` 在分页前生效，按游标分页。 |
| `GET /api/news/search` | `q`（可选关键词）、`start` / `end`（可选 UTC 范围，须成对出现）、`profile`（可选）、`tag`（可选稳定 `tag_id`）、`cursor`（可选）、`limit`（默认 `30`，范围 `1..100`） | 有 `q` 时做安全词元化并走 6 列双语 `public_news_fts MATCH ?`（支持中文页搜英文、英文页搜中文，多字段命中只返回一次）；无 `q` 时走时间/标签索引。 |
| `GET /api/news/meta` | 无 | 读取 `sync_meta` 单行，返回 `{ last_synced_at, coverage, total_count, available_months }`。 |

- **合法分类枚举**：仅接受 `ai-tech`、`tool-skill`、`finance-economy`；旧四分类（`ai-creator`、`tech-news`、`tech-blog`、`finance-news`）一律返回 HTTP `400 INVALID_PROFILE`（`Cache-Control: no-store`）。
- **响应结构**：
  - 列表接口：`{ items: PublicNewsItem[], next_cursor: string | null, has_more: boolean }`，每条包含 `title_zh` / `summary_zh` / `title_en` / `summary_en` 与 `tags: [{ id, zh, en }]`。
  - 错误响应：`{ error: { code, message } }`，HTTP `400`（参数非法/区间超限）、`503`（`DB_UNAVAILABLE`）、`500`（`INTERNAL_ERROR`）。
- **缓存策略**：200 响应附 `Cache-Control: public, max-age=30, s-maxage=60`；错误响应一律 `Cache-Control: no-store`。

## 3. 双语公开路由、语言切换保条件与极简 7 字段卡片

### 双语路由与隔离边界

站点通过 Astro `i18n.fallback` 生成中文（默认根路径）与英文（`/en/` 前缀）对称静态页面，分类路径标识在两种语言下保持一致：

- `/` 与 `/en/`（首页精选）：按访问时刻计算滚动 24 小时 `[now - 24h, now)` 请求 `/api/news/window?...&limit=3`，展示最新 3 条极简卡片（不足 3 条时只展示实际条数）。
- `/news/` 与 `/en/news/`：滚动 24 小时多批次资讯流 + `/api/news/meta` 同步时间与部分缺口提示，支持 3 类 Profile 筛选、点击 `#标签` 按稳定 `tag_id` 服务端分页前筛选与游标「加载更多」。
- `/news/topic/[section]/` 与 `/en/news/topic/[section]/`：固定 3 个新分类静态入口（`ai-tech`、`tool-skill`、`finance-economy`）；已彻底移除旧四类路由与别名重定向。
- `/news/archive/` 与 `/en/news/archive/`：读取 `/api/news/meta` 的可选月份并默认选中访客当地当前月，按浏览器当地自然月 `[YYYY-MM-01 00:00:00, nextMonth-01 00:00:00)`（精确处理夏令时 23/25 小时与跨年边界）换算 UTC 区间查询 `/api/news/archive`。
- `/news/search/` 与 `/en/news/search/`：调用 `/api/news/search` 执行双语 FTS5 检索，支持分类、稳定标签与本地起止日期筛选。
- **语言切换保条件**：顶部 `LocaleToggle` 动态拼接当前 `window.location.search + window.location.hash`，在 `zh <-> en` 间切换时保留 `q`、`profile`、`tag`、`from`、`to`、`month`、`tz`、`now` 等全部查询参数，展示完全一致的事件集合。
- **确定性调试参数**：支持 `?tz=<IANA 时区>&now=<UTC ISO-8601>` 临时覆写浏览器时区与基准时刻。
- **Pagefind 与 RSS 隔离**：所有 `/news/*`、`/en/news/*` 页面与首页精选区均标注 `data-pagefind-ignore`；`/search/` 与 `/en/search/` 仅索引手写文章与工具，`/rss.xml` 保持仅输出手写文章。

### 极简 7 字段双语卡片规范

全站资讯卡片严格仅展示以下 7 项内容，随当前语言（`zh` / `en`）切换文案与内容字段，不展示 `AI 辅助`、修订历史、补充出处或「阅读原文」文案：

1. **分类**：`AI&科技` / `AI & Technology`（`ai-tech`）、`工具&技术` / `Tools & Techniques`（`tool-skill`）、`财经` / `Finance & Economy`（`finance-economy`）。
2. **发布于 / Published**（`published_at` 非空时展示，本地 `YYYY-MM-DD HH:mm`；无发布时间时省略）。
3. **采集于 / Collected**（必填，紧邻发布时间展示；`published_at` 为空时仅展示 `采集于` / `Collected`）。
4. **标题**：主链接载体（`title_zh` / `title_en`），采用无嵌套 `<a>` 的 Stretched Link（`after:absolute after:inset-0`）使整卡可点击直跳经校验的外部原文（`target="_blank" rel="noopener noreferrer"`）。
5. **摘要总结**：对应语言的摘要正文（`summary_zh` / `summary_en`）。
6. **信息出处 / Source**：底部左侧弱化展示 `信息出处：{publisher}` / `Source: {publisher}`（`publisher` 为空时自动回退原文域名）。
7. **主题标签**：底部右侧展示 `#tag.zh` / `#tag.en`，按钮设 `relative z-10` 与 `data-news-tag-id={tag.id}`，点击触发同主题筛选而不与整卡跳原文冲突。

## 4. Wrangler 配置与本地联调

1. **创建本地配置**（勿提交真实 `database_id` 或任何密钥）：
   ```bash
   cp wrangler.toml.example wrangler.toml
   ```
   将 `wrangler.toml` 中的 `database_id = "<YOUR_D1_DATABASE_ID>"` 替换为实际 D1 数据库 ID，保持 `binding = "NEWS_DB"`。
2. **构建静态主站并启动本地 Pages + D1 预览**：
   ```bash
   npm run build
   npx wrangler pages dev dist
   ```
3. **运行单测与代码检查**：
   ```bash
   node --experimental-strip-types --test tests/*.test.ts
   npm run lint
   ```

> **验收边界说明**：本地 SQLite / Wrangler 模拟与无头浏览器验证不替代线上 Cloudflare D1 建库与正式生产环境巡检。
