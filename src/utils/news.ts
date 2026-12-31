import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  NEWS_PROFILES,
  NEWS_SECTIONS,
  parseNewsSnapshot,
  type NewsCoverage,
  type NewsEvent,
  type NewsIssue,
  type NewsProfile,
  type NewsRevision,
  type NewsSection,
  type NewsSnapshot,
  type NewsSnapshotV1,
  type NewsSnapshotV2,
  type NewsTopicKey,
} from "./newsSchema.ts";

export const SHANGHAI_TZ = "Asia/Shanghai";

export const NEWS_SECTION_META: Record<
  NewsSection,
  { label: string; description: string }
> = {
  ai: {
    label: "AI 行业",
    description: "模型发布、工程实践与行业关键动向。",
  },
  tech: {
    label: "关注技术",
    description: "移动开发、前端工程、开发工具与基础架构更新。",
  },
  guide: {
    label: "教程与服务",
    description: "实用教程、文档指南与开发者服务变更。",
  },
};

export const NEWS_PROFILE_META: Record<
  NewsProfile,
  { label: string; description: string }
> = {
  "ai-creator": {
    label: "AI 创作者",
    description: "AI 模型发布、创作者工具与一线实践动向。",
  },
  "tech-news": {
    label: "科技新闻",
    description: "软件工程、开发生态、硬件与行业重要新闻。",
  },
  "tech-blog": {
    label: "技术博客",
    description: "深度工程文章、架构实践与技术复盘。",
  },
  "finance-news": {
    label: "财经新闻",
    description: "宏观政策、资本市场与科技财经动态。",
  },
};

export const NEWS_TOPIC_META: Record<
  NewsTopicKey,
  { label: string; description: string }
> = {
  ...NEWS_SECTION_META,
  ...NEWS_PROFILE_META,
};

export const NEWS_COVERAGE_META: Record<
  NewsCoverage,
  { label: string; hint: string }
> = {
  complete: {
    label: "覆盖完整",
    hint: "本期公开来源覆盖完整。",
  },
  partial: {
    label: "部分覆盖",
    hint: "本期部分来源存在延迟或暂不可达，可能存在内容缺口。",
  },
  unknown: {
    label: "覆盖未知",
    hint: "本期来源覆盖状态暂不可确认，请留意可能存在遗漏。",
  },
};

export type DisplayTimeKind = "published" | "first_seen" | "collected";

export interface HydratedNewsEvent {
  id: string;
  schemaVersion: 1 | 2;
  section: NewsTopicKey;
  profile: NewsProfile | null;
  tags: string[];
  issueDate: string;
  issueOrder: number;
  month: string;
  firstSeenAt: string;
  collectedAt: string | null;
  publishedAt: string | null;
  displayTime: string;
  displayTimeKind: DisplayTimeKind;
  aiAssisted: boolean;
  latest: NewsRevision;
  revisions: NewsRevision[];
}

export interface NewsSearchRecord {
  id: string;
  issue: string;
  section: NewsTopicKey;
  tags: string[];
  title: string;
  summary: string;
  publisher: string;
  display_time: string;
  display_time_kind: DisplayTimeKind;
  published_at?: string | null;
  collected_at?: string | null;
  updated_at: string;
  revision_count?: number;
  ai_assisted?: boolean;
  order: number;
}

export interface NewsMonthIndexFile {
  month: string;
  count: number;
  hash: string;
  file: string;
  records: NewsSearchRecord[];
}

export interface NewsSearchManifest {
  version: 1 | 2;
  enabled?: boolean;
  updated_at: string | null;
  coverage?: NewsCoverage | null;
  stale_after_hours?: number;
  months: Array<{
    month: string;
    count: number;
    hash: string;
    file: string;
  }>;
}

export interface NewsStore {
  enabled: boolean;
  schemaVersion: 1 | 2 | null;
  coverage: NewsCoverage | null;
  activeTopics: readonly NewsTopicKey[];
  updatedAt: string | null;
  currentIssueDate: string | null;
  currentIssue: NewsIssue | null;
  issues: NewsIssue[];
  events: HydratedNewsEvent[];
  eventById: Map<string, HydratedNewsEvent>;
  featuredEvents: HydratedNewsEvent[];
  progressEvents: HydratedNewsEvent[];
  months: string[];
  archiveMonths: string[];
  issuesByMonth: Map<string, NewsIssue[]>;
  eventsByMonth: Map<string, HydratedNewsEvent[]>;
  monthIndexes: NewsMonthIndexFile[];
  manifest: NewsSearchManifest;
}

const shanghaiDateTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: SHANGHAI_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatShanghaiDateTime(utcIso: string): string {
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return utcIso;
  const parts = shanghaiDateTimeFormatter.formatToParts(dt);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

export function formatShanghaiDate(utcIso: string): string {
  return formatShanghaiDateTime(utcIso).slice(0, 10);
}

function buildMonthIndexes(
  months: string[],
  events: HydratedNewsEvent[]
): NewsMonthIndexFile[] {
  const monthIndexes: NewsMonthIndexFile[] = [];
  for (const month of months) {
    const monthEvents = events.filter(evt => evt.month === month);
    const records: NewsSearchRecord[] = monthEvents.map(evt => ({
      id: evt.id,
      issue: evt.issueDate,
      section: evt.section,
      tags: evt.tags,
      title: evt.latest.title,
      summary: evt.latest.summary,
      publisher: evt.latest.primary.publisher,
      display_time: evt.displayTime,
      display_time_kind: evt.displayTimeKind,
      published_at: evt.publishedAt,
      collected_at: evt.collectedAt,
      updated_at: evt.latest.updated_at,
      revision_count: evt.revisions.length,
      ai_assisted: evt.aiAssisted,
      order: evt.issueOrder,
    }));

    const payload = JSON.stringify(records);
    const hash = crypto
      .createHash("sha256")
      .update(payload)
      .digest("hex")
      .slice(0, 8);
    const file = `${month}.${hash}.json`;

    monthIndexes.push({
      month,
      count: records.length,
      hash,
      file,
      records,
    });
  }
  return monthIndexes;
}

function buildNewsStoreFromV2(
  snapshot: NewsSnapshotV2,
  enabled: boolean
): NewsStore {
  const events: HydratedNewsEvent[] = [];
  const eventById = new Map<string, HydratedNewsEvent>();
  const eventsByMonth = new Map<string, HydratedNewsEvent[]>();

  snapshot.events.forEach((raw, idx) => {
    const latest = raw.revisions[raw.revisions.length - 1];
    const displayTime = raw.published_at ?? raw.collected_at;
    const utcDate = displayTime.slice(0, 10);
    const month = displayTime.slice(0, 7);
    const hydrated: HydratedNewsEvent = {
      id: raw.id,
      schemaVersion: 2,
      section: raw.profile,
      profile: raw.profile,
      tags: raw.tags,
      issueDate: utcDate,
      issueOrder: idx,
      month,
      firstSeenAt: raw.collected_at,
      collectedAt: raw.collected_at,
      publishedAt: raw.published_at,
      displayTime,
      displayTimeKind: raw.published_at ? "published" : "collected",
      aiAssisted: raw.ai_assisted,
      latest,
      revisions: raw.revisions,
    };
    events.push(hydrated);
    eventById.set(hydrated.id, hydrated);

    const monthList = eventsByMonth.get(month) ?? [];
    monthList.push(hydrated);
    eventsByMonth.set(month, monthList);
  });

  const featuredEvents = events.slice(0, 3);
  const progressEvents = events.slice(3);

  const months = Array.from(eventsByMonth.keys()).sort((a, b) =>
    b.localeCompare(a)
  );

  // Include any local-timezone boundary month reachable within ±14h of an event's effective time
  // so static /news/archive/[month] routes exist for cross-month/cross-year events (e.g. 2026-12-31T16:05Z -> 2027-01 in Shanghai).
  const archiveMonthSet = new Set<string>(months);
  const fourteenHoursMs = 14 * 3600_000;
  for (const evt of events) {
    const ms = Date.parse(evt.displayTime);
    if (!Number.isFinite(ms)) continue;
    for (const shifted of [ms - fourteenHoursMs, ms + fourteenHoursMs]) {
      const dt = new Date(shifted);
      const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      archiveMonthSet.add(ym);
    }
  }
  const archiveMonths = Array.from(archiveMonthSet).sort((a, b) =>
    b.localeCompare(a)
  );

  const monthIndexes = buildMonthIndexes(months, events);
  const manifest: NewsSearchManifest = {
    version: 2,
    enabled,
    updated_at: snapshot.updated_at,
    coverage: snapshot.coverage,
    stale_after_hours: 36,
    months: monthIndexes.map(({ month, count, hash, file }) => ({
      month,
      count,
      hash,
      file,
    })),
  };

  return {
    enabled,
    schemaVersion: 2,
    coverage: snapshot.coverage,
    activeTopics: NEWS_PROFILES,
    updatedAt: snapshot.updated_at,
    currentIssueDate: null,
    currentIssue: null,
    issues: [],
    events,
    eventById,
    featuredEvents,
    progressEvents,
    months,
    archiveMonths,
    issuesByMonth: new Map(),
    eventsByMonth,
    monthIndexes,
    manifest,
  };
}

export function buildNewsStoreFromSnapshot(
  snapshot: NewsSnapshot | null,
  enabled: boolean
): NewsStore {
  if (!snapshot) {
    return {
      enabled,
      schemaVersion: null,
      coverage: null,
      activeTopics: NEWS_PROFILES,
      updatedAt: null,
      currentIssueDate: null,
      currentIssue: null,
      issues: [],
      events: [],
      eventById: new Map(),
      featuredEvents: [],
      progressEvents: [],
      months: [],
      archiveMonths: [],
      issuesByMonth: new Map(),
      eventsByMonth: new Map(),
      monthIndexes: [],
      manifest: {
        version: 2,
        enabled,
        updated_at: null,
        coverage: null,
        stale_after_hours: 36,
        months: [],
      },
    };
  }

  if (snapshot.version === 2) {
    return buildNewsStoreFromV2(snapshot, enabled);
  }

  return buildNewsStoreFromV1(snapshot, enabled);
}

function buildNewsStoreFromV1(
  snapshot: NewsSnapshotV1,
  enabled: boolean
): NewsStore {
  const rawEventById = new Map<string, NewsEvent>(
    snapshot.events.map(evt => [evt.id, evt])
  );

  const events: HydratedNewsEvent[] = [];
  const eventById = new Map<string, HydratedNewsEvent>();
  const issuesByMonth = new Map<string, NewsIssue[]>();
  const eventsByMonth = new Map<string, HydratedNewsEvent[]>();

  for (const issue of snapshot.issues) {
    const month = issue.date.slice(0, 7);
    const monthIssues = issuesByMonth.get(month) ?? [];
    monthIssues.push(issue);
    issuesByMonth.set(month, monthIssues);

    issue.ordered_ids.forEach((id, idx) => {
      const raw = rawEventById.get(id);
      if (!raw) return;
      const latest = raw.revisions[raw.revisions.length - 1];
      const hydrated: HydratedNewsEvent = {
        id: raw.id,
        schemaVersion: 1,
        section: raw.section,
        profile: null,
        tags: raw.tags,
        issueDate: issue.date,
        issueOrder: idx,
        month,
        firstSeenAt: raw.first_seen_at,
        collectedAt: null,
        publishedAt: raw.published_at,
        displayTime: raw.published_at ?? raw.first_seen_at,
        displayTimeKind: raw.published_at ? "published" : "first_seen",
        aiAssisted: raw.ai_assisted,
        latest,
        revisions: raw.revisions,
      };
      events.push(hydrated);
      eventById.set(hydrated.id, hydrated);

      const monthEvents = eventsByMonth.get(month) ?? [];
      monthEvents.push(hydrated);
      eventsByMonth.set(month, monthEvents);
    });
  }

  const currentIssueDate =
    snapshot.current_issue && snapshot.current_issue.length > 0
      ? snapshot.current_issue
      : null;
  const currentIssue =
    currentIssueDate !== null
      ? (snapshot.issues.find(i => i.date === currentIssueDate) ?? null)
      : null;

  const currentIssueEvents = currentIssue
    ? currentIssue.ordered_ids
        .map(id => eventById.get(id))
        .filter((e): e is HydratedNewsEvent => Boolean(e))
    : [];

  // Featured: top 3 ordered items of current issue
  const featuredEvents = currentIssueEvents.slice(0, 3);
  const featuredIds = new Set(featuredEvents.map(e => e.id));

  // Progress: remaining current-issue items + older events with a substantive
  // revision approved within the last 24 hours relative to snapshot.updated_at,
  // deduplicated by event id.
  const snapshotUpdatedMs = Date.parse(snapshot.updated_at);
  const windowMs = 24 * 60 * 60 * 1000;

  const progressEvents: HydratedNewsEvent[] = [];
  const seenProgressIds = new Set<string>(featuredIds);

  for (const evt of currentIssueEvents.slice(3)) {
    if (!seenProgressIds.has(evt.id)) {
      seenProgressIds.add(evt.id);
      progressEvents.push(evt);
    }
  }

  const recentRevisedOldEvents = events
    .filter(evt => {
      if (seenProgressIds.has(evt.id)) return false;
      if (evt.issueDate === currentIssueDate) return false;
      if (evt.revisions.length < 2) return false;
      const revMs = Date.parse(evt.latest.updated_at);
      return (
        Number.isFinite(revMs) &&
        revMs <= snapshotUpdatedMs &&
        snapshotUpdatedMs - revMs <= windowMs
      );
    })
    .sort((a, b) => {
      const timeDiff =
        Date.parse(b.latest.updated_at) - Date.parse(a.latest.updated_at);
      return timeDiff !== 0 ? timeDiff : a.id.localeCompare(b.id);
    });

  for (const evt of recentRevisedOldEvents) {
    seenProgressIds.add(evt.id);
    progressEvents.push(evt);
  }

  // Monthly search index projections (sorted descending by month)
  const months = Array.from(issuesByMonth.keys()).sort((a, b) =>
    b.localeCompare(a)
  );

  const monthIndexes = buildMonthIndexes(months, events);

  const manifest: NewsSearchManifest = {
    version: 1,
    enabled,
    updated_at: snapshot.updated_at,
    coverage: currentIssue?.coverage ?? null,
    stale_after_hours: 36,
    months: monthIndexes.map(({ month, count, hash, file }) => ({
      month,
      count,
      hash,
      file,
    })),
  };

  return {
    enabled,
    schemaVersion: 1,
    coverage: currentIssue?.coverage ?? null,
    activeTopics: NEWS_SECTIONS,
    updatedAt: snapshot.updated_at,
    currentIssueDate,
    currentIssue,
    issues: snapshot.issues,
    events,
    eventById,
    featuredEvents,
    progressEvents,
    months,
    archiveMonths: months,
    issuesByMonth,
    eventsByMonth,
    monthIndexes,
    manifest,
  };
}

export function expandHomePath(inputPath: string): string {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function readEnvVar(
  key: "NEWS_ENABLED" | "NEWS_SNAPSHOT_PATH"
): string | undefined {
  const fromProcess = process.env[key];
  if (fromProcess !== undefined) return fromProcess;
  const metaEnv = (
    import.meta as unknown as {
      env?: Record<string, string | boolean | undefined>;
    }
  ).env;
  const fromMeta = metaEnv?.[key];
  if (fromMeta === undefined) return undefined;
  return String(fromMeta);
}

let cachedKey: string | null = null;
let cachedStore: NewsStore | null = null;

export function getNewsStore(): NewsStore {
  const newsEnabledEnv = readEnvVar("NEWS_ENABLED")?.trim().toLowerCase();
  const snapshotPathEnv = readEnvVar("NEWS_SNAPSHOT_PATH")?.trim();
  const baseCacheKey = `${newsEnabledEnv ?? ""}|${snapshotPathEnv ?? ""}`;

  // Explicit opt-out for standalone personal-site development
  if (newsEnabledEnv === "false" || newsEnabledEnv === "0") {
    if (cachedStore && cachedKey === baseCacheKey) {
      return cachedStore;
    }
    cachedKey = baseCacheKey;
    cachedStore = buildNewsStoreFromSnapshot(null, false);
    return cachedStore;
  }

  if (
    (newsEnabledEnv === "true" || newsEnabledEnv === "1") &&
    !snapshotPathEnv
  ) {
    throw new Error(
      "[monicasite/news] NEWS_ENABLED is true but NEWS_SNAPSHOT_PATH is not set"
    );
  }

  // News build mode: NEWS_SNAPSHOT_PATH must exist and pass strict Zod validation.
  // Include file mtimeMs & size in cacheKey so dev mode reloads updated snapshots automatically.
  if (snapshotPathEnv) {
    const expanded = expandHomePath(snapshotPathEnv);
    const resolvedPath = path.isAbsolute(expanded)
      ? expanded
      : path.resolve(process.cwd(), expanded);

    if (!fs.existsSync(resolvedPath)) {
      throw new Error(
        `[monicasite/news] NEWS_SNAPSHOT_PATH not found: ${resolvedPath}`
      );
    }

    const stat = fs.statSync(resolvedPath);
    const fileCacheKey = `${baseCacheKey}|${resolvedPath}|${stat.mtimeMs}:${stat.size}`;
    if (cachedStore && cachedKey === fileCacheKey) {
      return cachedStore;
    }

    let rawJson: unknown;
    try {
      const content = fs.readFileSync(resolvedPath, "utf8");
      rawJson = JSON.parse(content);
    } catch (err) {
      throw new Error(
        `[monicasite/news] Failed to read/parse JSON at ${resolvedPath}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }

    const parsed = parseNewsSnapshot(rawJson);
    cachedKey = fileCacheKey;
    cachedStore = buildNewsStoreFromSnapshot(parsed, true);
    return cachedStore;
  }

  // Default standalone mode when NEWS_SNAPSHOT_PATH is not provided:
  // never publish offline test fixtures by accident.
  if (cachedStore && cachedKey === baseCacheKey) {
    return cachedStore;
  }
  cachedKey = baseCacheKey;
  cachedStore = buildNewsStoreFromSnapshot(null, false);
  return cachedStore;
}
