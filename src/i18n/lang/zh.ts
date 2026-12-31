import type { UIStrings } from "../types";

export default {
  nav: {
    home: "首页",
    news: "资讯",
    posts: "文章",
    tools: "工具",
    tags: "标签",
    about: "关于",
    archives: "归档",
    search: "搜索",
  },
  theme: {
    light: "浅色模式",
    dark: "深色模式",
    system: "跟随系统",
  },
  post: {
    publishedAt: "发布于",
    updatedAt: "更新于",
    readingTime: "约 {{minutes}} 分钟阅读",
    sharePostIntro: "分享文章：",
    sharePostOn: "分享到 {{platform}}",
    sharePostViaEmail: "通过邮件分享",
    tagLabel: "标签",
    backToTop: "返回顶部",
    tableOfContents: "目录",
    goBack: "返回",
    editPage: "编辑此页",
    previousPost: "上一篇",
    nextPost: "下一篇",
  },
  pagination: {
    prev: "上一页",
    next: "下一页",
    page: "第",
  },
  home: {
    socialLinks: "链接",
    featured: "精选",
    featuredNews: "今日精选",
    allNews: "进入资讯栏目",
    featuredTools: "精选工具",
    allTools: "查看全部工具",
    recentPosts: "最新文章",
    allPosts: "查看全部文章",
  },
  tools: {
    title: "工具",
    desc: "日常开发、写作与信息整理中沉淀下来的轻量工具与效率方案。",
    allTags: "全部",
    visitTool: "打开工具",
    backToTools: "返回工具列表",
    empty: "暂无工具条目。",
    interactiveSlotHint: "支持后续以 Astro Island 扩展交互能力",
  },
  footer: {
    copyright: "版权所有",
    allRightsReserved: "Monica",
  },
  pages: {
    tagTitle: "标签",
    tagDesc: "包含以下标签的全部文章：",

    tagsTitle: "标签",
    tagsDesc: "按主题浏览全部文章。",

    postsTitle: "文章",
    postsDesc: "技术思考、工程笔记与独立开发记录。",

    archivesTitle: "归档",
    archivesDesc: "按时间顺序归档的全部手写文章。",

    searchTitle: "搜索",
    searchDesc: "全文检索站内文章与工具...",
  },
  a11y: {
    skipToContent: "跳至正文内容",
    skipTableOfContents: "跳过目录",
    openMenu: "打开导航菜单",
    closeMenu: "关闭导航菜单",
    toggleTheme: "切换外观主题",
    searchPlaceholder: "搜索资讯与工具...",
    noResults: "未找到匹配结果",
    goToPreviousPage: "上一页",
    goToNextPage: "下一页",
  },
  notFound: {
    title: "404 页面未找到",
    message: "你访问的页面不存在或已移动。",
    goHome: "返回首页",
  },
} satisfies UIStrings;
