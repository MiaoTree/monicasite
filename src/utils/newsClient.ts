import type { NewsSearchManifest, NewsSearchRecord } from "./news.ts";
import type { NewsTopicKey } from "./newsSchema.ts";
import {
  DEFAULT_TIME_WINDOWS,
  dedupeEventsById,
  formatDateTimeInTimeZone,
  getEffectiveEventTime,
  getLocalMonthInTimeZone,
  resolveReaderTimezone,
  validateTimeWindows,
  type ResolvedReaderTimezone,
  type TimeWindowConfig,
} from "./newsTime.ts";

export const STORAGE_TZ_KEY = "monicasite_news_tz";
export const STORAGE_VIEW_KEY = "monicasite_news_view";
export const STORAGE_HOURS_KEY = "monicasite_news_hours";
export const STORAGE_WINDOWS_KEY = "monicasite_news_windows";
export const PREFS_CHANGE_EVENT = "monicasite:news-prefs-change";

export const NIGHT_SHIFT_TIME_WINDOWS: readonly TimeWindowConfig[] = [
  { id: "night", label: "夜班跨夜", start: "22:00", end: "06:00" },
  { id: "day", label: "白班", start: "06:00", end: "14:00" },
  { id: "evening", label: "晚班", start: "14:00", end: "22:00" },
];

export const WINDOW_PRESETS: ReadonlyArray<{
  value: string;
  label: string;
  windows: readonly TimeWindowConfig[];
}> = [
  {
    value: "default",
    label: "默认（早/午/晚）",
    windows: DEFAULT_TIME_WINDOWS,
  },
  {
    value: "night_shift",
    label: "夜班跨夜（22:00–06:00）",
    windows: NIGHT_SHIFT_TIME_WINDOWS,
  },
];

export const TOPIC_LABELS: Record<NewsTopicKey, string> = {
  ai: "AI 行业",
  tech: "关注技术",
  guide: "教程与服务",
  "ai-creator": "AI 创作者",
  "tech-news": "科技新闻",
  "tech-blog": "技术博客",
  "finance-news": "财经新闻",
};

export type NewsViewMode = "window" | "rolling";

export interface ReaderContext {
  tz: ResolvedReaderTimezone;
  visitNowMs: number;
  isFixedClock: boolean;
  viewMode: NewsViewMode;
  rollingHours: number;
  explicitTzValue: string;
  windowsPreset: string;
  windows: readonly TimeWindowConfig[];
}

export function parseWindowsSpec(raw: string | null | undefined): {
  preset: string;
  windows: readonly TimeWindowConfig[];
} {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || trimmed === "default") {
    return { preset: "default", windows: DEFAULT_TIME_WINDOWS };
  }
  if (trimmed === "night_shift" || trimmed === "cross_midnight") {
    return { preset: "night_shift", windows: NIGHT_SHIFT_TIME_WINDOWS };
  }

  let candidate: TimeWindowConfig[] | null = null;
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        candidate = parsed.map((item, idx) => ({
          id:
            typeof item?.id === "string" && item.id.trim()
              ? item.id.trim()
              : `w${idx + 1}`,
          label:
            typeof item?.label === "string" && item.label.trim()
              ? item.label.trim()
              : typeof item?.name === "string" && item.name.trim()
                ? item.name.trim()
                : `时段 ${idx + 1}`,
          start: String(item?.start ?? ""),
          end: String(item?.end ?? ""),
        }));
      }
    } catch {
      candidate = null;
    }
  } else if (trimmed.includes("-") && trimmed.includes(":")) {
    // Compact spec: "夜班=22:00-06:00,白班=06:00-14:00,晚班=14:00-22:00"
    const parts = trimmed
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);
    const parsed: TimeWindowConfig[] = [];
    for (let idx = 0; idx < parts.length; idx += 1) {
      const part = parts[idx];
      const eqIdx = part.indexOf("=");
      const label = eqIdx > 0 ? part.slice(0, eqIdx).trim() : `时段 ${idx + 1}`;
      const range = eqIdx > 0 ? part.slice(eqIdx + 1).trim() : part;
      const [start, end] = range.split("-").map(s => s.trim());
      if (!start || !end) {
        parsed.length = 0;
        break;
      }
      parsed.push({ id: `w${idx + 1}`, label, start, end });
    }
    if (parsed.length > 0) candidate = parsed;
  }

  if (candidate && validateTimeWindows(candidate).ok) {
    return { preset: "custom", windows: candidate };
  }
  return { preset: "default", windows: DEFAULT_TIME_WINDOWS };
}

