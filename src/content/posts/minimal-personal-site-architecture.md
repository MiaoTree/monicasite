---
title: "为什么我选择 Astro + Content Collections 搭建个人资讯与工具站"
description: "从长期维护视角出发，拆解极简个人站的技术选型、内容建模与零运行时负担的设计取舍。"
pubDatetime: 2026-12-28T10:00:00+08:00
tags:
  - astro
  - architecture
  - web
featured: true
---

个人站点最容易走偏的地方，不是功能太少，而是维护成本在半年后迅速失控。

这次搭建 `monicasite` 时，核心约束只有三条：**内容优先、架构克制、随时能静态构建并长期运行**。

## 用 Content Collections 统一内容边界

站内所有的文章和工具都不直接硬编码在组件里，而是分别存放在 `src/content/posts/` 和 `src/content/tools/` 目录中，由 `src/content.config.ts` 用 Zod Schema 做编译期校验：

```ts
const tools = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/tools" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    tags: z.array(z.string()).default(["tool"]),
    url: z.string().url().optional(),
    icon: z.string().optional(),
    featured: z.boolean().optional(),
    draft: z.boolean().optional(),
  }),
});
```

这种做法有两个直接收益：

1. 新增一篇文章或一条工具时，只需新增一份 Markdown 文件，字段拼错会在 `astro check` 阶段立刻暴露。
2. 列表页、精选区、搜索索引和详情页共享同一份真源，不需要在多个页面重复同步文案。

## 静态优先，交互按需引入

大部分资讯阅读和工具索引页面并不需要加载整套前端框架。利用 Astro 默认零 JS 输出，再配合 Pagefind 做构建期静态索引，就能在不引入独立搜索服务的前提下获得毫秒级站内全文检索。

当某个工具真正需要前端交互时，再为该工具详情页挂载局部 Island，把复杂度精准隔离在单页之内。
