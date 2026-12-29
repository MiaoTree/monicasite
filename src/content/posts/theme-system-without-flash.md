---
title: "实现无闪烁的浅色 / 深色 / 跟随系统主题切换"
description: "梳理 data-theme、localStorage、prefers-color-scheme 与 Astro View Transitions 协同工作的细节。"
pubDatetime: 2026-12-25T14:30:00+08:00
tags:
  - css
  - frontend
  - design
featured: false
---

一个合格的暗色模式不只是“能变黑”，更重要的是**首屏不闪白、切换有平滑过渡、跟随系统时能实时响应**。

## 明确区分「用户选择」与「实际生效主题」

在三态主题系统里，需要同时记录两个概念：

- `mode`：用户选择的模式，取值为 `light`、`dark` 或 `system`（首次访问默认为 `system`）。
- `resolved`：当前页面实际生效的主题，只有 `light` 和 `dark` 两种结果，写入 `html[data-theme]`。

```css
:root,
[data-theme="light"] {
  --bg: #fafafa;
  --fg: #1a1a1a;
  --card: #ffffff;
  --border: #e5e7eb;
}

[data-theme="dark"] {
  --bg: #0f0f0f;
  --fg: #f5f5f5;
  --card: #171717;
  --border: #27272a;
}
```

## 防止 FOUC 与跨页切换闪烁

解决首屏闪烁的关键，是在 `<head>` 中放入极短的同步内联脚本，在浏览器首次绘制前就读取 `localStorage` 与 `matchMedia("(prefers-color-scheme: dark)")` 并设置 `data-theme`。

开启 Astro 的 View Transitions 后，还需要在 `astro:before-swap` 事件里把当前主题同步写入即将替换进来的 `newDocument.documentElement`，这样页面跳转时同样不会出现颜色跳变。
