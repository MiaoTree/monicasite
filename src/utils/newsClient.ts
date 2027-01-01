import {
  isSafePublicHttpUrl,
  VALID_NEWS_PROFILES,
  type NewsMetaResponse,
  type NewsProfile,
  type NewsQueryResponse,
  type PublicNewsItem,
} from "./newsD1Query.ts";
import {
  formatLocalDateTime,
  isValidIanaTimeZone,
  resolveBrowserTimeZone,
} from "./newsTime.ts";

export { VALID_NEWS_PROFILES };
export type { NewsMetaResponse, NewsProfile, NewsQueryResponse, PublicNewsItem };

export const NEWS_PROFILE_META: Record<
  NewsProfile,
  { label: string; description: string }
> = {
  "ai-creator": {
    label: "AI 创作者",
    description: "AI 模型发布、创作工具、工作流与生态动态。",
  },
  "tech-news": {
    label: "科技新闻",
    description: "软件工程、开发平台、硬件与互联网行业要闻。",
  },
  "tech-blog": {
    label: "技术博客",
    description: "深度工程实践、架构剖析与一线团队技术长文。",
  },
  "finance-news": {
    label: "财经新闻",
    description: "宏观市场、科技公司财报与产业资本动态。",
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
    urlTz && isValidIanaTimeZone(urlTz) ? urlTz.trim() : resolveBrowserTimeZone();

  const urlNow = params.get("now");
  if (urlNow) {
    const parsed = Date.parse(urlNow);
    if (Number.isFinite(parsed)) {
      return { timeZone, nowMs: parsed, isFixedClock: true };
    }
  }

  return { timeZone, nowMs: Date.now(), isFixedClock: false };
}

export function extractSourceLabel(publisher: string, url: string): string {
  const trimmed = (publisher ?? "").trim();
  if (trimmed.length > 0) return trimmed;
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "") || "未知来源";
  } catch {
    return "未知来源";
  }
}

export interface NewsCardModel {
  id: string;
  profile: NewsProfile;
  profileLabel: string;
  publishedText: string | null;
  collectedText: string;
  metaText: string;
  title: string;
  summary: string;
  safeUrl: string | null;
  sourceLabel: string;
  tags: string[];
}

export function buildNewsCardModel(
  item: PublicNewsItem,
  timeZone: string
): NewsCardModel {
  const profileLabel = NEWS_PROFILE_META[item.profile]?.label ?? item.profile;
  const publishedText =
    item.published_at && item.published_at.trim().length > 0
      ? `发布于 ${formatLocalDateTime(item.published_at, timeZone)}`
      : null;
  const collectedText = `采集于 ${formatLocalDateTime(item.collected_at, timeZone)}`;
  const metaText = publishedText
    ? `${profileLabel} · ${publishedText} · ${collectedText}`
    : `${profileLabel} · ${collectedText}`;

  const safeUrl = isSafePublicHttpUrl(item.url) ? item.url : null;
  const sourceLabel = `信息出处：${extractSourceLabel(item.publisher, item.url)}`;

  return {
    id: item.id,
    profile: item.profile,
    profileLabel,
    publishedText,
    collectedText,
    metaText,
    title: item.title,
    summary: item.summary,
    safeUrl,
    sourceLabel,
    tags: Array.isArray(item.tags) ? item.tags : [],
  };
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
 * Pure HTML renderer for the minimal 7-field card (Spec D5).
 * Mirrors `renderNewsCardElement` structure for Node contract tests & SSR parity.
 */
export function renderNewsCardHtml(
  item: PublicNewsItem,
  opts: { timeZone: string; headingTag?: "h2" | "h3" }
): string {
  const headingTag = opts.headingTag ?? "h3";
  const m = buildNewsCardModel(item, opts.timeZone);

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
        `<button type="button" data-news-tag="${escapeHtml(tag)}" class="relative z-10 bg-muted text-muted-foreground hover:text-accent hover:border-accent border border-transparent rounded px-2 py-0.5 text-xs transition-colors duration-200">#${escapeHtml(tag)}</button>`
    )
    .join("");

  return `<li class="list-none" data-news-card data-id="${escapeHtml(m.id)}" data-profile="${escapeHtml(m.profile)}"><article class="surface-card group relative p-5"><div class="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">${metaParts.join("")}</div><${headingTag} class="mt-2 text-base font-semibold tracking-tight break-words sm:text-lg">${titleInner}</${headingTag}><p class="text-muted-foreground mt-2 text-sm leading-relaxed break-words">${escapeHtml(m.summary)}</p><div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-muted-foreground break-words">${escapeHtml(m.sourceLabel)}</span><div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="标签">${tagButtons}</div></div></article></li>`;
}