export function isValidTopicKey(value: string): value is NewsTopicKey {
  return Object.prototype.hasOwnProperty.call(TOPIC_LABELS, value);
}

export function getBrowserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string | null): void {
  try {
    if (value === null || value === "") {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function getReaderContext(): ReaderContext {
  const params = new URLSearchParams(window.location.search);
  const urlTz = params.get("tz");
  const storedTz = safeLocalStorageGet(STORAGE_TZ_KEY);
  const explicitTzValue =
    urlTz !== null ? urlTz : storedTz !== null ? storedTz : "";

  const tz = resolveReaderTimezone({
    explicitTimeZone: explicitTzValue || null,
    browserTimeZone: getBrowserTimeZone(),
  });

  const urlNow = params.get("now");
  let visitNowMs = Date.now();
  let isFixedClock = false;
  if (urlNow) {
    const parsed = Date.parse(urlNow);
    if (Number.isFinite(parsed)) {
      visitNowMs = parsed;
      isFixedClock = true;
    }
  }

  const urlView = params.get("view");
  const storedView = safeLocalStorageGet(STORAGE_VIEW_KEY);
  const rawView = urlView ?? storedView ?? "window";
  const viewMode: NewsViewMode = rawView === "rolling" ? "rolling" : "window";

  const urlHours = params.get("hours");
  const storedHours = safeLocalStorageGet(STORAGE_HOURS_KEY);
  const parsedHours = Number(urlHours ?? storedHours ?? "24");
  const rollingHours =
    Number.isInteger(parsedHours) && parsedHours >= 1 && parsedHours <= 168
      ? parsedHours
      : 24;

  const urlWindows = params.get("windows");
  const storedWindows = safeLocalStorageGet(STORAGE_WINDOWS_KEY);
  const resolvedWindows = parseWindowsSpec(urlWindows ?? storedWindows);

  return {
    tz,
    visitNowMs,
    isFixedClock,
    viewMode,
    rollingHours,
    explicitTzValue: tz.source === "explicit" ? tz.timeZone : "",
    windowsPreset: resolvedWindows.preset,
    windows: resolvedWindows.windows,
  };
}

export function setUserWindowsPreset(value: string): void {
  const trimmed = value.trim();
  const normalized = trimmed && trimmed !== "default" ? trimmed : null;
  safeLocalStorageSet(STORAGE_WINDOWS_KEY, normalized);

  const params = new URLSearchParams(window.location.search);
  if (params.has("windows")) {
    if (normalized) {
      params.set("windows", normalized);
    } else {
      params.delete("windows");
    }
    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    history.replaceState(history.state, "", nextUrl);
  }

  window.dispatchEvent(new CustomEvent(PREFS_CHANGE_EVENT));
}

export function setUserTimeZone(tzValue: string): void {
  const trimmed = tzValue.trim();
  safeLocalStorageSet(STORAGE_TZ_KEY, trimmed || null);

  const params = new URLSearchParams(window.location.search);
  if (params.has("tz")) {
    if (trimmed) {
      params.set("tz", trimmed);
    } else {
      params.delete("tz");
    }
    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    history.replaceState(history.state, "", nextUrl);
  }

  window.dispatchEvent(new CustomEvent(PREFS_CHANGE_EVENT));
}

export function setUserViewMode(viewMode: NewsViewMode, hours?: number): void {
  safeLocalStorageSet(STORAGE_VIEW_KEY, viewMode);
  if (hours !== undefined && Number.isInteger(hours) && hours >= 1 && hours <= 168) {
    safeLocalStorageSet(STORAGE_HOURS_KEY, String(hours));
  }

  const params = new URLSearchParams(window.location.search);
  if (params.has("view")) {
    params.set("view", viewMode);
    if (hours !== undefined) {
      params.set("hours", String(hours));
    }
    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    history.replaceState(history.state, "", nextUrl);
  }

  window.dispatchEvent(new CustomEvent(PREFS_CHANGE_EVENT));
}

/**
 * Formats all declarative `<time data-news-time datetime="...">`, `[data-news-tz-label]`,
 * and `[data-news-archive-month-link]` elements within `root` into `timeZone`.
 */
export function formatAllLocalTimes(
  root: ParentNode,
  timeZone: string,
  fallbackNotice?: string | null
): void {
  const timeEls = root.querySelectorAll<HTMLElement>("[data-news-time]");
  for (const el of timeEls) {
    const iso = el.getAttribute("datetime") ?? el.dataset.iso ?? "";
    if (!iso) continue;
    const prefix = el.dataset.timePrefix ?? "";
    const formatted = formatDateTimeInTimeZone(iso, timeZone);
    el.textContent = `${prefix}${formatted}`;
    const kind = el.dataset.timeKind ?? "";
    if (kind === "collected") {
      el.title = `原始发布时间未知，显示首次采集时间（${timeZone}）`;
    } else if (kind === "first_seen") {
      el.title = `原始发布时间未知，显示发现时间（${timeZone}）`;
    } else if (kind === "updated") {
      el.title = `最新修订时间（${timeZone}）`;
    } else {
      el.title = `当地时间（${timeZone}）`;
    }
  }

  const tzLabels = root.querySelectorAll<HTMLElement>("[data-news-tz-label]");
  for (const el of tzLabels) {
    el.textContent = timeZone;
  }

  const fallbackEls = root.querySelectorAll<HTMLElement>(
    "[data-news-tz-fallback]"
  );
  for (const el of fallbackEls) {
    if (fallbackNotice) {
      el.textContent = fallbackNotice;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  }

  const archiveLinks = root.querySelectorAll<HTMLAnchorElement>(
    "[data-news-archive-month-link]"
  );
  for (const link of archiveLinks) {
    const iso = link.dataset.effectiveTime ?? "";
    const base = link.dataset.archiveBase ?? "/news/archive/";
    const suffix = link.dataset.linkSuffix ?? " 归档";
    const prefix = link.dataset.linkPrefix ?? "";
    if (!iso) continue;
    const localMonth = getLocalMonthInTimeZone(iso, timeZone);
    if (!localMonth) continue;
    link.href = `${base.replace(/\/?$/, "/")}${localMonth}/`;
    link.textContent = `${prefix}${localMonth}${suffix}`;
  }
}

// Module-level shard cache across client-side navigations
const manifestCache = new Map<string, NewsSearchManifest>();
const shardCache = new Map<string, NewsSearchRecord[]>();

export async function fetchNewsManifest(
  manifestUrl: string,
  forceRefresh = false
): Promise<NewsSearchManifest> {
  if (!forceRefresh && manifestCache.has(manifestUrl)) {
    return manifestCache.get(manifestUrl)!;
  }
  const res = await fetch(manifestUrl);
  if (!res.ok) {
    throw new Error(`加载资讯索引清单失败 (HTTP ${res.status})`);
  }
  const data = (await res.json()) as NewsSearchManifest;
  manifestCache.set(manifestUrl, data);
  return data;
}

export async function fetchNewsShards(
  manifest: NewsSearchManifest,
  indexBaseUrl: string,
  utcMonths: readonly string[]
): Promise<{ records: NewsSearchRecord[]; failedMonths: string[] }> {
  const base = indexBaseUrl.replace(/\/?$/, "/");
  const targetEntries = manifest.months.filter(
    entry => entry.count > 0 && utcMonths.includes(entry.month)
  );

  const failedMonths: string[] = [];
  const chunks = await Promise.all(
    targetEntries.map(async entry => {
      const url = `${base}${entry.file}`;
      if (shardCache.has(url)) {
        return shardCache.get(url)!;
      }
      const res = await fetch(url);
      if (!res.ok) {
        failedMonths.push(entry.month);
        throw new Error(`加载 ${entry.month} 索引分片失败 (HTTP ${res.status})`);
      }
      const recs = (await res.json()) as NewsSearchRecord[];
      shardCache.set(url, recs);
      return recs;
    })
  );

  const merged: NewsSearchRecord[] = [];
  for (const chunk of chunks) {
    merged.push(...chunk);
  }
  return { records: dedupeEventsById(merged), failedMonths };
}

export function isSnapshotStale(
  manifest: NewsSearchManifest,
  visitNowMs: number
): boolean {
  if (!manifest.updated_at) return false;
  const updatedMs = Date.parse(manifest.updated_at);
  if (!Number.isFinite(updatedMs)) return false;
  const thresholdHours = manifest.stale_after_hours ?? 36;
  return visitNowMs - updatedMs > thresholdHours * 3600_000;
}

export function renderNewsCardElement(
  rec: NewsSearchRecord,
  opts: {
    timeZone: string;
    eventBaseUrl: string;
    topicBaseUrl: string;
    compact?: boolean;
    headingTag?: "h2" | "h3";
  }
): HTMLLIElement {
  const {
    timeZone,
    eventBaseUrl,
    topicBaseUrl,
    compact = false,
    headingTag = "h3",
  } = opts;

  const li = document.createElement("li");
  li.className = "list-none";
  li.dataset.newsCard = "";
  li.dataset.id = rec.id;
  li.dataset.section = rec.section;
  li.dataset.issue = rec.issue;
  li.dataset.order = String(rec.order);
  li.dataset.time = String(getEffectiveEventTime(rec).ms);
  li.dataset.tags = rec.tags.join(",");

  const article = document.createElement("article");
  article.className = "surface-card group p-5";

  const meta = document.createElement("div");
  meta.className =
    "text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs";

  const topicLink = document.createElement("a");
  topicLink.href = `${topicBaseUrl.replace(/\/?$/, "/")}${encodeURIComponent(rec.section)}/`;
  topicLink.className =
    "bg-muted text-foreground hover:text-accent rounded px-2 py-0.5 font-medium";
  topicLink.textContent = TOPIC_LABELS[rec.section] ?? rec.section;
  meta.appendChild(topicLink);

  const pubSpan = document.createElement("span");
  pubSpan.className = "break-words";
  pubSpan.textContent = rec.publisher;
  meta.appendChild(pubSpan);

  const sep1 = document.createElement("span");
  sep1.setAttribute("aria-hidden", "true");
  sep1.className = "text-border";
  sep1.textContent = "/";
  meta.appendChild(sep1);

  const timeEl = document.createElement("time");
  timeEl.setAttribute("datetime", rec.display_time);
  timeEl.className = "font-mono tabular-nums";
  const formattedDisplay = formatDateTimeInTimeZone(rec.display_time, timeZone);
  if (rec.display_time_kind === "collected") {
    timeEl.textContent = `采集于 ${formattedDisplay}`;
    timeEl.title = `原始发布时间未知，显示首次采集时间（${timeZone}）`;
  } else if (rec.display_time_kind === "first_seen") {
    timeEl.textContent = `发现于 ${formattedDisplay}`;
    timeEl.title = `原始发布时间未知，显示发现时间（${timeZone}）`;
  } else {
    timeEl.textContent = formattedDisplay;
    timeEl.title = `主来源发布时间（${timeZone}）`;
  }
  meta.appendChild(timeEl);

  const showUpdated =
    (rec.revision_count ?? 1) > 1 || rec.updated_at !== rec.display_time;
  if (showUpdated) {
    const sep2 = document.createElement("span");
    sep2.setAttribute("aria-hidden", "true");
    sep2.className = "text-border";
    sep2.textContent = "/";
    meta.appendChild(sep2);

    const updEl = document.createElement("time");
    updEl.setAttribute("datetime", rec.updated_at);
    updEl.className = "font-mono tabular-nums";
    updEl.textContent = `更新于 ${formatDateTimeInTimeZone(rec.updated_at, timeZone)}`;
    updEl.title = `最新修订时间（${timeZone}）`;
    meta.appendChild(updEl);
  }

  article.appendChild(meta);

  const heading = document.createElement(headingTag);
  heading.className =
    "mt-2.5 text-base font-semibold tracking-tight break-words sm:text-lg";
  const link = document.createElement("a");
  link.href = `${eventBaseUrl.replace(/\/?$/, "/")}${encodeURIComponent(rec.id)}/`;
  link.className =
    "text-foreground group-hover:text-accent block transition-colors duration-200";
  link.textContent = rec.title;
  heading.appendChild(link);
  article.appendChild(heading);

  if (!compact) {
    const summary = document.createElement("p");
    summary.className =
      "text-muted-foreground mt-2 text-sm leading-relaxed break-words";
    summary.textContent = rec.summary;
    article.appendChild(summary);
  }

  const footer = document.createElement("div");
  footer.className = "mt-3 flex flex-wrap items-center justify-between gap-2";

  const tagUl = document.createElement("ul");
  tagUl.className = "flex flex-wrap gap-1.5";
  tagUl.setAttribute("aria-label", "标签");
  for (const tag of rec.tags) {
    const tagLi = document.createElement("li");
    tagLi.className =
      "bg-muted text-muted-foreground rounded px-2 py-0.5 text-xs";
    tagLi.textContent = `#${tag}`;
    tagUl.appendChild(tagLi);
  }
  footer.appendChild(tagUl);

  if (rec.ai_assisted !== false) {
    const aiBadge = document.createElement("span");
    aiBadge.className = "text-muted-foreground font-mono text-[11px]";
    aiBadge.title = "经审核并由 AI 辅助整理摘要";
    aiBadge.textContent = "AI 辅助";
    footer.appendChild(aiBadge);
  }

  article.appendChild(footer);
  li.appendChild(article);
  return li;
}

/**
 * Schedules auto-recomputation on:
 * - Next local window boundary crossing (when not on a fixed `?now=` clock)
 * - Tab returning from background (`visibilitychange`)
 * - User timezone / view-mode change (`PREFS_CHANGE_EVENT`)
 * Automatically disposes timers & listeners on `astro:before-swap`.
 */
export function attachNewsLifecycle(opts: {
  onRecompute: () => void | Promise<void>;
  getNextBoundaryMs?: () => number | null;
}): () => void {
  let timerId: number | null = null;
  let disposed = false;

  const clearTimer = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const scheduleBoundary = () => {
    clearTimer();
    if (disposed || !opts.getNextBoundaryMs) return;
    const nextMs = opts.getNextBoundaryMs();
    if (nextMs === null || !Number.isFinite(nextMs)) return;
    const delay = Math.max(1000, nextMs - Date.now() + 250);
    // setTimeout max 32-bit signed int
    const clampedDelay = Math.min(delay, 2_147_483_647);
    timerId = window.setTimeout(() => {
      if (disposed) return;
      void Promise.resolve(opts.onRecompute()).finally(() => {
        scheduleBoundary();
      });
    }, clampedDelay);
  };

  const handleVisibility = () => {
    if (disposed || document.visibilityState !== "visible") return;
    void Promise.resolve(opts.onRecompute()).finally(() => {
      scheduleBoundary();
    });
  };

  const handlePrefsChange = () => {
    if (disposed) return;
    void Promise.resolve(opts.onRecompute()).finally(() => {
      scheduleBoundary();
    });
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearTimer();
    document.removeEventListener("visibilitychange", handleVisibility);
    window.removeEventListener(PREFS_CHANGE_EVENT, handlePrefsChange);
    document.removeEventListener("astro:before-swap", dispose);
  };

  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener(PREFS_CHANGE_EVENT, handlePrefsChange);
  document.addEventListener("astro:before-swap", dispose);

  // Schedule initial boundary after first run
  scheduleBoundary();
  return dispose;
}
