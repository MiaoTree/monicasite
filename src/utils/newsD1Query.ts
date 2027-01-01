export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success?: boolean;
  meta?: Record<string, unknown>;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run(): Promise<D1Result<never>>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export const VALID_NEWS_PROFILES = [
  "ai-creator",
  "tech-news",
  "tech-blog",
  "finance-news",
] as const;

export type NewsProfile = (typeof VALID_NEWS_PROFILES)[number];

const PROFILE_SET: ReadonlySet<string> = new Set(VALID_NEWS_PROFILES);

export const WINDOW_MAX_SPAN_MS = 168 * 60 * 60 * 1000; // 168 hours (7 days)
export const ARCHIVE_MAX_SPAN_MS = 32 * 24 * 60 * 60 * 1000; // 32 days
export const DEFAULT_WINDOW_LIMIT = 30;
export const DEFAULT_ARCHIVE_LIMIT = 50;
export const DEFAULT_SEARCH_LIMIT = 30;
export const MAX_LIMIT = 100;
export const MAX_TAG_LENGTH = 64;
export const MAX_QUERY_LENGTH = 200;

export const D1_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS public_news (
    id TEXT PRIMARY KEY,
    profile TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    url TEXT NOT NULL,
    publisher TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    tags_text TEXT NOT NULL DEFAULT '',
    effective_time TEXT NOT NULL,
    published_at TEXT,
    collected_at TEXT NOT NULL,
    score REAL NOT NULL DEFAULT 0,
    revision_no INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_public_news_time
    ON public_news (effective_time DESC, id ASC)`,
  `CREATE INDEX IF NOT EXISTS idx_public_news_profile_time
    ON public_news (profile, effective_time DESC, id ASC)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS public_news_fts USING fts5(
    title,
    summary,
    tags_text,
    content='public_news',
    content_rowid='rowid',
    tokenize='unicode61'
  )`,
  `CREATE TRIGGER IF NOT EXISTS public_news_ai AFTER INSERT ON public_news BEGIN
    INSERT INTO public_news_fts(rowid, title, summary, tags_text)
    VALUES (new.rowid, new.title, new.summary, new.tags_text);
  END`,
  `CREATE TRIGGER IF NOT EXISTS public_news_ad AFTER DELETE ON public_news BEGIN
    INSERT INTO public_news_fts(public_news_fts, rowid, title, summary, tags_text)
    VALUES ('delete', old.rowid, old.title, old.summary, old.tags_text);
  END`,
  `CREATE TRIGGER IF NOT EXISTS public_news_au AFTER UPDATE ON public_news BEGIN
    INSERT INTO public_news_fts(public_news_fts, rowid, title, summary, tags_text)
    VALUES ('delete', old.rowid, old.title, old.summary, old.tags_text);
    INSERT INTO public_news_fts(rowid, title, summary, tags_text)
    VALUES (new.rowid, new.title, new.summary, new.tags_text);
  END`,
  `CREATE TABLE IF NOT EXISTS sync_meta (
    key TEXT PRIMARY KEY,
    last_synced_at TEXT NOT NULL,
    coverage TEXT NOT NULL,
    total_count INTEGER NOT NULL DEFAULT 0,
    available_months_json TEXT NOT NULL DEFAULT '[]'
  )`,
];

export class NewsApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "NewsApiError";
    this.status = status;
    this.code = code;
  }
}

export interface NewsCursor {
  effective_time: string;
  id: string;
}

export interface PublicNewsItem {
  id: string;
  profile: NewsProfile;
  title: string;
  summary: string;
  url: string;
  publisher: string;
  tags: string[];
  effective_time: string;
  published_at: string | null;
  collected_at: string;
  score: number;
  revision_no: number;
  updated_at: string;
}

export interface NewsQueryResponse {
  items: PublicNewsItem[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface NewsMetaResponse {
  last_synced_at: string | null;
  coverage: "complete" | "partial" | "unknown";
  total_count: number;
  available_months: string[];
}

export interface WindowQueryInput {
  start?: string | null;
  end?: string | null;
  profile?: string | null;
  tag?: string | null;
  cursor?: string | null;
  limit?: string | number | null;
}

export interface ArchiveQueryInput {
  start?: string | null;
  end?: string | null;
  profile?: string | null;
  cursor?: string | null;
  limit?: string | number | null;
}

export interface SearchQueryInput {
  q?: string | null;
  start?: string | null;
  end?: string | null;
  profile?: string | null;
  cursor?: string | null;
  limit?: string | number | null;
}

interface PublicNewsRow {
  id: string;
  profile: string;
  title: string;
  summary: string;
  url: string;
  publisher: string;
  tags_json: string;
  effective_time: string;
  published_at: string | null;
  collected_at: string;
  score: number;
  revision_no: number;
  updated_at: string;
}

interface SyncMetaRow {
  last_synced_at: string;
  coverage: string;
  total_count: number;
  available_months_json: string;
}

const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

export function parseUtcIsoTimestamp(
  raw: string | null | undefined,
  fieldName: string
): { iso: string; ms: number } {
  if (typeof raw !== "string" || !UTC_ISO_RE.test(raw)) {
    throw new NewsApiError(
      400,
      "INVALID_TIMESTAMP",
      `${fieldName} must be a valid UTC ISO-8601 timestamp ending in Z`
    );
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) {
    throw new NewsApiError(
      400,
      "INVALID_TIMESTAMP",
      `${fieldName} is not a valid calendar date`
    );
  }
  // Reject rolled-over dates like 2026-02-30T00:00:00Z
  const canonicalIso = new Date(ms).toISOString();
  if (canonicalIso.slice(0, 19) !== raw.slice(0, 19)) {
    throw new NewsApiError(
      400,
      "INVALID_TIMESTAMP",
      `${fieldName} is not a valid calendar date`
    );
  }
  return { iso: canonicalIso, ms };
}

function validateTimeRange(
  startRaw: string | null | undefined,
  endRaw: string | null | undefined,
  maxSpanMs?: number
): { start: string; end: string } {
  const start = parseUtcIsoTimestamp(startRaw, "start");
  const end = parseUtcIsoTimestamp(endRaw, "end");
  if (start.ms >= end.ms) {
    throw new NewsApiError(
      400,
      "INVALID_RANGE",
      "start must be strictly earlier than end"
    );
  }
  if (maxSpanMs !== undefined && end.ms - start.ms > maxSpanMs) {
    const maxHours = Math.round(maxSpanMs / (60 * 60 * 1000));
    throw new NewsApiError(
      400,
      "RANGE_TOO_LARGE",
      `Requested time span exceeds maximum allowed (${maxHours}h)`
    );
  }
  return { start: start.iso, end: end.iso };
}

export function parseProfile(
  raw: string | null | undefined
): NewsProfile | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (!PROFILE_SET.has(raw)) {
    throw new NewsApiError(
      400,
      "INVALID_PROFILE",
      `profile must be one of: ${VALID_NEWS_PROFILES.join(", ")}`
    );
  }
  return raw as NewsProfile;
}

export function parseTag(raw: string | null | undefined): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > MAX_TAG_LENGTH) {
    throw new NewsApiError(
      400,
      "INVALID_TAG",
      `tag must be at most ${MAX_TAG_LENGTH} characters`
    );
  }
  return trimmed;
}

export function parseLimit(
  raw: string | number | null | undefined,
  defaultLimit: number
): number {
  if (raw === undefined || raw === null || raw === "") {
    return defaultLimit;
  }
  let parsed: number;
  if (typeof raw === "number") {
    parsed = raw;
  } else if (typeof raw === "string" && /^\d+$/.test(raw)) {
    parsed = Number.parseInt(raw, 10);
  } else {
    throw new NewsApiError(
      400,
      "INVALID_LIMIT",
      `limit must be an integer between 1 and ${MAX_LIMIT}`
    );
  }
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
    throw new NewsApiError(
      400,
      "INVALID_LIMIT",
      `limit must be an integer between 1 and ${MAX_LIMIT}`
    );
  }
  return parsed;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error("Invalid base64url characters");
  }
  const padded = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeCursor(cursor: NewsCursor): string {
  const payload = JSON.stringify({
    effective_time: cursor.effective_time,
    id: cursor.id,
  });
  return bytesToBase64Url(new TextEncoder().encode(payload));
}

export function decodeCursor(
  raw: string | null | undefined
): NewsCursor | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  if (raw.length > 512) {
    throw new NewsApiError(400, "INVALID_CURSOR", "cursor is too long");
  }
  try {
    const jsonText = new TextDecoder().decode(base64UrlToBytes(raw));
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Not an object");
    }
    const effectiveTime = parsed.effective_time;
    const id = parsed.id;
    if (
      typeof effectiveTime !== "string" ||
      typeof id !== "string" ||
      id.length === 0 ||
      id.length > 128
    ) {
      throw new Error("Invalid cursor fields");
    }
    const parsedTs = parseUtcIsoTimestamp(effectiveTime, "cursor.effective_time");
    return { effective_time: parsedTs.iso, id };
  } catch (err) {
    if (err instanceof NewsApiError) {
      throw new NewsApiError(400, "INVALID_CURSOR", "cursor is invalid");
    }
    throw new NewsApiError(400, "INVALID_CURSOR", "cursor is invalid");
  }
}

function isPrivateOrLoopbackIpv4(
  a: number,
  b: number,
  _c: number,
  _d: number
): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isForbiddenHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.+$/, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4 dotted quad (WHATWG URL normalizes hex/octal/integer IPv4 to dotted quad)
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;
    return isPrivateOrLoopbackIpv4(a, b, c, d);
  }

  // IPv6 (strip brackets from URL.hostname)
  if (host.startsWith("[") && host.endsWith("]")) {
    const ipv6 = host.slice(1, -1);
    if (
      ipv6 === "::" ||
      ipv6 === "::1" ||
      /^0+:0+:0+:0+:0+:0+:0+:[01]$/.test(ipv6)
    ) {
      return true;
    }
    if (ipv6.startsWith("fc") || ipv6.startsWith("fd")) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(ipv6)) return true; // link-local fe80::/10
    if (ipv6.startsWith("ff")) return true; // multicast
    // IPv4-mapped IPv6 e.g. ::ffff:7f00:1 or ::ffff:127.0.0.1
    const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ipv6);
    if (mappedHex) {
      const hi = Number.parseInt(mappedHex[1]!, 16);
      const lo = Number.parseInt(mappedHex[2]!, 16);
      return isPrivateOrLoopbackIpv4(
        (hi >> 8) & 0xff,
        hi & 0xff,
        (lo >> 8) & 0xff,
        lo & 0xff
      );
    }
    const mappedDotted =
      /^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ipv6);
    if (mappedDotted) {
      return isPrivateOrLoopbackIpv4(
        Number(mappedDotted[1]),
        Number(mappedDotted[2]),
        Number(mappedDotted[3]),
        Number(mappedDotted[4])
      );
    }
  }

  return false;
}

export function isSafePublicHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return !isForbiddenHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function buildSafeFtsQuery(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw new NewsApiError(
      400,
      "INVALID_QUERY",
      `q must be at most ${MAX_QUERY_LENGTH} characters`
    );
  }
  const tokens = trimmed
    .split(/[\s"]+/)
    .map(token => token.trim())
    .filter(token => token.length > 0 && /[\p{L}\p{N}]/u.test(token));

  if (tokens.length === 0) {
    return null;
  }

  return tokens.map(token => `"${token}"`).join(" ");
}

function parseTagsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function serializePublicNewsRow(
  row: PublicNewsRow
): PublicNewsItem | null {
  if (!isSafePublicHttpUrl(row.url)) {
    return null;
  }
  if (!PROFILE_SET.has(row.profile)) {
    return null;
  }
  return {
    id: row.id,
    profile: row.profile as NewsProfile,
    title: row.title,
    summary: row.summary,
    url: row.url,
    publisher: row.publisher ?? "",
    tags: parseTagsJson(row.tags_json),
    effective_time: row.effective_time,
    published_at: row.published_at ?? null,
    collected_at: row.collected_at,
    score: Number(row.score ?? 0),
    revision_no: Number(row.revision_no ?? 1),
    updated_at: row.updated_at,
  };
}

function buildPaginatedResponse(
  rows: PublicNewsRow[],
  limit: number
): NewsQueryResponse {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const items: PublicNewsItem[] = [];
  for (const row of pageRows) {
    const serialized = serializePublicNewsRow(row);
    if (serialized !== null) {
      items.push(serialized);
    }
  }
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow
      ? encodeCursor({ effective_time: lastRow.effective_time, id: lastRow.id })
      : null;

  return {
    items,
    next_cursor: nextCursor,
    has_more: hasMore,
  };
}

const PUBLIC_COLUMNS =
  "id, profile, title, summary, url, publisher, tags_json, effective_time, published_at, collected_at, score, revision_no, updated_at";

const PREFIXED_PUBLIC_COLUMNS =
  "p.id, p.profile, p.title, p.summary, p.url, p.publisher, p.tags_json, p.effective_time, p.published_at, p.collected_at, p.score, p.revision_no, p.updated_at";

export async function queryNewsWindow(
  db: D1DatabaseLike,
  input: WindowQueryInput
): Promise<NewsQueryResponse> {
  const { start, end } = validateTimeRange(
    input.start,
    input.end,
    WINDOW_MAX_SPAN_MS
  );
  const profile = parseProfile(input.profile);
  const tag = parseTag(input.tag);
  const cursor = decodeCursor(input.cursor);
  const limit = parseLimit(input.limit, DEFAULT_WINDOW_LIMIT);

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (profile !== undefined) {
    conditions.push("profile = ?");
    params.push(profile);
  }

  conditions.push("effective_time >= ? AND effective_time < ?");
  params.push(start, end);

  if (cursor !== undefined) {
    conditions.push(
      "effective_time <= ? AND (effective_time < ? OR (effective_time = ? AND id > ?))"
    );
    params.push(
      cursor.effective_time,
      cursor.effective_time,
      cursor.effective_time,
      cursor.id
    );
  }

  if (tag !== undefined) {
    conditions.push(
      "EXISTS (SELECT 1 FROM json_each(public_news.tags_json) WHERE json_each.value = ?)"
    );
    params.push(tag);
  }

  const sql = `SELECT ${PUBLIC_COLUMNS}
    FROM public_news
    WHERE ${conditions.join(" AND ")}
    ORDER BY effective_time DESC, id ASC
    LIMIT ?`;
  params.push(limit + 1);

  const result = await db
    .prepare(sql)
    .bind(...params)
    .all<PublicNewsRow>();
  return buildPaginatedResponse(result.results, limit);
}

export async function queryNewsArchive(
  db: D1DatabaseLike,
  input: ArchiveQueryInput
): Promise<NewsQueryResponse> {
  const { start, end } = validateTimeRange(
    input.start,
    input.end,
    ARCHIVE_MAX_SPAN_MS
  );
  const profile = parseProfile(input.profile);
  const cursor = decodeCursor(input.cursor);
  const limit = parseLimit(input.limit, DEFAULT_ARCHIVE_LIMIT);

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (profile !== undefined) {
    conditions.push("profile = ?");
    params.push(profile);
  }

  conditions.push("effective_time >= ? AND effective_time < ?");
  params.push(start, end);

  if (cursor !== undefined) {
    conditions.push(
      "effective_time <= ? AND (effective_time < ? OR (effective_time = ? AND id > ?))"
    );
    params.push(
      cursor.effective_time,
      cursor.effective_time,
      cursor.effective_time,
      cursor.id
    );
  }

  const sql = `SELECT ${PUBLIC_COLUMNS}
    FROM public_news
    WHERE ${conditions.join(" AND ")}
    ORDER BY effective_time DESC, id ASC
    LIMIT ?`;
  params.push(limit + 1);

  const result = await db
    .prepare(sql)
    .bind(...params)
    .all<PublicNewsRow>();
  return buildPaginatedResponse(result.results, limit);
}

export async function queryNewsSearch(
  db: D1DatabaseLike,
  input: SearchQueryInput
): Promise<NewsQueryResponse> {
  const hasStart = input.start !== undefined && input.start !== null && input.start !== "";
  const hasEnd = input.end !== undefined && input.end !== null && input.end !== "";
  let range: { start: string; end: string } | undefined;
  if (hasStart || hasEnd) {
    if (!hasStart || !hasEnd) {
      throw new NewsApiError(
        400,
        "INVALID_RANGE",
        "start and end must both be provided when filtering search by time"
      );
    }
    range = validateTimeRange(input.start, input.end);
  }

  const profile = parseProfile(input.profile);
  const cursor = decodeCursor(input.cursor);
  const limit = parseLimit(input.limit, DEFAULT_SEARCH_LIMIT);

  const rawQuery = typeof input.q === "string" ? input.q.trim() : "";
  if (rawQuery.length > 0) {
    const ftsQuery = buildSafeFtsQuery(rawQuery);
    if (ftsQuery === null) {
      return { items: [], next_cursor: null, has_more: false };
    }

    const conditions: string[] = ["public_news_fts MATCH ?"];
    const params: unknown[] = [ftsQuery];

    if (profile !== undefined) {
      conditions.push("p.profile = ?");
      params.push(profile);
    }
    if (range !== undefined) {
      conditions.push("p.effective_time >= ? AND p.effective_time < ?");
      params.push(range.start, range.end);
    }
    if (cursor !== undefined) {
      conditions.push(
        "p.effective_time <= ? AND (p.effective_time < ? OR (p.effective_time = ? AND p.id > ?))"
      );
      params.push(
        cursor.effective_time,
        cursor.effective_time,
        cursor.effective_time,
        cursor.id
      );
    }

    const sql = `SELECT ${PREFIXED_PUBLIC_COLUMNS}
      FROM public_news_fts
      JOIN public_news AS p ON p.rowid = public_news_fts.rowid
      WHERE ${conditions.join(" AND ")}
      ORDER BY p.effective_time DESC, p.id ASC
      LIMIT ?`;
    params.push(limit + 1);

    const result = await db
      .prepare(sql)
      .bind(...params)
      .all<PublicNewsRow>();
    return buildPaginatedResponse(result.results, limit);
  }

  // No q: use time/profile index directly
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (profile !== undefined) {
    conditions.push("profile = ?");
    params.push(profile);
  }
  if (range !== undefined) {
    conditions.push("effective_time >= ? AND effective_time < ?");
    params.push(range.start, range.end);
  }
  if (cursor !== undefined) {
    conditions.push(
      "effective_time <= ? AND (effective_time < ? OR (effective_time = ? AND id > ?))"
    );
    params.push(
      cursor.effective_time,
      cursor.effective_time,
      cursor.effective_time,
      cursor.id
    );
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const sql = `SELECT ${PUBLIC_COLUMNS}
    FROM public_news
    ${whereClause}
    ORDER BY effective_time DESC, id ASC
    LIMIT ?`;
  params.push(limit + 1);

  const result = await db
    .prepare(sql)
    .bind(...params)
    .all<PublicNewsRow>();
  return buildPaginatedResponse(result.results, limit);
}

export async function queryNewsMeta(
  db: D1DatabaseLike
): Promise<NewsMetaResponse> {
  const row = await db
    .prepare(
      `SELECT last_synced_at, coverage, total_count, available_months_json
       FROM sync_meta
       WHERE key = ?`
    )
    .bind("global")
    .first<SyncMetaRow>();

  if (!row) {
    return {
      last_synced_at: null,
      coverage: "unknown",
      total_count: 0,
      available_months: [],
    };
  }

  const coverage =
    row.coverage === "complete" || row.coverage === "partial"
      ? row.coverage
      : "unknown";

  let availableMonths: string[] = [];
  try {
    const parsed = JSON.parse(row.available_months_json);
    if (Array.isArray(parsed)) {
      availableMonths = parsed.filter(
        (item): item is string => typeof item === "string"
      );
    }
  } catch {
    availableMonths = [];
  }

  return {
    last_synced_at: row.last_synced_at ?? null,
    coverage,
    total_count: Number(row.total_count ?? 0),
    available_months: availableMonths,
  };
}