/**
 * Browser DOM builder for the minimal 7-field card (Spec D5).
 * Uses Stretched Link (`after:absolute after:inset-0`) on the title `<a>`
 * and `relative z-10` on tag `<button>` elements so tag clicks filter without navigating.
 */
export function renderNewsCardElement(
  item: PublicNewsItem,
  opts: {
    timeZone: string;
    headingTag?: "h2" | "h3";
    onTagClick?: (tag: string) => void;
  }
): HTMLLIElement {
  const headingTag = opts.headingTag ?? "h3";
  const m = buildNewsCardModel(item, opts.timeZone);

  const li = document.createElement("li");
  li.className = "list-none";
  li.dataset.newsCard = "";
  li.dataset.id = m.id;
  li.dataset.profile = m.profile;

  const article = document.createElement("article");
  article.className = "surface-card group relative p-5";

  // Row 1: Meta (Profile · [发布于 ...] · 采集于 ...)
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

  // Row 4: Footer (left: 信息出处, right: #tag buttons with z-10)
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
  tagsWrap.setAttribute("aria-label", "标签");

  for (const tag of m.tags) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.newsTag = tag;
    btn.className =
      "relative z-10 bg-muted text-muted-foreground hover:text-accent hover:border-accent border border-transparent rounded px-2 py-0.5 text-xs transition-colors duration-200";
    btn.textContent = `#${tag}`;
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
    cursor?: string;
    limit?: number;
  },
  apiBase?: string
): string {
  const qs = new URLSearchParams();
  qs.set("start", params.start);
  qs.set("end", params.end);
  if (params.profile) qs.set("profile", params.profile);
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
  if (params.cursor) qs.set("cursor", params.cursor);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  const query = qs.toString();
  const base = `${normalizeApiBase(apiBase)}/search`;
  return query ? `${base}?${query}` : base;
}

export function buildMetaApiUrl(apiBase?: string): string {
  return `${normalizeApiBase(apiBase)}/meta`;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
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
    const msg =
      apiErr?.message ?? `资讯接口请求失败 (HTTP ${res.status})`;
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
  opts?: { apiBase?: string; signal?: AbortSignal }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildWindowApiUrl(params, opts?.apiBase),
    opts?.signal
  );
}

export function fetchNewsArchive(
  params: {
    start: string;
    end: string;
    profile?: NewsProfile;
    cursor?: string;
    limit?: number;
  },
  opts?: { apiBase?: string; signal?: AbortSignal }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildArchiveApiUrl(params, opts?.apiBase),
    opts?.signal
  );
}

export function fetchNewsSearch(
  params: {
    q?: string;
    start?: string;
    end?: string;
    profile?: NewsProfile;
    cursor?: string;
    limit?: number;
  },
  opts?: { apiBase?: string; signal?: AbortSignal }
): Promise<NewsQueryResponse> {
  return fetchJson<NewsQueryResponse>(
    buildSearchApiUrl(params, opts?.apiBase),
    opts?.signal
  );
}

export function fetchNewsMeta(opts?: {
  apiBase?: string;
  signal?: AbortSignal;
}): Promise<NewsMetaResponse> {
  return fetchJson<NewsMetaResponse>(
    buildMetaApiUrl(opts?.apiBase),
    opts?.signal
  );
}
