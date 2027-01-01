import {
  isSafePublicHttpUrl,
  NEWS_PROFILES,
  VALID_NEWS_PROFILES,
  type NewsMetaResponse,
  type NewsProfile,
  type NewsQueryResponse,
  type PublicNewsItem,
  type PublicNewsTag,
} from "./newsD1Query.ts";
import {
  formatLocalDateTime,
  isValidIanaTimeZone,
  resolveBrowserTimeZone,
} from "./newsTime.ts";

export { NEWS_PROFILES, VALID_NEWS_PROFILES };
export type {
  NewsMetaResponse,
  NewsProfile,
  NewsQueryResponse,
  PublicNewsItem,
  PublicNewsTag,
};

export type NewsLocale = "zh" | "en";

export function resolveNewsLocale(value?: string | null): NewsLocale {
  return value === "en" ? "en" : "zh";
}

export interface NewsProfileLocaleMeta {
  label: string;
  description: string;
}

export const NEWS_PROFILE_META: Record<
  NewsProfile,
  Record<NewsLocale, NewsProfileLocaleMeta>
> = {
  "ai-tech": {
    zh: {
      label: "AI&科技",
      description: "大厂关键动向、模型能力、开放范围与商业化实质变化。",
    },
    en: {
      label: "AI & Technology",
      description:
        "Major tech moves, model capabilities, availability, and workflow shifts.",
    },
  },
  "tool-skill": {
    zh: {
      label: "工具&技术",
      description: "开源项目、Skill、Agent、工程实践与真实口碑实测。",
    },
    en: {
      label: "Tools & Techniques",
      description:
        "Open-source projects, skills, agents, and hands-on engineering reviews.",
    },
  },
  "finance-economy": {
    zh: {
      label: "财经",
      description: "宏观经济数据、监管政策、资本市场与加密市场动态。",
    },
    en: {
      label: "Finance & Economy",
      description:
        "Macroeconomic data, policy, capital markets, and crypto developments.",
    },
  },
};

export function getNewsProfileMeta(
  profile: NewsProfile,
  locale: NewsLocale = "zh"
): NewsProfileLocaleMeta {
  return NEWS_PROFILE_META[profile][locale];
}

export function getNewsProfileLabel(
  profile: NewsProfile,
  locale: NewsLocale = "zh"
): string {
  return NEWS_PROFILE_META[profile]?.[locale]?.label ?? profile;
}

export interface NewsUiStrings {
  allProfiles: string;
  allProfilesOption: string;
  last24Hours: string;
  monthlyArchive: string;
  newsSearch: string;
  newsTitle: string;
  newsDesc: string;
  topicNavAria: string;
  archiveNavAria: string;
  partialCoverageBanner: string;
  lastSyncedPrefix: string;
  activeTagPrefix: string;
  clearTag: string;
  loadErrorTitle: string;
  loadErrorDesc: string;
  topicLoadErrorDesc: string;
  archiveLoadErrorTitle: string;
  archiveLoadErrorDesc: string;
  retryLoad: string;
  retryShort: string;
  loadMore: string;
  loadingMore: string;
  loadMoreFailed: string;
  empty24hTitle: string;
  empty24hFilteredTitle: string;
  empty24hDesc: string;
  resetFilters: string;
  viewArchiveArrow: string;
  homeEmpty: string;
  homeLoadFailed: string;
  topicEmptyTitle: string;
  topicEmptyWithTagPrefix: string;
  topicEmptyWithTagSuffix: string;
  topicEmptyDesc: string;
  archiveTitle: string;
  archiveDesc: string;
  archivePageDesc: string;
  viewPostArchivesArrow: string;
  monthLabel: string;
  archiveEmptySuffix: string;
  archiveEmptyFilteredSuffix: string;
  searchTitle: string;
  searchDesc: string;
  searchPageDesc: string;
  switchToSiteSearchArrow: string;
  keywordLabel: string;
  keywordPlaceholder: string;
  profileLabel: string;
  fromDateLabel: string;
  toDateLabel: string;
  clearFilters: string;
  searchButton: string;
  searching: string;
  searchErrorFallback: string;
  searchEmpty: string;
  invalidDateRange: string;
  timeZonePrefix: string;
  matchedZero: string;
  loadedCountPrefix: string;
  loadedCountSuffix: string;
  moreAvailableSuffix: string;
  siteSearchNewsHint: string;
  switchToNewsSearchArrow: string;
}

