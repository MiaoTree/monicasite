# monicasite 项目规范

## 项目定位与核心功能

基于 Astro 7、TypeScript（严格模式）、Tailwind CSS v4 与 Pagefind 构建的极简个人资讯 + 工具站，面向 Cloudflare Pages / Vercel 静态部署。

- 资讯系统：支持 Markdown / MDX、Shiki 代码高亮、阅读时间估算、标签、归档与 RSS / Sitemap。
- 工具系统：基于 Content Collections 管理工具列表与详情页，支持标签筛选与按需挂载 Astro Island。
- 主题系统：支持 `light` / `dark` / `system` 三态切换，`data-theme` + `localStorage` + `prefers-color-scheme` 无闪烁生效。

## 核心目录结构

```text
monicasite/
├── DESIGN.md              # 站点视觉与交互设计系统契约
├── astro-paper.config.ts  # 站点元信息、分页、特性开关与社交链接配置
├── astro.config.ts        # Astro、Tailwind v4、Shiki、MDX 与 Sitemap 配置
├── src/
│   ├── content/           # 内容真源（posts / tools / pages）
│   ├── content.config.ts  # Content Collections Zod Schema 定义
│   ├── components/        # Header / ThemeToggle / PostCard / ToolCard 等复用组件
│   ├── layouts/           # Layout 与 PostLayout（含首屏防闪烁脚本）
│   ├── pages/             # 首页、tools、posts、tags、archives、search、about、rss
│   ├── scripts/           # 轻量客户端脚本（三态主题控制）
│   └── styles/            # theme.css（CSS 变量）、global.css、typography.css
├── public/                # 静态资源（favicon、默认 OG 图、构建后 pagefind 索引）
└── docs/                  # 现行文档索引与扩展文档
```

## 文档入口

- 设计系统规范：`DESIGN.md`
- HorizonTomorrow 资讯接入说明：`docs/news-contract.md`
- 环境与版本注意事项：`docs/environment.md`
- 项目说明与使用手册：`README.md`
- 当前进度与验证快照：`ROADMAP.md`
- 文档总索引：`docs/README.md`

## 约定与注意事项

- 内容真源：文章、工具条目及首页 / 关于页正文统一放 `src/content/`，不要在组件内硬编码长段业务文案。
- 样式与色板：所有颜色必须走 `src/styles/theme.css` 的 CSS 变量（`--bg`、`--fg`、`--muted`、`--accent`、`--border`、`--card`），工具卡片与文章卡片复用 `.surface-card` 保持视觉一致。
- 工具链：包管理默认使用 `npm`；运行要求 `Node.js >= 22.23.4`（已通过 `.node-version` 固定 `22.24.0`，`fnm` 环境先执行 `fnm use` 或 `fnm exec --using=22`）；`public/pagefind`、`dist/`、`.astro/` 为生成产物，禁止手改。

## 项目红线

- 禁止引入紫色主题、大面积纯黑/纯白背景、大幅阴影、粒子效果或无意义装饰动画（以 `DESIGN.md` 为准）。
- 禁止破坏 `light / dark / system` 三态切换与首屏 `data-theme` 防闪烁逻辑。
- 禁止引入重型前端框架替代 Astro 原生静态页面能力；交互工具仅按需使用 Astro Island。

## 常用命令与验证

安装与开发启动：

```bash
npm install && npm run dev
```

日常局部改动（类型与模板校验）：

```bash
npx astro check && npm run lint
```

主链路确定性校验（构建 + Pagefind 索引）：

```bash
npm run build
```

发布前全量校验：

```bash
npm run lint && npm run build
```
