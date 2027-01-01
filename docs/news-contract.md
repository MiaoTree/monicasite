# HorizonTomorrow 资讯接入说明（Cloudflare Pages + D1 动态架构）

`monicasite` 保持 `output: 'static'` 纯静态主站托管于 Cloudflare Pages（文章、工具页、Pagefind 索引与 `/rss.xml` 100% 静态隔离），通过同仓库只读 Pages Functions（`functions/api/news/*.ts`）查询 Cloudflare D1 边缘 SQLite 数据库，动态展示 HorizonTomorrow 同步的极简资讯卡片。**更新资讯不再需要重新构建或部署 `monicasite`**，也不再依赖构建期 `NEWS_SNAPSHOT_PATH` 或静态快照文件。

## 1. D1 公开库 Schema（3 表 + 2 复合索引 + FTS5 触发器）

HorizonTomorrow 仅将通过审核且未撤稿的最小公开投影增量同步至 D1，绝不同步本地私有表、原文正文或审核备注。所有时间列统一存储带 `Z` 的 ISO-8601 UTC 字符串：

1. **`public_news`**（公开资讯主表）：
   - 字段：`id`（PK）、`profile`（`ai-creator` | `tech-news` | `tech-blog` | `finance-news`）、`title`、`summary`、`url`（经安全校验的公开 `http/https` 原链）、`publisher`（可空，前端回退原文域名）、`tags_json`、`tags_text`、`effective_time`（`COALESCE(published_at, collected_at)`，强制索引列）、`published_at`（可空，绝不伪造）、`collected_at`（必填）、`score`、`revision_no`、`updated_at`。
   - 防全表扫描核心索引：
     - `idx_public_news_time ON public_news (effective_time DESC, id ASC)`
     - `idx_public_news_profile_time ON public_news (profile, effective_time DESC, id ASC)`
2. **`public_news_fts`**（FTS5 全文检索虚表）：
   - 索引列：`title, summary, tags_text`（`content='public_news'`、`content_rowid='rowid'`、`tokenize='unicode61'`）。
   - 通过 `AFTER INSERT` / `AFTER DELETE` / `AFTER UPDATE` 触发器与 `public_news` 自动保持一致；撤稿物理 `DELETE` 会同步清理 FTS5 索引。
3. **`sync_meta`**（单行同步元信息表，`key = 'global'`）：
   - 字段：`last_synced_at`、`coverage`（`complete` | `partial` | `unknown`）、`total_count`、`available_months_json`（按降序排列的已覆盖 UTC 月份数组，如 `["2027-01","2026-12"]`）。

## 2. 只读 Pages Functions API（`/api/news/*`）

所有接口均通过 Cloudflare D1 绑定 `env.NEWS_DB` 执行参数化查询（`stmt.bind(...)`），返回前再次校验公开 `http(s)` URL，禁止任何 `SCAN public_news` 全表扫描：

| 路由 | 查询参数 | 约束与语义 |
| --- | --- | --- |
| `GET /api/news/window` | `start`（UTC ISO `Z`）、`end`（UTC ISO `Z`）、`profile`（可选）、`tag`（可选）、`cursor`（可选）、`limit`（默认 `30`，范围 `1..100`） | 查询 `effective_time >= start AND effective_time < end`，要求 `end - start <= 168h`；按 `effective_time DESC, id ASC` 游标分页。 |
| `GET /api/news/archive` | `start`（UTC ISO `Z`）、`end`（UTC ISO `Z`）、`profile`（可选）、`cursor`（可选）、`limit`（默认 `50`，范围 `1..100`） | 供按月归档页使用，要求 `end - start <= 32d`，按游标分页。 |
| `GET /api/news/search` | `q`（可选关键词）、`start` / `end`（可选 UTC 范围，须成对出现）、`profile`（可选）、`cursor`（可选）、`limit`（默认 `30`，范围 `1..100`） | 有 `q` 时对输入做安全词元化并走 `public_news_fts MATCH ?`；无 `q` 时走时间索引。 |
| `GET /api/news/meta` | 无 | 读取 `sync_meta` 单行，返回 `{ last_synced_at, coverage, total_count, available_months }`。 |

