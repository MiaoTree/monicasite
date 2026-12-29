# monicasite ROADMAP

> 本项目进度快照源；同一事项只留一个当前状态，历史「下一步」不构成授权。

## 当前阶段

MVP 初始化与全链路基线验证完成，可进入内容沉淀与部署配置阶段。

## 进行中

- 无

## 待办

- 接入真实个人域名与 Cloudflare Pages / Vercel 自动部署配置。
- 替换 `astro-paper.config.ts` 中的社交链接与真实站点 URL，并按需自定义 `public/default-og.jpg` 与 `public/favicon.svg`。
- 为高频工具条目按需补充本地交互式 Astro Island。

## 阻塞与待确认

- 无

## 最近完成

- 2026-12-29 19:28：通过 `fnm` 安装 `Node.js v22.24.0`，新增 `.node-version` 与 `docs/environment.md`，并完成 `npm run build`、Pagefind 索引及开发服全路由验证。
- 2026-12-29 18:46：完成 `light / dark / system` 三态主题系统、CSS 变量色板、`posts` + `tools` + `pages` Content Collections、首页、工具列表/详情页与 3 篇示例文章 + 4 个示例工具。
- 2026-12-29 18:45：初始化 `monicasite` 工程（基于 AstroPaper v7 + Astro 7 + Tailwind CSS v4），落盘 `DESIGN.md`、`AGENTS.md`、`README.md`、`ROADMAP.md` 与 `docs/README.md`。

## 最近验证

- 2026-12-29 19:28：在 `Node.js v22.24.0` 下执行 `npm run format:check`、`npm run lint`、`npm run build`（`astro check` 74 文件 0 error / 0 warning / 0 hint；`astro build` 生成 24 页 + Sitemap + RSS；Pagefind 索引 7 篇内容 / 1326 词）、构建 CSS 色板变量检查、`astro dev` 10 条核心路由 HTTP 200 与 DOM 内容核验，以及 `git diff --check` 与根文档占位符检索，全部通过。
