import type { NewsSearchRecord } from "./news.ts";
import type { NewsTopicKey } from "./newsSchema.ts";
import {
  dedupeEventsById,
  getEffectiveEventTime,
  getLocalDateInTimeZone,
  getUtcMonthsForLocalRange,
} from "./newsTime.ts";

export type NewsSortMode = "importance" | "time";

export interface NewsSearchQuery {
  q?: string;
  section?: NewsTopicKey | "";
  tag?: string;
  from?: string;
  to?: string;
  sort?: NewsSortMode;
  timeZone?: string;
  visitNowMs?: number;
}

/**
 * Normalize query/text for Chinese substring + English ASCII case-insensitive matching
 * while preserving punctuation such as version numbers ("1.2.3").
 */
export function normalizeSearchText(input: string): string {
  return input.trim().replace(/[A-Z]+/g, ch => ch.toLowerCase());
}

export function getRecordLocalDate(
  record: NewsSearchRecord,
  timeZone?: string
): string {
  if (timeZone) {
    const eff = getEffectiveEventTime(record);
    const localDate = getLocalDateInTimeZone(eff.ms, timeZone);
    if (localDate) return localDate;
  }
  return record.issue;
}

export function matchesNewsQuery(
  record: NewsSearchRecord,
  query: NewsSearchQuery
): boolean {
  if (query.visitNowMs !== undefined) {
    const eff = getEffectiveEventTime(record);
    if (eff.ms > query.visitNowMs) {
      return false;
    }
  }

  if (query.section && record.section !== query.section) {
    return false;
  }

  if (query.tag) {
    const targetTag = normalizeSearchText(query.tag);
    const hasTag = record.tags.some(t => normalizeSearchText(t) === targetTag);
    if (!hasTag) return false;
  }

  if (query.from || query.to) {
    const dateKey = getRecordLocalDate(record, query.timeZone);
    if (query.from && dateKey < query.from) {
      return false;
    }
    if (query.to && dateKey > query.to) {
      return false;
    }
  }

  if (query.q && query.q.trim().length > 0) {
    const needle = normalizeSearchText(query.q);
    const haystack = [
      record.title,
      record.summary,
      record.publisher,
      ...record.tags,
    ]
      .map(normalizeSearchText)
      .join("\n");
    if (!haystack.includes(needle)) {
      return false;
    }
  }

  return true;
}

export function filterAndSortNewsRecords(
  records: NewsSearchRecord[],
  query: NewsSearchQuery
): NewsSearchRecord[] {
  const sortMode: NewsSortMode = query.sort === "time" ? "time" : "importance";
  const unique = dedupeEventsById(records);
  const matched = unique.filter(rec => matchesNewsQuery(rec, query));

  return matched.sort((a, b) => {
    if (sortMode === "time") {
      const timeDiff =
        getEffectiveEventTime(b).ms - getEffectiveEventTime(a).ms;
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    }

    // Importance sort:
    // If timeZone is set, sort by local date desc -> order asc -> id asc;
    // otherwise issue desc -> order asc -> id asc.
    const dateA = getRecordLocalDate(a, query.timeZone);
    const dateB = getRecordLocalDate(b, query.timeZone);
    const dateDiff = dateB.localeCompare(dateA);
    if (dateDiff !== 0) return dateDiff;
    if (a.order !== b.order) return a.order - b.order;
    return a.id.localeCompare(b.id);
  });
}

export function selectInitialMonths(
  monthsDesc: Array<{ month: string; count: number }>,
  from?: string,
  to?: string
): string[] {
  const nonEmpty = monthsDesc.filter(m => m.count > 0);
  if (nonEmpty.length === 0) return [];

  if (from || to) {
    const fromMonth = from ? from.slice(0, 7) : null;
    const toMonth = to ? to.slice(0, 7) : null;
    return nonEmpty
      .filter(m => {
        if (fromMonth && m.month < fromMonth) return false;
        if (toMonth && m.month > toMonth) return false;
        return true;
      })
      .map(m => m.month);
  }

  return [nonEmpty[0].month];
}

/**
 * Selects all available UTC month shards covering the visitor's local date range
 * `[from, to]` in `timeZone`, including adjacent boundary shards (e.g., Dec 31 / Jan 1).
 * When no `from`/`to` is provided, loads the latest two non-empty UTC shards so recent
 * cross-month / cross-year events are immediately visible.
 */
export function selectMonthsForTimeZone(
  monthsDesc: Array<{ month: string; count: number }>,
  timeZone: string,
  from?: string,
  to?: string
): string[] {
  const nonEmpty = monthsDesc.filter(m => m.count > 0);
  if (nonEmpty.length === 0) return [];

  if (from && to) {
    const needed = new Set(getUtcMonthsForLocalRange(from, to, timeZone));
    if (needed.size > 0) {
      return nonEmpty.filter(m => needed.has(m.month)).map(m => m.month);
    }
  } else if (from) {
    const earliest = getUtcMonthsForLocalRange(from, from, timeZone)[0] ?? from.slice(0, 7);
    return nonEmpty.filter(m => m.month >= earliest).map(m => m.month);
  } else if (to) {
    const utcList = getUtcMonthsForLocalRange(to, to, timeZone);
    const latest = utcList[utcList.length - 1] ?? to.slice(0, 7);
    return nonEmpty.filter(m => m.month <= latest).map(m => m.month);
  }

  // Default initial load: top 2 non-empty shards so cross-month boundaries are covered
  return nonEmpty.slice(0, 2).map(m => m.month);
}