export const NEWS_UI_COPY: Record<NewsLocale, NewsUiStrings> = {
  zh: {
    allProfiles: "全部",
    allProfilesOption: "全部分类",
    last24Hours: "最近 24 小时",
    monthlyArchive: "按月归档",
    newsSearch: "资讯搜索",
    newsTitle: "资讯",
    newsDesc: "最近 24 小时已审核公开资讯，按浏览器当地时区动态展示。",
    topicNavAria: "资讯分类",
    archiveNavAria: "按分类筛选归档",
    partialCoverageBanner:
      "部分信源采集存在缺口，当前展示已成功采集的公开资讯。",
    lastSyncedPrefix: "最后同步：",
    activeTagPrefix: "当前标签筛选：",
    clearTag: "清除",
    loadErrorTitle: "资讯加载失败",
    loadErrorDesc: "无法读取公开资讯，请稍后重试。",
    topicLoadErrorDesc: "无法读取该分类公开资讯，请稍后重试。",
    archiveLoadErrorTitle: "归档资讯加载失败",
    archiveLoadErrorDesc: "无法读取该月公开资讯，请稍后重试。",
    retryLoad: "重试加载",
    retryShort: "重试",
    loadMore: "加载更多",
    loadingMore: "加载中…",
    loadMoreFailed: "加载更多失败，请稍后重试。",
    empty24hTitle: "最近 24 小时暂无资讯",
    empty24hFilteredTitle: "当前筛选条件下最近 24 小时暂无资讯",
    empty24hDesc: "可切换分类或标签筛选，或浏览按月归档查看历史公开资讯。",
    resetFilters: "重置筛选",
    viewArchiveArrow: "查看按月归档 →",
    homeEmpty: "最近 24 小时暂无公开资讯，可前往资讯页或按月归档查看历史内容。",
    homeLoadFailed: "资讯加载失败，请稍后重试。",
    topicEmptyTitle: "最近 24 小时该分类暂无资讯",
    topicEmptyWithTagPrefix: "当前标签 ",
    topicEmptyWithTagSuffix: " 下最近 24 小时暂无资讯",
    topicEmptyDesc: "可切换其他分类，或前往按月归档查看历史内容。",
    archiveTitle: "资讯归档",
    archiveDesc: "按访客当地自然月归档的历史公开资讯。",
    archivePageDesc: "按浏览器当地自然月换算 UTC 区间动态查询历史公开资讯。",
    viewPostArchivesArrow: "查看手写文章归档 →",
    monthLabel: "月份：",
    archiveEmptySuffix: " 暂无公开资讯。",
    archiveEmptyFilteredSuffix: " 在当前筛选条件下暂无公开资讯。",
    searchTitle: "资讯搜索",
    searchDesc: "通过中英文全文检索、分类、标签与本地日期范围检索公开资讯。",
    searchPageDesc:
      "支持中英文关键词全文检索、分类与标签筛选及本地日期范围查询。",
    switchToSiteSearchArrow: "搜索文章与工具（Pagefind）→",
    keywordLabel: "关键词",
    keywordPlaceholder: "中英文标题、摘要或标签关键词",
    profileLabel: "分类",
    fromDateLabel: "起始日期（当地）",
    toDateLabel: "截止日期（当地）",
    clearFilters: "清空筛选",
    searchButton: "搜索",
    searching: "正在检索…",
    searchErrorFallback: "搜索请求失败，请稍后重试。",
    searchEmpty: "未找到匹配的公开资讯。",
    invalidDateRange: "日期范围无效，请确保起始日期不晚于截止日期。",
    timeZonePrefix: "时区：",
    matchedZero: "命中 0 条",
    loadedCountPrefix: "已加载 ",
    loadedCountSuffix: " 条",
    moreAvailableSuffix: "（可加载更多）",
    siteSearchNewsHint:
      "本页检索手写文章与工具；如需检索公开资讯，请切换至资讯搜索。",
    switchToNewsSearchArrow: "切换到资讯搜索 →",
  },
  en: {
    allProfiles: "All",
    allProfilesOption: "All Categories",
    last24Hours: "Last 24 hours",
    monthlyArchive: "Monthly Archive",
    newsSearch: "News Search",
    newsTitle: "News",
    newsDesc:
      "Verified public news from the last 24 hours, displayed in your local time zone.",
    topicNavAria: "News categories",
    archiveNavAria: "Filter archive by category",
    partialCoverageBanner:
      "Some sources had collection gaps. Showing available public news.",
    lastSyncedPrefix: "Last synced: ",
    activeTagPrefix: "Filtered by tag:",
    clearTag: "Clear",
    loadErrorTitle: "Failed to load news",
    loadErrorDesc: "Unable to load public news. Please try again.",
    topicLoadErrorDesc:
      "Unable to load public news for this category. Please try again.",
    archiveLoadErrorTitle: "Failed to load archive",
    archiveLoadErrorDesc:
      "Unable to load archived news for this month. Please try again.",
    retryLoad: "Retry",
    retryShort: "Retry",
    loadMore: "Load more",
    loadingMore: "Loading…",
    loadMoreFailed: "Failed to load more items. Please try again.",
    empty24hTitle: "No news in the last 24 hours",
    empty24hFilteredTitle:
      "No matching news in the last 24 hours for the current filters",
    empty24hDesc:
      "Try another category or tag, or browse the monthly archive for earlier news.",
    resetFilters: "Reset filters",
    viewArchiveArrow: "Browse monthly archive →",
    homeEmpty:
      "No public news in the last 24 hours. Visit News or the monthly archive to browse earlier items.",
    homeLoadFailed: "Failed to load news. Please try again.",
    topicEmptyTitle: "No news in this category in the last 24 hours",
    topicEmptyWithTagPrefix: "No news in the last 24 hours for tag ",
    topicEmptyWithTagSuffix: "",
    topicEmptyDesc:
      "Switch categories or browse the monthly archive for earlier items.",
    archiveTitle: "News Archive",
    archiveDesc: "Archived public news grouped by your local calendar month.",
    archivePageDesc:
      "Browse archived public news by your browser's local calendar month.",
    viewPostArchivesArrow: "View post archives →",
    monthLabel: "Month:",
    archiveEmptySuffix: " has no public news.",
    archiveEmptyFilteredSuffix: " has no matching public news.",
    searchTitle: "News Search",
    searchDesc:
      "Search public news across Chinese and English titles, summaries, tags, categories, and local dates.",
    searchPageDesc:
      "Search across Chinese and English titles, summaries, and tags, with category and local date filters.",
    switchToSiteSearchArrow: "Search posts & tools (Pagefind) →",
    keywordLabel: "Keyword",
    keywordPlaceholder: "Title, summary, or tag (zh / en)",
    profileLabel: "Category",
    fromDateLabel: "From (local)",
    toDateLabel: "To (local)",
    clearFilters: "Clear",
    searchButton: "Search",
    searching: "Searching…",
    searchErrorFallback: "Search request failed. Please try again.",
    searchEmpty: "No matching public news found.",
    invalidDateRange:
      "Invalid date range. Make sure the start date is on or before the end date.",
    timeZonePrefix: "Time zone: ",
    matchedZero: "0 results",
    loadedCountPrefix: "Loaded ",
    loadedCountSuffix: " items",
    moreAvailableSuffix: " (more available)",
    siteSearchNewsHint:
      "This page searches posts and tools. To search public news, switch to News Search.",
    switchToNewsSearchArrow: "Switch to News Search →",
  },
};

