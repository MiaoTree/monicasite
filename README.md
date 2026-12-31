# monicasite

极简个人资讯与实用工具站，基于 Astro 7、TypeScript、Tailwind CSS v4 与 Pagefind 构建，支持完整的浅色 / 深色 / 跟随系统三态主题切换与静态全文搜索。

## 核心功能

- **三态主题系统**：支持 `light` / `dark` / `system`，通过 `html[data-theme]`、`localStorage` 与 `prefers-color-scheme` 驱动，内联脚本防止首屏与 View Transitions 闪烁。
- **首页模块**：个人简介（来自 Content Collection）、精选工具区、最新资讯列表（含发布日期与中英混排阅读时间）。
- **工具系统**：`/tools` 卡片列表（支持标签筛选）与 `/tools/[slug]` 详情页，预留 Astro Island 扩展交互能力。
- **资讯系统**：支持 Markdown / MDX、Shiki 明暗代码高亮、目录、标签、归档、RSS Feed 与 Sitemap。
- **静态搜索**：构建时自动生成 Pagefind 索引，支持站内文章与工具全文检索。

## 快速开始

运行前提：Node.js `>=22.23.4`（仓库根目录已提供 `.node-version`，使用 `fnm` 可直接执行 `fnm use`）与 npm。详见 [环境与版本注意事项](docs/environment.md)。

```bash
npm install
npm run dev
```

本地开发服务默认运行在 `http://localhost:4321`。

## 内容维护与构建

- 新增资讯文章：在 `src/content/posts/` 下新建 `.md` 或 `.mdx` 文件（必填 `title`、`description`、`pubDatetime`、`tags`）。
- 新增工具条目：在 `src/content/tools/` 下新建 `.md` 文件（必填 `title`、`description`、`tags`，可选 `url`、`icon`、`featured`）。
- 编辑首页与关于页文案：修改 `src/content/pages/home.md` 与 `src/content/pages/about.md`。
- 站点信息配置：修改 `astro-paper.config.ts`。

```bash
# 类型检查、静态构建并生成 Pagefind 索引
npm run build

# 预览生产构建产物
npm run preview
```

## 部署说明

`npm run build` 输出纯静态产物至 `dist/`，可直接部署到 Cloudflare Pages 或 Vercel：

- Build command：`npm run build`
- Output directory：`dist`

## 相关文档

- [HorizonTomorrow 资讯接入说明](docs/news-contract.md)
- [环境与版本注意事项](docs/environment.md)
- [设计系统规范](DESIGN.md)
- [项目进度与验证](ROADMAP.md)
- [文档索引](docs/README.md)
- [工程协作规范](AGENTS.md)
