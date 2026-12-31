# monicasite ROADMAP

> 本项目进度快照源；同一事项只留一个当前状态，历史「下一步」不构成授权。

## 当前阶段

已完成 HorizonTomorrow `news.v1.json` 公开资讯契约 v1 消费端对接与全链路验证，待按需提交并进入实机联调 / 部署阶段。

## 进行中

- 无

## 待办

- 与 HorizonTomorrow 产出真实 `news.v1.json` 联调并完成离线/实机预览验收。
- 接入真实个人域名与 Cloudflare Pages / Vercel 自动部署配置。
- 替换 `astro-paper.config.ts` 中的社交链接与真实站点 URL，并按需自定义 `public/default-og.jpg` 与 `public/favicon.svg`。
- 为高频工具条目按需补充本地交互式 Astro Island。

## 阻塞与待确认

- 无

## 最近完成

- 2026-12-29 20:51：完成 HorizonTomorrow `news.v1.json` 契约 v1 消费端对接 -- 严格 Zod 校验与快照加载（`src/utils/newsSchema.ts`、`src/utils/news.ts`）、`/news/` 资讯首页、`/news/topic/[section]/` 三栏目、`/news/event/[id]/` 详情与折叠修订历史、`/news/archive/[month]/` 按月归档、带内容哈希的月搜索索引与 `/news/search/` 客户端检索、首页「今日精选」与 `/search/` 双向入口、Pagefind 隔离，以及离线样例、单测与 `docs/news-contract.md`。
- 2026-12-29 19:28：通过 `fnm` 安装 `Node.js v22.24.0`，新增 `.node-version` 与 `docs/environment.md`，并完成 `npm run build`、Pagefind 索引及开发服全路由验证。
- 2026-12-29 18:46：完成 `light / dark / system` 三态主题系统、CSS 变量色板、`posts` + `tools` + `pages` Content Collections、首页、工具列表/详情页与 3 篇示例文章 + 4 个示例工具。

## 最近验证

- 2026-12-29 20:51：在 `Node.js v22.24.0` 下通过 `tests/news-contract.test.ts`（4/4）、`npm run format:check`、`npm run lint`、`astro check`（87 文件 0 error / 0 warning / 0 hint）及三模式构建验收（样例快照 32 页 + `2026-12.a401aebb.json`、合法空快照 30 页、独立默认模式 30 页），确认 Pagefind 仅收录 7 篇手写文章与工具、未二次收录资讯页。
- 2026-12-29 19:28：在 `Node.js v22.24.0` 下执行全量构建、CSS 变量检查与 `astro dev` 10 条核心路由 HTTP 200 核验，全部通过。
