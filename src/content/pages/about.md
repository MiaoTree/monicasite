---
title: "关于"
description: "关于 Monica 与 monicasite 的设计理念与技术架构。"
---

欢迎来到 **monicasite**，这里是 Monica 的个人资讯与工具站点。

## 为什么做这个站点

日常在移动开发、AI 工程实践与内容写作之间切换时，很多高频用到的经验笔记和小工具散落在不同平台里。这个站点把两类内容收拢到同一套极简结构中：

- **资讯**：沉淀可复用的技术文章、工程笔记与复盘记录。
- **工具**：整理高频使用的效率工具，并预留了用 Astro Island 逐步扩展交互式小工具的能力。

## 设计与技术选择

站点基于 Astro 7、Tailwind CSS v4 与 Pagefind 构建，遵循内容优先、低视觉噪声的设计原则：

- 所有文章、工具条目与页面文案统一由 Astro Content Collections + Zod Schema 管理。
- 完整支持浅色、深色与跟随系统三种外观模式，所有界面元素通过 CSS 变量统一驱动。
- 默认静态输出，可直接部署至 Cloudflare Pages 或 Vercel，不依赖重型后端。
