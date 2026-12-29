---
title: "JSON 结构化校验与格式化"
description: "快速校验、格式化并可视化查看嵌套 JSON 载荷，排查接口响应与配置文件问题。"
tags:
  - 开发
  - 格式化
url: "https://jsoncrack.com/editor"
icon: "{}"
featured: true
---

## 适用场景

- 排查 REST API 或 Webhook 返回的深层嵌套 JSON。
- 对比本地配置文件与线上 Schema 是否存在字段拼写或类型不一致。
- 将压缩后的单行日志 JSON 快速还原为可读结构。

## 常用命令行替代

如果涉及敏感数据，优先在本地终端完成格式化而不上传到第三方页面：

```bash
pbpaste | jq .
```

## 后续扩展计划

后续可在当前工具详情页挂载纯本地运行的 Astro Island，实现离线 JSON 校验、格式化与字段路径复制。