export function isValidNewsProfile(
  value: string | null | undefined
): value is NewsProfile {
  return (
    typeof value === "string" &&
    (VALID_NEWS_PROFILES as readonly string[]).includes(value)
  );
}

export interface NewsClientClock {
  timeZone: string;
  nowMs: number;
  isFixedClock: boolean;
}

/**
 * Resolves the visitor's timezone and current clock.
 * Supports optional deterministic query parameters `?tz=<IANA>&now=<UTC_ISO>`
 * for automated visual/E2E verification.
 */
export function getNewsClientClock(): NewsClientClock {
  const params = new URLSearchParams(window.location.search);
  const urlTz = params.get("tz");
  const timeZone =
    urlTz && isValidIanaTimeZone(urlTz)
      ? urlTz.trim()
      : resolveBrowserTimeZone();

  const urlNow = params.get("now");
  if (urlNow) {
    const parsed = Date.parse(urlNow);
    if (Number.isFinite(parsed)) {
      return { timeZone, nowMs: parsed, isFixedClock: true };
    }
  }

  return { timeZone, nowMs: Date.now(), isFixedClock: false };
}

export function extractSourceLabel(
  publisher: string,
  url: string,
  locale: NewsLocale = "zh"
): string {
  const fallback = locale === "en" ? "Unknown source" : "未知来源";
  const trimmed = (publisher ?? "").trim();
  if (trimmed.length > 0) return trimmed;
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "") || fallback;
  } catch {
    return fallback;
  }
}

