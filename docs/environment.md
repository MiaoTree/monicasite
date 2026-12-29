# 环境与版本注意事项

## 1. Node.js 版本要求

- 本项目基于 Astro `7.4.12`（`package.json` 已声明 `engines.node: ">=22.23.4"`）。
- Astro 7 会在启动 `astro dev`、`astro check`、`astro build` 时强制校验 Node.js 版本；若低于 `22.23.4`（例如本机曾默认使用的 `v22.20.0`），命令会直接退出并报错：
  `Node.js v22.20.0 is not supported by Astro! Please upgrade Node.js to a supported version: ">=22.23.4"`。
- 仓库根目录已放置 `.node-version`（固定为 `22.24.0`），便于本地版本管理器与 CI / 托管平台自动识别。

## 2. 本机 `fnm` 使用方式

若本机希望保留其他项目的默认 Node 版本，无需改动全局默认版本，可按以下两种方式运行本项目：

```bash
# 方式一：进入目录后按 .node-version 临时切换当前 shell
cd monicasite
fnm use
npm run dev

# 方式二：单次命令显式指定 Node 22 执行
fnm exec --using=22 npm run build
```

如需后续移除额外安装的版本，执行 `fnm uninstall 22.24.0` 即可还原。

## 3. 部署平台（Cloudflare Pages / Vercel）注意事项

- **Cloudflare Pages**：在项目环境变量中设置 `NODE_VERSION=22.24.0`（或确保构建镜像自动读取 `.node-version`），Build command 为 `npm run build`，Output directory 为 `dist`。
- **Vercel**：会自动读取 `package.json` 的 `engines.node` 与 `.node-version`，保持 Node 22.x 即可。

## 4. 开发与构建常见注意事项

- **Pagefind 静态搜索**：`npm run dev` 模式下搜索依赖 `public/pagefind/` 索引文件；首次拉取仓库或新增文章/工具后，需先执行一次 `npm run build`，开发态 `/search` 才能检索到最新索引。
- **动态 OG 图与中文字符**：`astro-paper.config.ts` 中默认将 `features.dynamicOgImage` 设为 `false`，站点默认使用 `public/default-og.jpg`；这是因为内置 Satori 动态出图字体（Google Sans Code）仅覆盖拉丁字符，直接渲染中文标题会出现缺字。后续若启用中文动态 OG 图，需先接入中文字体文件。
- **Zod v4 写法（Astro 7）**：`src/content.config.ts` 从 `astro/zod` 导入的 Zod 已升级至 v4，URL 校验请使用 `z.url()` 而非已弃用的 `z.string().url()`。
- **生成产物目录**：`dist/`、`.astro/` 与 `public/pagefind/` 均为构建产物且已纳入 `.gitignore`，不要手工修改。
