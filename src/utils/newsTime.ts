export type DisplayTimeKind = "published" | "first_seen" | "collected";

export interface TimeWindowConfig {
  id: string;
  label: string;
  start: string; // "HH:mm", 00:00..23:59
  end: string; // "HH:mm", 00:00..24:00 (24:00 = next day 00:00)
}

export interface NormalizedTimeWindow {
  id: string;
  label: string;
  start: string;
  end: string;
  startMinutes: number; // 0..1439
  endMinutes: number; // 1..1440 (or < startMinutes when cross-midnight)
  crossMidnight: boolean;
}

export type WindowValidationResult =
  | { ok: true; windows: NormalizedTimeWindow[] }
  | { ok: false; error: string };

export interface ResolvedTimeWindow {
  window: NormalizedTimeWindow;
  timeZone: string;
  localDate: string; // YYYY-MM-DD of visitNow in timeZone
  startUtcMs: number;
  endUtcMs: number;
  startLocalLabel: string; // YYYY-MM-DD HH:mm
  endLocalLabel: string; // YYYY-MM-DD HH:mm
}

export interface ResolvedReaderTimezone {
  timeZone: string;
  source: "explicit" | "browser" | "utc-fallback";
  fallbackNotice: string | null;
  invalidInput: string | null;
}

export interface TimeAwareEvent {
  id: string;
  published_at?: string | null;
  collected_at?: string | null;
  display_time: string;
  display_time_kind: DisplayTimeKind;
  updated_at: string;
  revision_count?: number;
}

export interface EffectiveEventTime {
  iso: string;
  ms: number;
  kind: DisplayTimeKind;
}

export interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export const DEFAULT_TIME_WINDOWS: readonly TimeWindowConfig[] = [
  { id: "morning", label: "早间", start: "00:00", end: "12:00" },
  { id: "afternoon", label: "午间", start: "12:00", end: "18:00" },
  { id: "evening", label: "晚间", start: "18:00", end: "24:00" },
];

export const PRESET_TIME_ZONES: ReadonlyArray<{ value: string; label: string }> =
  [
    { value: "", label: "跟随浏览器" },
    { value: "Asia/Shanghai", label: "Asia/Shanghai（上海）" },
    { value: "America/New_York", label: "America/New_York（纽约）" },
    { value: "America/Los_Angeles", label: "America/Los_Angeles（洛杉矶）" },
    { value: "Europe/London", label: "Europe/London（伦敦）" },
    { value: "Asia/Tokyo", label: "Asia/Tokyo（东京）" },
    { value: "UTC", label: "UTC" },
  ];

