import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://monicasite.pages.dev/",
    title: "MonicaPub",
    description: "极简个人资讯与实用工具站，记录工程思考、写作笔记与效率小工具。",
    author: "Monica",
    profile: "https://monicasite.pages.dev/about",
    ogImage: "default-og.jpg",
    lang: "zh",
    timezone: "Asia/Shanghai",
    dir: "ltr",
  },
  posts: {
    perPage: 6,
    perIndex: 5,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: false,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: false,
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    { name: "github", url: "https://github.com/cl-hedgehog/HorizonTomorrow" },
    { name: "mail", url: "mailto:miaotreetech@gmail.com" },
  ],
  shareLinks: [
    { name: "x", url: "https://x.com/intent/post?url=" },
    { name: "telegram", url: "https://t.me/share/url?url=" },
    { name: "mail", url: "mailto:?subject=分享一篇文章&body=" },
  ],
});
