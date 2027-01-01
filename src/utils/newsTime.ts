export interface UtcRange {
  startUtc: string;
  endUtc: string;
}

export interface LocalYearMonth {
  year: number;
  month: number;
  ym: string;
}

interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const RAW_OFFSET_RE = /^[+-]\d/;
const CALENDAR_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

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

function getLocalDateTimeParts(
  utcMs: number,
  timeZone: string
): LocalDateTimeParts {
  const parts = getPartsFormatter(timeZone).formatToParts(new Date(utcMs));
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
  if (hour === 24) hour = 0;
  return { year, month, day, hour, minute, second };
}

function wallMsOfUtc(utcMs: number, timeZone: string): number {
  const p = getLocalDateTimeParts(utcMs, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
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

function parseCalendarDate(
  dateStr: string
): { year: number; month: number; day: number } | null {
  const match = CALENDAR_DATE_RE.exec(dateStr.trim());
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
 * Converts a local wall-clock timestamp in an IANA timezone to UTC milliseconds.
 * - DST fall-back repeated time picks the first occurrence.
 * - DST spring-forward skipped time rolls forward to the first valid instant after the gap.
 */
function localWallTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): number {
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offsetAt = (u: number) => wallMsOfUtc(u, timeZone) - u;

  const roughUtc = targetWallMs - offsetAt(targetWallMs);
  const threeHours = 3 * 3600_000;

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

  let lo = Math.floor((roughUtc - threeHours) / 1000) * 1000;
  let hi = Math.ceil((roughUtc + threeHours) / 1000) * 1000;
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

export function resolveBrowserTimeZone(
  explicitTimeZone?: string | null,
  browserTimeZone?: string | null
): string {
  const explicit = explicitTimeZone?.trim() ?? "";
  if (explicit.length > 0) {
    return isValidIanaTimeZone(explicit) ? explicit : "UTC";
  }

  let detected = browserTimeZone;
  if (detected === undefined) {
    try {
      detected = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
    } catch {
      detected = null;
    }
  }

  const trimmed = detected?.trim() ?? "";
  return trimmed.length > 0 && isValidIanaTimeZone(trimmed) ? trimmed : "UTC";
}

/**
 * Computes the rolling 24-hour half-open UTC range `[now - 24h, now)`.
 */
export function getLast24hUtcRange(nowMs: number = Date.now()): UtcRange {
  const endMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const startMs = endMs - 24 * 3600_000;
  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

/**
 * Returns the local calendar year and month (`YYYY-MM`) for `nowMs` in `timeZone`.
 */
export function getLocalYearMonth(
  nowMs: number = Date.now(),
  timeZone: string = resolveBrowserTimeZone()
): LocalYearMonth {
  const tz = resolveBrowserTimeZone(timeZone);
  const parts = getLocalDateTimeParts(nowMs, tz);
  return {
    year: parts.year,
    month: parts.month,
    ym: `${parts.year}-${pad2(parts.month)}`,
  };
}

/**
 * Converts a local natural month `[YYYY-MM-01 00:00:00, nextMonth-01 00:00:00)`
 * into an exact half-open UTC ISO range, accurately handling cross-year and DST transitions.
 */
export function getLocalMonthUtcRange(
  year: number,
  month: number,
  timeZone: string = resolveBrowserTimeZone()
): UtcRange {
  if (!Number.isInteger(year) || year < 1970 || year > 9999) {
    throw new RangeError(`Invalid year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Invalid month: ${month}`);
  }
  const tz = resolveBrowserTimeZone(timeZone);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const startMs = localWallTimeToUtcMs(year, month, 1, 0, 0, tz);
  const endMs = localWallTimeToUtcMs(nextYear, nextMonth, 1, 0, 0, tz);

  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

/**
 * Converts an inclusive local calendar date range `[startDate, endDate]` (`YYYY-MM-DD`)
 * into a half-open UTC ISO range `[startDate 00:00:00, (endDate + 1d) 00:00:00)`.
 * Returns `null` if either date is invalid or `startDate > endDate`.
 */
export function getLocalDateRangeUtc(
  startDate: string,
  endDate: string,
  timeZone: string = resolveBrowserTimeZone()
): UtcRange | null {
  const from = parseCalendarDate(startDate);
  const to = parseCalendarDate(endDate);
  if (!from || !to) return null;

  const tz = resolveBrowserTimeZone(timeZone);
  const startMs = localWallTimeToUtcMs(
    from.year,
    from.month,
    from.day,
    0,
    0,
    tz
  );
  const nextAfterTo = addCalendarDays(to.year, to.month, to.day, 1);
  const endMs = localWallTimeToUtcMs(
    nextAfterTo.year,
    nextAfterTo.month,
    nextAfterTo.day,
    0,
    0,
    tz
  );

  if (endMs <= startMs) return null;
  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

/**
 * Formats a UTC ISO timestamp (or epoch ms) into `YYYY-MM-DD HH:mm` in `timeZone`.
 */
export function formatLocalDateTime(
  utcIso: string | number,
  timeZone: string = resolveBrowserTimeZone()
): string {
  const ms = typeof utcIso === "number" ? utcIso : Date.parse(utcIso);
  if (!Number.isFinite(ms)) return String(utcIso);
  const tz = resolveBrowserTimeZone(timeZone);
  const p = getLocalDateTimeParts(ms, tz);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`;
}