const HHMM_RE = /^(\d{2}):(\d{2})$/;
const RAW_OFFSET_RE = /^[+-]\d/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function isValidIanaTimeZone(tz: string | null | undefined): boolean {
  if (!tz || typeof tz !== "string") return false;
  const trimmed = tz.trim();
  if (!trimmed || RAW_OFFSET_RE.test(trimmed)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function resolveReaderTimezone(opts: {
  explicitTimeZone?: string | null;
  browserTimeZone?: string | null;
}): ResolvedReaderTimezone {
  const explicitRaw = opts.explicitTimeZone?.trim() ?? "";
  if (explicitRaw.length > 0) {
    if (isValidIanaTimeZone(explicitRaw)) {
      return {
        timeZone: explicitRaw,
        source: "explicit",
        fallbackNotice: null,
        invalidInput: null,
      };
    }
    return {
      timeZone: "UTC",
      source: "utc-fallback",
      fallbackNotice: `无法识别时区「${explicitRaw}」，已回退为 UTC 显示。`,
      invalidInput: explicitRaw,
    };
  }

  const browserRaw = opts.browserTimeZone?.trim() ?? "";
  if (browserRaw.length > 0 && isValidIanaTimeZone(browserRaw)) {
    return {
      timeZone: browserRaw,
      source: "browser",
      fallbackNotice: null,
      invalidInput: null,
    };
  }

  return {
    timeZone: "UTC",
    source: "utc-fallback",
    fallbackNotice: browserRaw
      ? `无法识别浏览器时区「${browserRaw}」，已回退为 UTC 显示。`
      : "未检测到有效浏览器时区，已回退为 UTC 显示。",
    invalidInput: browserRaw || null,
  };
}

export function getLocalDateTimeParts(
  utcMs: number,
  timeZone: string
): LocalDateTimeParts {
  const fmt = getPartsFormatter(timeZone);
  const parts = fmt.formatToParts(new Date(utcMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value);
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
  }
  // Guard against any legacy locale returning 24 for midnight
  if (hour === 24) hour = 0;
  return { year, month, day, hour, minute, second };
}

export function formatDateTimeInTimeZone(
  utcIsoOrMs: string | number,
  timeZone: string
): string {
  const ms =
    typeof utcIsoOrMs === "number" ? utcIsoOrMs : Date.parse(utcIsoOrMs);
  if (!Number.isFinite(ms)) return String(utcIsoOrMs);
  const p = getLocalDateTimeParts(ms, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function getLocalDateInTimeZone(
  utcIsoOrMs: string | number,
  timeZone: string
): string {
  const ms =
    typeof utcIsoOrMs === "number" ? utcIsoOrMs : Date.parse(utcIsoOrMs);
  if (!Number.isFinite(ms)) return "";
  const p = getLocalDateTimeParts(ms, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function getLocalMonthInTimeZone(
  utcIsoOrMs: string | number,
  timeZone: string
): string {
  const ms =
    typeof utcIsoOrMs === "number" ? utcIsoOrMs : Date.parse(utcIsoOrMs);
  if (!Number.isFinite(ms)) return "";
  const p = getLocalDateTimeParts(ms, timeZone);
  return `${p.year}-${pad2(p.month)}`;
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number
): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    day: dt.getUTCDate(),
  };
}

function wallMsOfUtc(utcMs: number, timeZone: string): number {
  const p = getLocalDateTimeParts(utcMs, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/**
 * Converts a local wall-clock timestamp in an IANA timezone to UTC milliseconds.
 * - `24:00` is treated as next calendar day `00:00`.
 * - DST fall-back repeated time (fold) deterministically selects the FIRST occurrence.
 * - DST spring-forward skipped time (gap) rolls forward to the FIRST valid instant after the gap.
 */
export function localWallTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  let y = year;
  let m = month;
  let d = day;
  let h = hour;
  let min = minute;

  if (h === 24 && min === 0) {
    const next = addCalendarDays(y, m, d, 1);
    y = next.year;
    m = next.month;
    d = next.day;
    h = 0;
    min = 0;
  }

  const targetWallMs = Date.UTC(y, m - 1, d, h, min, 0);
  const offsetAt = (u: number) => wallMsOfUtc(u, timeZone) - u;

  // Initial rough UTC estimate (within ~2h of truth even across any offset/DST shift)
  const roughUtc = targetWallMs - offsetAt(targetWallMs);
  const threeHours = 3 * 3600_000;

  // Sample offsets before, at, and after roughUtc; sort descending so larger offset
  // (earlier UTC instant = FIRST occurrence in a DST fold) is tested first.
  const offsets = Array.from(
    new Set([
      offsetAt(roughUtc - threeHours),
      offsetAt(roughUtc),
      offsetAt(roughUtc + threeHours),
    ])
  ).sort((a, b) => b - a);

  for (const off of offsets) {
    const cand = targetWallMs - off;
    if (wallMsOfUtc(cand, timeZone) === targetWallMs) {
      return cand;
    }
  }

  // No exact match => DST spring-forward gap.
  // Find the smallest UTC instant (at 1-second resolution) whose local wall clock >= targetWallMs.
  let lo = roughUtc - threeHours;
  let hi = roughUtc + threeHours;
  // Align to whole seconds
  lo = Math.floor(lo / 1000) * 1000;
  hi = Math.ceil(hi / 1000) * 1000;

  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2000) * 1000;
    if (wallMsOfUtc(mid, timeZone) >= targetWallMs) {
      hi = mid;
    } else {
      lo = mid + 1000;
    }
  }
  return lo;
}

function parseHHMM(
  raw: string,
  allow24: boolean
): { minutes: number } | { error: string } {
  const m = HHMM_RE.exec(raw.trim());
  if (!m) {
    return { error: `时间格式必须为 HH:mm（收到 "${raw}"）` };
  }
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh === 24 && mm === 0) {
    if (!allow24) {
      return { error: `24:00 仅允许作为窗口终点，不能作为起点` };
    }
    return { minutes: 1440 };
  }
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { error: `非法时分值 "${raw}"` };
  }
  return { minutes: hh * 60 + mm };
}

export function validateTimeWindows(
  windows: readonly TimeWindowConfig[]
): WindowValidationResult {
  if (!Array.isArray(windows) || windows.length === 0) {
    return { ok: false, error: "时间窗口配置不能为空" };
  }

  const normalized: NormalizedTimeWindow[] = [];
  const seenIds = new Set<string>();
  const owner = new Array<number>(1440).fill(-1);

  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    const id = w.id?.trim();
    const label = w.label?.trim();
    if (!id) {
      return { ok: false, error: `第 ${i + 1} 个窗口缺少 id` };
    }
    if (!label) {
      return { ok: false, error: `窗口 "${id}" 缺少显示名称 label` };
    }
    if (seenIds.has(id)) {
      return { ok: false, error: `存在重复窗口 id "${id}"` };
    }
    seenIds.add(id);

    const parsedStart = parseHHMM(w.start, false);
    if ("error" in parsedStart) {
      return {
        ok: false,
        error: `窗口 "${id}" 起点无效：${parsedStart.error}`,
      };
    }

    const parsedEnd = parseHHMM(w.end, true);
    if ("error" in parsedEnd) {
      return {
        ok: false,
        error: `窗口 "${id}" 终点无效：${parsedEnd.error}`,
      };
    }

    const startMin = parsedStart.minutes;
    let endMin = parsedEnd.minutes;
    // If start > 0 and end is "00:00", treat end as 24:00 (next-day 00:00)
    if (startMin > 0 && endMin === 0) {
      endMin = 1440;
    }

    if (startMin === endMin) {
      return {
        ok: false,
        error: `窗口 "${id}" 起点与终点相同（${w.start}），长度不能为 0`,
      };
    }

    const crossMidnight = startMin > endMin;
    const markMinute = (minuteIdx: number): string | null => {
      if (owner[minuteIdx] !== -1) {
        const other = normalized[owner[minuteIdx]];
        return `窗口 "${id}" 与 "${other.id}" 在 ${formatMinutesHHMM(minuteIdx)} 重叠`;
      }
      owner[minuteIdx] = i;
      return null;
    };

    if (!crossMidnight) {
      for (let m = startMin; m < endMin; m++) {
        const err = markMinute(m);
        if (err) return { ok: false, error: err };
      }
    } else {
      for (let m = startMin; m < 1440; m++) {
        const err = markMinute(m);
        if (err) return { ok: false, error: err };
      }
      for (let m = 0; m < endMin; m++) {
        const err = markMinute(m);
        if (err) return { ok: false, error: err };
      }
    }

    normalized.push({
      id,
      label,
      start: formatMinutesHHMM(startMin),
      end: formatMinutesHHMM(endMin),
      startMinutes: startMin,
      endMinutes: endMin,
      crossMidnight,
    });
  }

  // Verify seamless 24h coverage with no gaps
  const firstGap = owner.indexOf(-1);
  if (firstGap !== -1) {
    let gapEnd = firstGap + 1;
    while (gapEnd < 1440 && owner[gapEnd] === -1) {
      gapEnd++;
    }
    return {
      ok: false,
      error: `时间窗口未完整覆盖全天，缺少 ${formatMinutesHHMM(firstGap)}–${formatMinutesHHMM(gapEnd)} 区间`,
    };
  }

  return { ok: true, windows: normalized };
}

