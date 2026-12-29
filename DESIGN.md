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
