import type { UIStrings } from "../types";

export default {
  nav: {
    home: "Home",
    news: "News",
    posts: "Posts",
    tools: "Tools",
    tags: "Tags",
    about: "About",
    archives: "Archives",
    search: "Search",
  },
  theme: {
    light: "Light theme",
    dark: "Dark theme",
    system: "System theme",
  },
  post: {
    publishedAt: "Published at",
    updatedAt: "Updated",
    readingTime: "{{minutes}} min read",
    sharePostIntro: "Share this post:",
    sharePostOn: "Share this post on {{platform}}",
    sharePostViaEmail: "Share this post via email",
    tagLabel: "Tags",
    backToTop: "Back to top",
    tableOfContents: "Table of contents",
    goBack: "Go back",
    editPage: "Edit page",
    previousPost: "Previous Post",
    nextPost: "Next Post",
  },
  pagination: {
    prev: "Prev",
    next: "Next",
    page: "Page",
  },
  home: {
    socialLinks: "Links",
    featured: "Featured",
    featuredNews: "Today's Picks",
    allNews: "All News",
    featuredTools: "Featured Tools",
    allTools: "All Tools",
    recentPosts: "Recent Posts",
    allPosts: "All Posts",
  },
  tools: {
    title: "Tools",
    desc: "Lightweight tools and workflows for engineering and writing.",
    allTags: "All",
    visitTool: "Open Tool",
    backToTools: "Back to tools",
    empty: "No tools yet.",
    interactiveSlotHint: "Ready to extend with Astro Islands",
  },
  footer: {
    copyright: "Copyright",
    allRightsReserved: "All rights reserved.",
  },
  pages: {
    tagTitle: "Tag",
    tagDesc: "All articles tagged with",

    tagsTitle: "Tags",
    tagsDesc: "All tags used across posts.",

    postsTitle: "Posts",
    postsDesc: "Notes, essays, and engineering logs.",

    archivesTitle: "Archives",
    archivesDesc: "All posts organized chronologically.",

    searchTitle: "Search",
    searchDesc: "Search posts and tools...",
  },
  a11y: {
    skipToContent: "Skip to content",
    skipTableOfContents: "Skip table of contents",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    toggleTheme: "Toggle theme",
    searchPlaceholder: "Search posts and tools...",
    noResults: "No results found",
    goToPreviousPage: "Go to previous page",
    goToNextPage: "Go to next page",
  },
  notFound: {
    title: "404 Not Found",
    message: "Page Not Found",
    goHome: "Go back home",
  },
} satisfies UIStrings;