function instantiateWindowOnDate(
  win: NormalizedTimeWindow,
  anchorDate: { year: number; month: number; day: number },
  timeZone: string
): { startUtcMs: number; endUtcMs: number } {
  const startHour = Math.floor(win.startMinutes / 60);
  const startMinute = win.startMinutes % 60;
  const startUtcMs = localWallTimeToUtcMs(
    anchorDate.year,
    anchorDate.month,
    anchorDate.day,
    startHour,
    startMinute,
    timeZone
  );

  let endDate = anchorDate;
  let endHour = Math.floor(win.endMinutes / 60);
  let endMinute = win.endMinutes % 60;

  if (win.crossMidnight) {
    endDate = addCalendarDays(anchorDate.year, anchorDate.month, anchorDate.day, 1);
  } else if (win.endMinutes === 1440) {
    endDate = addCalendarDays(anchorDate.year, anchorDate.month, anchorDate.day, 1);
    endHour = 0;
    endMinute = 0;
  }

  const endUtcMs = localWallTimeToUtcMs(
    endDate.year,
    endDate.month,
    endDate.day,
    endHour,
    endMinute,
    timeZone
  );

  return { startUtcMs, endUtcMs };
}

/**
 * Resolves the active local time window for `visitNowMs` in `timeZone`.
 * Evaluates candidate windows anchored on (prevDay, today, nextDay) so that even
 * custom boundaries inside a DST gap or fold partition the UTC timeline seamlessly.
 */