export interface NewsCardTagModel {
  id: string;
  label: string;
  zh: string;
  en: string;
}

export interface NewsCardModel {
  id: string;
  locale: NewsLocale;
  profile: NewsProfile;
  profileLabel: string;
  publishedText: string | null;
  collectedText: string;
  metaText: string;
  title: string;
  summary: string;
  safeUrl: string | null;
  sourceLabel: string;
  tags: NewsCardTagModel[];
  tagsAriaLabel: string;
}

export interface BuildNewsCardOptions {
  timeZone: string;
  locale?: NewsLocale;
}

export function buildNewsCardModel(
  item: PublicNewsItem,
  opts: string | BuildNewsCardOptions
): NewsCardModel {
  const timeZone = typeof opts === "string" ? opts : opts.timeZone;
  const locale: NewsLocale =
    typeof opts === "string" ? "zh" : resolveNewsLocale(opts.locale);

  const profileLabel = getNewsProfileLabel(item.profile, locale);
  const publishedPrefix = locale === "en" ? "Published" : "发布于";
  const collectedPrefix = locale === "en" ? "Collected" : "采集于";

  const publishedText =
    item.published_at && item.published_at.trim().length > 0
      ? `${publishedPrefix} ${formatLocalDateTime(item.published_at, timeZone)}`
      : null;
  const collectedText = `${collectedPrefix} ${formatLocalDateTime(item.collected_at, timeZone)}`;
  const metaText = publishedText
    ? `${profileLabel} · ${publishedText} · ${collectedText}`
    : `${profileLabel} · ${collectedText}`;

  const title = locale === "en" ? item.title_en : item.title_zh;
  const summary = locale === "en" ? item.summary_en : item.summary_zh;

  const safeUrl = isSafePublicHttpUrl(item.url) ? item.url : null;
  const sourceValue = extractSourceLabel(item.publisher, item.url, locale);
  const sourceLabel =
    locale === "en" ? `Source: ${sourceValue}` : `信息出处：${sourceValue}`;

  const tags: NewsCardTagModel[] = Array.isArray(item.tags)
    ? item.tags
        .filter(
          (tag): tag is PublicNewsTag =>
            Boolean(tag) &&
            typeof tag.id === "string" &&
            tag.id.trim().length > 0
        )
        .map(tag => ({
          id: tag.id,
          label:
            locale === "en"
              ? tag.en || tag.zh || tag.id
              : tag.zh || tag.en || tag.id,
          zh: tag.zh,
          en: tag.en,
        }))
    : [];

  return {
    id: item.id,
    locale,
    profile: item.profile,
    profileLabel,
    publishedText,
    collectedText,
    metaText,
    title,
    summary,
    safeUrl,
    sourceLabel,
    tags,
    tagsAriaLabel: locale === "en" ? "Tags" : "标签",
  };
}