- **响应结构**：
  - 列表接口：`{ items: PublicNewsItem[], next_cursor: string | null, has_more: boolean }`。
  - 错误响应：`{ error: { code, message } }`，HTTP `400`（参数非法/区间超限）、`503`（`DB_UNAVAILABLE`）、`500`（`INTERNAL_ERROR`）。
- **缓存策略**：200 响应附 `Cache-Control: public, max-age=30, s-maxage=60`；错误响应一律 `Cache-Control: no-store`。

## 3. 公开路由、时间窗口与极简 7 字段卡片

### 公开路由与隔离边界

- `/`（首页「今日精选」）：按浏览器当前时刻计算滚动 24 小时 `[now - 24h, now)` 请求 `/api/news/window?...&limit=3`，展示最新 3 条极简卡片。
- `/news/`：滚动 24 小时资讯流 + `/api/news/meta` 同步时间与部分缺口提示，支持 4 类 Profile 筛选、点击 `#标签` 筛选与游标「加载更多」。
- `/news/topic/[section]/`：固定 4 个 Profile 静态入口（`ai-creator`、`tech-news`、`tech-blog`、`finance-news`），客户端按对应 `profile` 查询滚动 24 小时接口。
- `/news/archive/`：读取 `/api/news/meta` 的可选月份并默认选中访客当地当前月，按浏览器当地自然月 `[YYYY-MM-01 00:00:00, nextMonth-01 00:00:00)`（精确处理夏令时 23/25 小时与跨年边界）换算 UTC 区间查询 `/api/news/archive`。
- `/news/search/`：调用 `/api/news/search` 执行 D1 FTS5 全文检索，支持分类、本地起止日期与 URL 查询参数复现。
- **确定性调试参数**：支持通过 `?tz=<IANA 时区>&now=<UTC ISO-8601>` 在浏览器临时覆写时区与基准时刻，便于复现跨年、跨时区与夏令时场景。
- **Pagefind 与 RSS 隔离**：所有 `/news/*` 页面与首页精选区均标注 `data-pagefind-ignore`；`/search/` 仅索引手写文章与工具，`/rss.xml` 保持仅输出手写文章。已彻底移除 `/news/event/[id]` 站内详情页与 `/news/index/*.json` 静态分片。

### 极简 7 字段卡片规范

全站资讯卡片严格仅展示以下 7 项内容，不展示 `AI 辅助`、修订历史、补充出处或「阅读原文」文案：

1. **分类**：`AI 创作者` / `科技新闻` / `技术博客` / `财经新闻`。
2. **发布于**（`published_at` 非空时展示，本地 `YYYY-MM-DD HH:mm`）。
3. **采集于**（必填，紧邻「发布于」展示；`published_at` 为空时仅展示 `采集于 YYYY-MM-DD HH:mm`）。
4. **标题**：主链接载体，采用无嵌套 `<a>` 的 Stretched Link（`after:absolute after:inset-0`）使整卡可点击直跳原文（`target="_blank" rel="noopener noreferrer"`）。
5. **摘要总结**：中文摘要正文。
6. **信息出处**：底部左侧弱化展示 `信息出处：{publisher}`（`publisher` 为空时自动回退原文域名）。
7. **标签区**：底部右侧展示 `#标签`，按钮设 `relative z-10`，点击触发筛选而不与整卡跳原文冲突。

## 4. Wrangler 配置与本地联调

1. **创建本地配置**（勿提交真实 `database_id` 或任何密钥）：
   ```bash
   cp wrangler.toml.example wrangler.toml
   ```
   将 `wrangler.toml` 中的 `database_id = "<YOUR_D1_DATABASE_ID>"` 替换为实际 D1 数据库 ID，保持 `binding = "NEWS_DB"`。
2. **构建静态主站并启动本地 Pages + D1 预览**：
   ```bash
   npx astro build && npx pagefind --site dist && node copy-pagefind.mjs
   npx wrangler pages dev dist
   ```
3. **运行单测与代码检查**：
   ```bash
   node --experimental-strip-types --test tests/*.test.ts
   npm run lint
   ```

> **验收边界说明**：本地 SQLite / Wrangler 模拟与无头浏览器验证不替代线上 Cloudflare D1 建库与正式生产环境巡检。