export function resolveCurrentWindow(
  visitNowMs: number,
  timeZone: string,
  windows: readonly TimeWindowConfig[] = DEFAULT_TIME_WINDOWS
): ResolvedTimeWindow {
  const validated = validateTimeWindows(windows);
  if (!validated.ok) {
    throw new Error(`[newsTime] Invalid time windows: ${validated.error}`);
  }

  const nowParts = getLocalDateTimeParts(visitNowMs, timeZone);
  const today = {
    year: nowParts.year,
    month: nowParts.month,
    day: nowParts.day,
  };
  const localDate = `${today.year}-${pad2(today.month)}-${pad2(today.day)}`;
  const anchorDays = [
    addCalendarDays(today.year, today.month, today.day, -1),
    today,
    addCalendarDays(today.year, today.month, today.day, 1),
  ];

  for (const anchor of anchorDays) {
    for (const win of validated.windows) {
      const { startUtcMs, endUtcMs } = instantiateWindowOnDate(
        win,
        anchor,
        timeZone
      );
      if (visitNowMs >= startUtcMs && visitNowMs < endUtcMs) {
        return {
          window: win,
          timeZone,
          localDate,
          startUtcMs,
          endUtcMs,
          startLocalLabel: formatDateTimeInTimeZone(startUtcMs, timeZone),
          endLocalLabel: formatDateTimeInTimeZone(endUtcMs, timeZone),
        };
      }
    }
  }

  throw new Error(
    `[newsTime] Failed to resolve window for ${new Date(visitNowMs).toISOString()} in ${timeZone}`
  );
}

export function getEffectiveEventTime(event: TimeAwareEvent): EffectiveEventTime {
  if (event.published_at) {
    const ms = Date.parse(event.published_at);
    if (Number.isFinite(ms)) {
      return { iso: event.published_at, ms, kind: "published" };
    }
  }
  if (event.collected_at) {
    const ms = Date.parse(event.collected_at);
    if (Number.isFinite(ms)) {
      return { iso: event.collected_at, ms, kind: "collected" };
    }
  }
  const fallbackMs = Date.parse(event.display_time);
  return {
    iso: event.display_time,
    ms: Number.isFinite(fallbackMs) ? fallbackMs : 0,
    kind: event.display_time_kind,
  };
}

export function filterEventsForWindow<T extends TimeAwareEvent>(
  events: readonly T[],
  window: ResolvedTimeWindow,
  visitNowMs: number
): T[] {
  return events.filter(evt => {
    const eff = getEffectiveEventTime(evt);
    return (
      eff.ms >= window.startUtcMs &&
      eff.ms < window.endUtcMs &&
      eff.ms <= visitNowMs
    );
  });
}