/**
 * Collects localized tag display labels (`tag_id -> localized label`) from a batch of items.
 */
export function collectTagLabels(
  items: readonly PublicNewsItem[],
  locale: NewsLocale,
  target: Map<string, string> = new Map()
): Map<string, string> {
  for (const item of items) {
    if (!Array.isArray(item.tags)) continue;
    for (const tag of item.tags) {
      if (!tag?.id) continue;
      const label =
        locale === "en"
          ? tag.en || tag.zh || tag.id
          : tag.zh || tag.en || tag.id;
      target.set(tag.id, label);
    }
  }
  return target;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Pure HTML renderer for the minimal 7-field bilingual card.
 * Mirrors `renderNewsCardElement` structure for Node contract tests & SSR parity.
 */
export function renderNewsCardHtml(
  item: PublicNewsItem,
  opts: { timeZone: string; locale?: NewsLocale; headingTag?: "h2" | "h3" }
): string {
  const headingTag = opts.headingTag ?? "h3";
  const m = buildNewsCardModel(item, {
    timeZone: opts.timeZone,
    locale: opts.locale,
  });

  const metaParts: string[] = [
    `<span class="text-foreground font-medium">${escapeHtml(m.profileLabel)}</span>`,
  ];
  if (m.publishedText && item.published_at) {
    metaParts.push(`<span aria-hidden="true">·</span>`);
    metaParts.push(
      `<time datetime="${escapeHtml(item.published_at)}" class="font-mono tabular-nums">${escapeHtml(m.publishedText)}</time>`
    );
  }
  metaParts.push(`<span aria-hidden="true">·</span>`);
  metaParts.push(
    `<time datetime="${escapeHtml(item.collected_at)}" class="font-mono tabular-nums">${escapeHtml(m.collectedText)}</time>`
  );

  const titleInner = m.safeUrl
    ? `<a href="${escapeHtml(m.safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-foreground group-hover:text-accent block transition-colors duration-200 after:absolute after:inset-0 after:content-['']">${escapeHtml(m.title)}</a>`
    : `<span class="text-foreground block">${escapeHtml(m.title)}</span>`;

  const tagButtons = m.tags
    .map(
      tag =>
        `<button type="button" data-news-tag-id="${escapeHtml(tag.id)}" data-news-tag-label="${escapeHtml(tag.label)}" class="relative z-10 bg-muted text-muted-foreground hover:text-accent hover:border-accent border border-transparent rounded px-2 py-0.5 text-xs transition-colors duration-200">#${escapeHtml(tag.label)}</button>`
    )
    .join("");

  return `<li class="list-none" data-news-card data-id="${escapeHtml(m.id)}" data-profile="${escapeHtml(m.profile)}"><article class="surface-card group relative p-5"><div class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">${metaParts.join("")}</div><${headingTag} class="mt-2 text-base font-semibold tracking-tight break-words sm:text-lg">${titleInner}</${headingTag}><p class="text-muted-foreground mt-2 text-sm leading-relaxed break-words">${escapeHtml(m.summary)}</p><div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-muted-foreground break-words">${escapeHtml(m.sourceLabel)}</span><div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="${escapeHtml(m.tagsAriaLabel)}">${tagButtons}</div></div></article></li>`;
}

/**
 * Browser DOM builder for the minimal 7-field bilingual card.
 * Uses Stretched Link (`after:absolute after:inset-0`) on the title `<a>`
 * and `relative z-10` on tag `<button>` elements so tag clicks filter by stable `tag.id` without navigating.
 */
export function renderNewsCardElement(
  item: PublicNewsItem,
  opts: {
    timeZone: string;
    locale?: NewsLocale;
    headingTag?: "h2" | "h3";
    onTagClick?: (tag: NewsCardTagModel) => void;
  }
): HTMLLIElement {
  const headingTag = opts.headingTag ?? "h3";
  const m = buildNewsCardModel(item, {
    timeZone: opts.timeZone,
    locale: opts.locale,
  });

  const li = document.createElement("li");
  li.className = "list-none";
  li.dataset.newsCard = "";
  li.dataset.id = m.id;
  li.dataset.profile = m.profile;

  const article = document.createElement("article");
  article.className = "surface-card group relative p-5";

  // Row 1: Meta (Profile · [Published/发布于 ...] · Collected/采集于 ...)
  const meta = document.createElement("div");
  meta.className =
    "text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs";

  const profileSpan = document.createElement("span");
  profileSpan.className = "text-foreground font-medium";
  profileSpan.textContent = m.profileLabel;
  meta.appendChild(profileSpan);

  if (m.publishedText && item.published_at) {
    const sep1 = document.createElement("span");
    sep1.setAttribute("aria-hidden", "true");
    sep1.textContent = "·";
    meta.appendChild(sep1);

    const pubTime = document.createElement("time");
    pubTime.setAttribute("datetime", item.published_at);
    pubTime.className = "font-mono tabular-nums";
    pubTime.textContent = m.publishedText;
    meta.appendChild(pubTime);
  }

  const sep2 = document.createElement("span");
  sep2.setAttribute("aria-hidden", "true");
  sep2.textContent = "·";
  meta.appendChild(sep2);

  const colTime = document.createElement("time");
  colTime.setAttribute("datetime", item.collected_at);
  colTime.className = "font-mono tabular-nums";
  colTime.textContent = m.collectedText;
  meta.appendChild(colTime);

  article.appendChild(meta);

  // Row 2: Title (Stretched Link)
  const heading = document.createElement(headingTag);
  heading.className =
    "mt-2 text-base font-semibold tracking-tight break-words sm:text-lg";
  if (m.safeUrl) {
    const link = document.createElement("a");
    link.href = m.safeUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className =
      "text-foreground group-hover:text-accent block transition-colors duration-200 after:absolute after:inset-0 after:content-['']";
    link.textContent = m.title;
    heading.appendChild(link);
  } else {
    const span = document.createElement("span");
    span.className = "text-foreground block";
    span.textContent = m.title;
    heading.appendChild(span);
  }
  article.appendChild(heading);

  // Row 3: Summary
  const summary = document.createElement("p");
  summary.className =
    "text-muted-foreground mt-2 text-sm leading-relaxed break-words";
  summary.textContent = m.summary;
  article.appendChild(summary);

  // Row 4: Footer (left: Source/信息出处, right: #tag buttons with z-10)
  const footer = document.createElement("div");
  footer.className =
    "mt-3 flex flex-wrap items-center justify-between gap-2 text-xs";

  const sourceSpan = document.createElement("span");
  sourceSpan.className = "text-muted-foreground break-words";
  sourceSpan.textContent = m.sourceLabel;
  footer.appendChild(sourceSpan);

  const tagsWrap = document.createElement("div");
  tagsWrap.className = "flex flex-wrap items-center gap-1.5";
  tagsWrap.setAttribute("role", "group");
  tagsWrap.setAttribute("aria-label", m.tagsAriaLabel);

  for (const tag of m.tags) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.newsTagId = tag.id;
    btn.dataset.newsTagLabel = tag.label;
    btn.className =
      "relative z-10 bg-muted text-muted-foreground hover:text-accent hover:border-accent border border-transparent rounded px-2 py-0.5 text-xs transition-colors duration-200";
    btn.textContent = `#${tag.label}`;
    if (opts.onTagClick) {
      btn.addEventListener("click", event => {
        event.stopPropagation();
        opts.onTagClick?.(tag);
      });
    }
    tagsWrap.appendChild(btn);
  }
  footer.appendChild(tagsWrap);

  article.appendChild(footer);
  li.appendChild(article);
  return li;
}

