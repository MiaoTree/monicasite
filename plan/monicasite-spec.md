# monicasite Spec — 极简个人资讯 + 工具站（Astro）

## 项目目标

在**当前目录**创建工程，目录名称为 **`monicasite`**。

构建一个个人维护的资讯（博客/笔记）+ 工具站点，风格极简，支持完整暗色模式交互（浅色 / 深色 / 跟随系统）。

## 技术栈

- **框架**: Astro 7.x + TypeScript（严格模式）
- **样式**: Tailwind CSS v4 + CSS 变量（明暗主题）
- **内容**: Astro Content Collections（posts + tools），Zod schema 校验
- **搜索**: Pagefind（静态全文搜索）
- **主题**: `data-theme` 属性 + localStorage + `prefers-color-scheme`
- **其他**: RSS、Sitemap、动态 Open Graph 图（可选）、View Transitions
- **部署目标**: Cloudflare Pages 或 Vercel（静态输出）

## 起步方式

```bash
# 在当前目录执行
npm create astro@latest monicasite -- --template satnaing/astro-paper --typescript strict --install --git
cd monicasite
npx astro add tailwind
```

完成后基于 AstroPaper 进行极简化定制。

## 设计系统（DESIGN.md 内容）

在项目根目录创建 `DESIGN.md`，内容如下：

```markdown
# DESIGN.md — monicasite

## 风格原则
- 极简内容优先
- 无多余装饰、无大面积渐变、无复杂动画
- 参考：清晰模块化布局 + 克制排版
- 优先可读性与信息密度

## 颜色系统（CSS 变量）

### Light
--bg: #fafafa;
--fg: #1a1a1a;
--muted: #6b7280;
--accent: #006cac;
--border: #e5e7eb;
--card: #ffffff;

### Dark
--bg: #0f0f0f;
--fg: #f5f5f5;
--muted: #a1a1aa;
--accent: #3b82f6;
--border: #27272a;
--card: #171717;

## 排版
- 正文字体：system-ui, Inter, Geist
- 代码字体：JetBrains Mono, Cascadia Code
- 正文行高：1.7
- 内容最大宽度：65ch
- 标题层级清晰，避免过大字号

## 交互规则
- 主题切换支持 light / dark / system
- 切换按钮放在 Header 右侧
- 颜色过渡 0.2s
- 卡片 hover 仅轻微边框或背景变化
- 禁止：大幅阴影、粒子效果、跟随鼠标光效

## 禁止项
- 不要使用默认紫色主题
- 不要大面积纯黑或纯白背景
- 不要无意义的动画或装饰性元素
- 工具卡片与文章卡片视觉统一
```

## 项目结构

```
monicasite/
├── DESIGN.md
├── src/
│   ├── content/
│   │   ├── posts/          # 资讯文章 (.md / .mdx)
│   │   └── tools/          # 工具条目 (.md)
│   ├── content.config.ts
│   ├── pages/
│   │   ├── index.astro     # 首页：简介 + 精选工具 + 最新资讯
│   │   ├── tools/
│   │   │   ├── index.astro # 工具列表
│   │   │   └── [slug].astro
│   │   ├── posts/
│   │   │   └── [slug].astro
│   │   └── about.astro
│   ├── components/
│   │   ├── Header.astro
│   │   ├── ThemeToggle.astro
│   │   ├── ToolCard.astro
│   │   └── PostCard.astro
│   └── styles/
│       └── global.css      # CSS 变量 + Tailwind
├── public/
└── astro.config.mjs
```

## Content Collections Schema

在 `src/content.config.ts` 中定义：

- **posts**: title, description, pubDatetime, modDatetime?, tags, featured?, draft?
- **tools**: title, description, tags, url?, icon?, featured?, draft?

## 功能要求

### 1. 主题系统（必须）
- 支持 light / dark / system 三种模式
- 使用 `data-theme` 属性控制
- 持久化到 localStorage
- 首次访问跟随系统偏好（`prefers-color-scheme`）
- 所有颜色通过 CSS 变量实现，文章、卡片、代码块、导航全部适配
- 切换时有平滑过渡

### 2. 首页
- 简短个人介绍（1-2 句话）
- 精选工具区（从 tools collection 读取 featured）
- 最新资讯列表（带日期、阅读时间）
- 极简布局，移动端单列

### 3. 工具页
- `/tools` 列表页，卡片展示
- 每个工具可点击进入详情页
- 支持标签展示
- 可扩展为交互式工具（后续用 Island）

### 4. 资讯页
- 标准文章列表与详情
- 支持标签、归档
- Markdown / MDX 渲染
- 代码高亮（Shiki）

### 5. 其他
- Pagefind 搜索
- RSS feed
- Sitemap
- 响应式导航（含主题切换按钮）
- 可访问性基础（skip link、语义化标签）

## 执行步骤（AI CLI 按顺序执行）

1. **创建项目**
   ```bash
   npm create astro@latest monicasite -- --template satnaing/astro-paper --typescript strict --install --git
   cd monicasite
   ```

2. **添加 Tailwind**
   ```bash
   npx astro add tailwind
   ```

3. **创建 DESIGN.md**
   将上面的 DESIGN.md 内容写入项目根目录。

4. **配置主题系统**
   - 修改全局 CSS，引入 CSS 变量（light/dark）
   - 实现 ThemeToggle 组件（支持 light/dark/system）
   - 在 Layout / Header 中集成
   - 确保 `data-theme` 正确应用到 `<html>`

5. **重构内容结构**
   - 创建 `src/content/tools/` 集合
   - 更新 `content.config.ts` 添加 tools schema
   - 保留并调整 posts 集合

6. **重写首页**
   - 按上述结构重写 `src/pages/index.astro`
   - 使用极简卡片组件

7. **创建工具相关页面**
   - `src/pages/tools/index.astro`
   - `src/pages/tools/[slug].astro`
   - ToolCard 组件

8. **统一样式**
   - 所有页面使用 CSS 变量
   - 移除 AstroPaper 中过于装饰性的元素（如有）
   - 确保暗色模式完整覆盖

9. **添加基础内容示例**
   - 在 `src/content/posts/` 放 2-3 篇示例文章
   - 在 `src/content/tools/` 放 3-4 个示例工具

10. **验证**
    - 运行 `npm run dev` 确认无报错
    - 检查明暗主题切换
    - 确认首页、工具列表、文章详情正常

## 约束与注意事项

- 保持极简，不要添加不必要的动画或视觉效果
- 优先使用 Astro 原生能力，避免引入重型框架
- 所有文本内容放在 Content Collections 中，不要硬编码在组件里
- 主题切换逻辑尽量轻量（可使用少量客户端脚本）
- 完成后确保 `npm run build` 成功

## 完成标准

- [ ] 项目在 `./monicasite` 目录创建成功
- [ ] 支持 light / dark / system 主题切换
- [ ] 首页包含介绍、精选工具、最新资讯
- [ ] 工具列表与详情页可用
- [ ] 文章系统正常
- [ ] 暗色模式覆盖所有主要页面
- [ ] 构建无错误

---

**执行指令**：请严格按照以上步骤在当前目录创建 `monicasite` 工程，并完成极简个人资讯 + 工具站的搭建。优先保证主题系统和内容结构正确。