export function filterEventsForRolling<T extends TimeAwareEvent>(
  events: readonly T[],
  visitNowMs: number,
  hours = 24
): T[] {
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 24;
  const startUtcMs = visitNowMs - safeHours * 3600_000;
  return events.filter(evt => {
    const eff = getEffectiveEventTime(evt);
    return eff.ms >= startUtcMs && eff.ms < visitNowMs;
  });
}

/**
 * Older events (not in the current window) that received a revision (revision_count >= 2)
 * within the recent lookback window, sorted by revision updated_at descending.
 */
export function getRevisionUpdates<T extends TimeAwareEvent>(
  events: readonly T[],
  currentWindowIds: ReadonlySet<string>,
  visitNowMs: number,
  lookbackHours = 24
): T[] {
  const cutoffMs = visitNowMs - lookbackHours * 3600_000;
  return events
    .filter(evt => {
      if (currentWindowIds.has(evt.id)) return false;
      if ((evt.revision_count ?? 1) < 2) return false;
      const eff = getEffectiveEventTime(evt);
      if (eff.ms > visitNowMs) return false;
      const revMs = Date.parse(evt.updated_at);
      return Number.isFinite(revMs) && revMs >= cutoffMs && revMs <= visitNowMs;
    })
    .sort((a, b) => {
      const diff = Date.parse(b.updated_at) - Date.parse(a.updated_at);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
}

function listUtcMonthsBetween(startUtcMs: number, endUtcMs: number): string[] {
  const startDt = new Date(startUtcMs);
  const endDt = new Date(endUtcMs);
  let y = startDt.getUTCFullYear();
  let m = startDt.getUTCMonth() + 1;
  const endY = endDt.getUTCFullYear();
  const endM = endDt.getUTCMonth() + 1;

  const result: string[] = [];
  while (y < endY || (y === endY && m <= endM)) {
    result.push(`${y}-${pad2(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

function parseCalendarDate(
  dateStr: string
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Returns all UTC month shard keys ("YYYY-MM") that overlap a local calendar date range
 * `[fromLocalDate, toLocalDate]` (inclusive) in `timeZone`.
 */
export function getUtcMonthsForLocalRange(
  fromLocalDate: string,
  toLocalDate: string,
  timeZone: string
): string[] {
  const from = parseCalendarDate(fromLocalDate);
  const to = parseCalendarDate(toLocalDate);
  if (!from || !to) return [];
  const startUtcMs = localWallTimeToUtcMs(
    from.year,
    from.month,
    from.day,
    0,
    0,
    timeZone
  );
  const endUtcMs =
    localWallTimeToUtcMs(to.year, to.month, to.day, 24, 0, timeZone) - 1;
  if (endUtcMs < startUtcMs) return [];
  return listUtcMonthsBetween(startUtcMs, endUtcMs);
}

/**
 * Returns all UTC month shard keys ("YYYY-MM") that overlap a local calendar month
 * `"YYYY-MM"` in `timeZone`.
 */
export function getUtcMonthsForLocalMonth(
  localMonth: string,
  timeZone: string
): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(localMonth.trim());
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return [];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return getUtcMonthsForLocalRange(
    `${year}-${pad2(month)}-01`,
    `${year}-${pad2(month)}-${pad2(lastDay)}`,
    timeZone
  );
}

/**
 * Returns all UTC month shard keys covering `[startUtcMs, endUtcMs]`.
 */
export function getUtcMonthsForUtcRange(
  startUtcMs: number,
  endUtcMs: number
): string[] {
  if (!Number.isFinite(startUtcMs) || !Number.isFinite(endUtcMs)) return [];
  if (endUtcMs < startUtcMs) return [];
  return listUtcMonthsBetween(startUtcMs, endUtcMs);
}

export function dedupeEventsById<T extends { id: string }>(
  events: readonly T[]
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const evt of events) {
    if (!seen.has(evt.id)) {
      seen.add(evt.id);
      out.push(evt);
    }
  }
  return out;
}