/**
 * Renders minimal static loading skeleton cards (no decorative animations per DESIGN.md).
 */
export function renderNewsSkeletons(count = 3): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const li = document.createElement("li");
    li.className = "list-none";
    li.setAttribute("aria-hidden", "true");

    const box = document.createElement("div");
    box.className = "surface-card space-y-3 p-5";

    const line1 = document.createElement("div");
    line1.className = "bg-muted h-3 w-48 rounded";
    const line2 = document.createElement("div");
    line2.className = "bg-muted h-5 w-4/5 rounded";
    const line3 = document.createElement("div");
    line3.className = "bg-muted h-4 w-full rounded";
    const line4 = document.createElement("div");
    line4.className = "bg-muted h-3 w-36 rounded";

    box.appendChild(line1);
    box.appendChild(line2);
    box.appendChild(line3);
    box.appendChild(line4);
    li.appendChild(box);
    frag.appendChild(li);
  }
  return frag;
}

// --- API URL builders & fetchers ---

function normalizeApiBase(apiBase?: string): string {
  return (apiBase ?? "/api/news").replace(/\/+$/, "");
}

export function buildWindowApiUrl(
  params: {
    start: string;
    end: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  apiBase?: string
): string {
  const qs = new URLSearchParams();
  qs.set("start", params.start);
  qs.set("end", params.end);
  if (params.profile) qs.set("profile", params.profile);
  if (params.tag) qs.set("tag", params.tag);
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  return `${normalizeApiBase(apiBase)}/window?${qs.toString()}`;
}

export function buildArchiveApiUrl(
  params: {
    start: string;
    end: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  apiBase?: string
): string {
  const qs = new URLSearchParams();
  qs.set("start", params.start);
  qs.set("end", params.end);
  if (params.profile) qs.set("profile", params.profile);
  if (params.tag) qs.set("tag", params.tag);
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  return `${normalizeApiBase(apiBase)}/archive?${qs.toString()}`;
}

export function buildSearchApiUrl(
  params: {
    q?: string;
    start?: string;
    end?: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  apiBase?: string
): string {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.start) qs.set("start", params.start);
  if (params.end) qs.set("end", params.end);
  if (params.profile) qs.set("profile", params.profile);
  if (params.tag) qs.set("tag", params.tag);
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  const query = qs.toString();
  const base = `${normalizeApiBase(apiBase)}/search`;
  return query ? `${base}?${query}` : base;
}

export function buildMetaApiUrl(apiBase?: string): string {
  return `${normalizeApiBase(apiBase)}/meta`;
}

async function fetchJson<T>(
  url: string,
  opts?: { signal?: AbortSignal; locale?: NewsLocale }
): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: opts?.signal,
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) {
    const apiErr = (parsed as { error?: { message?: string } } | null)?.error;
    const fallback =
      opts?.locale === "en"
        ? `News API request failed (HTTP ${res.status})`
        : `资讯接口请求失败 (HTTP ${res.status})`;
    const msg = apiErr?.message ?? fallback;
    throw new Error(msg);
  }
  return parsed as T;
}

export function fetchNewsWindow(
  params: {
    start: string;
    end: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  opts?: { apiBase?: string; signal?: AbortSignal; locale?: NewsLocale }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildWindowApiUrl(params, opts?.apiBase),
    { signal: opts?.signal, locale: opts?.locale }
  );
}

export function fetchNewsArchive(
  params: {
    start: string;
    end: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  opts?: { apiBase?: string; signal?: AbortSignal; locale?: NewsLocale }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildArchiveApiUrl(params, opts?.apiBase),
    { signal: opts?.signal, locale: opts?.locale }
  );
}

export function fetchNewsSearch(
  params: {
    q?: string;
    start?: string;
    end?: string;
    profile?: NewsProfile;
    tag?: string;
    cursor?: string;
    limit?: number;
  },
  opts?: { apiBase?: string; signal?: AbortSignal; locale?: NewsLocale }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildSearchApiUrl(params, opts?.apiBase),
    { signal: opts?.signal, locale: opts?.locale }
  );
}

export function fetchNewsMeta(opts?: {
  apiBase?: string;
  signal?: AbortSignal;
  locale?: NewsLocale;
}): Promise<NewsMetaResponse> {
  return fetchJson<NewsMetaResponse>(buildMetaApiUrl(opts?.apiBase), {
    signal: opts?.signal,
    locale: opts?.locale,
  });
}
