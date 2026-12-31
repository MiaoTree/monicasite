import { z } from "astro/zod";

export const NEWS_SECTIONS = ["ai", "tech", "guide"] as const;
export type NewsSection = (typeof NEWS_SECTIONS)[number];

export const NEWS_PROFILES = [
  "ai-creator",
  "tech-news",
  "tech-blog",
  "finance-news",
] as const;
export type NewsProfile = (typeof NEWS_PROFILES)[number];

export type NewsTopicKey = NewsSection | NewsProfile;

export const NEWS_COVERAGES = ["complete", "partial", "unknown"] as const;
export type NewsCoverage = (typeof NEWS_COVERAGES)[number];

export const SECTION_QUOTAS: Record<NewsSection, number> = {
  ai: 6,
  tech: 3,
  guide: 3,
};

export const MAX_ITEMS_PER_ISSUE = 12;

const EVENT_ID_RE = /^[a-z0-9_-]+$/;
const ISSUE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "auth",
  "authorization",
  "key",
  "api_key",
  "apikey",
  "secret",
  "client_secret",
  "password",
  "passwd",
  "pwd",
  "sig",
  "signature",
  "session",
  "sessionid",
  "cookie",
  "jwt",
  "credential",
  "private",
]);

function isValidCalendarDate(dateStr: string): boolean {
  if (!ISSUE_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidUtcTimestamp(value: string): boolean {
  if (!UTC_ISO_RE.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}

function isPrivateOrForbiddenHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "::" ||
    host === "0.0.0.0"
  ) {
    return true;
  }

  // IPv6 unique local (fc00::/7) or link-local (fe80::/10)
  if (
    host.includes(":") &&
    (/^(fc|fd)[0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host))
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function validatePublicHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw) {
    return "URL must not be empty or have leading/trailing whitespace";
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return `Invalid URL format: ${raw}`;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return `URL protocol must be http or https: ${raw}`;
  }

  if (parsed.username || parsed.password) {
    return `URL must not contain credentials: ${raw}`;
  }

  if (isPrivateOrForbiddenHost(parsed.hostname)) {
    return `URL host must be public (non-private/non-loopback): ${raw}`;
  }

  for (const [param] of parsed.searchParams) {
    if (SENSITIVE_QUERY_KEYS.has(param.toLowerCase())) {
      return `URL contains forbidden sensitive query parameter "${param}": ${raw}`;
    }
  }

  return null;
}

const utcTimestampSchema = z
  .string()
  .refine(
    isValidUtcTimestamp,
    "Timestamp must be a valid UTC ISO string ending with Z"
  );

const issueDateSchema = z
  .string()
  .refine(
    isValidCalendarDate,
    "Issue date must be a valid YYYY-MM-DD calendar date"
  );

const eventIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    EVENT_ID_RE,
    "Event id may only contain lowercase letters, digits, underscore, and hyphen"
  );

const publicUrlSchema = z.string().superRefine((val, ctx) => {
  const err = validatePublicHttpUrl(val);
  if (err) {
    ctx.addIssue({ code: "custom", message: err });
  }
});

const newsLinkSchema = z.strictObject({
  publisher: z.string().trim().min(1),
  url: publicUrlSchema,
});

const newsRevisionSchema = z.strictObject({
  revision: z.number().int().positive(),
  updated_at: utcTimestampSchema,
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  primary: newsLinkSchema,
  links: z.array(newsLinkSchema),
});

const newsIssueSchema = z.strictObject({
  date: issueDateSchema,
  coverage: z.enum(NEWS_COVERAGES),
  ordered_ids: z.array(eventIdSchema),
});

const newsEventSchema = z.strictObject({
  id: eventIdSchema,
  section: z.enum(NEWS_SECTIONS),
  tags: z.array(z.string().trim().min(1)),
  first_seen_at: utcTimestampSchema,
  published_at: utcTimestampSchema.nullable(),
  ai_assisted: z.literal(true),
  revisions: z.array(newsRevisionSchema).min(1),
});

export const newsSnapshotV1Schema = z
  .strictObject({
    version: z.literal(1),
    updated_at: utcTimestampSchema,
    current_issue: z.union([issueDateSchema, z.literal(""), z.null()]),
    issues: z.array(newsIssueSchema),
    events: z.array(newsEventSchema),
  })
  .superRefine((data, ctx) => {
    // 1. Validate unique event IDs and strictly increasing revision numbers
    const eventMap = new Map<string, (typeof data.events)[number]>();
    data.events.forEach((evt, idx) => {
      if (eventMap.has(evt.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["events", idx, "id"],
          message: `Duplicate event id "${evt.id}"`,
        });
      } else {
        eventMap.set(evt.id, evt);
      }

      for (let r = 1; r < evt.revisions.length; r++) {
        if (evt.revisions[r].revision <= evt.revisions[r - 1].revision) {
          ctx.addIssue({
            code: "custom",
            path: ["events", idx, "revisions", r, "revision"],
            message: `Event "${evt.id}" revision numbers must strictly increase`,
          });
        }
      }
    });

    // 2. Validate issues descending order, unique dates, quotas, and 1-to-1 references
    const issueDates = new Set<string>();
    const referencedIds = new Set<string>();

    data.issues.forEach((issue, idx) => {
      if (issueDates.has(issue.date)) {
        ctx.addIssue({
          code: "custom",
          path: ["issues", idx, "date"],
          message: `Duplicate issue date "${issue.date}"`,
        });
      }
      issueDates.add(issue.date);

      if (idx > 0 && issue.date >= data.issues[idx - 1].date) {
        ctx.addIssue({
          code: "custom",
          path: ["issues", idx, "date"],
          message: `Issues must be sorted in strictly descending date order (${issue.date} after ${data.issues[idx - 1].date})`,
        });
      }

      if (issue.ordered_ids.length > MAX_ITEMS_PER_ISSUE) {
        ctx.addIssue({
          code: "custom",
          path: ["issues", idx, "ordered_ids"],
          message: `Issue "${issue.date}" exceeds maximum ${MAX_ITEMS_PER_ISSUE} items`,
        });
      }

      const sectionCounts: Record<NewsSection, number> = {
        ai: 0,
        tech: 0,
        guide: 0,
      };
      const seenInIssue = new Set<string>();

      issue.ordered_ids.forEach((id, idIdx) => {
        if (seenInIssue.has(id)) {
          ctx.addIssue({
            code: "custom",
            path: ["issues", idx, "ordered_ids", idIdx],
            message: `Duplicate event id "${id}" inside issue "${issue.date}"`,
          });
        }
        seenInIssue.add(id);

        if (referencedIds.has(id)) {
          ctx.addIssue({
            code: "custom",
            path: ["issues", idx, "ordered_ids", idIdx],
            message: `Event "${id}" appears in more than one issue`,
          });
        }
        referencedIds.add(id);

        const evt = eventMap.get(id);
        if (!evt) {
          ctx.addIssue({
            code: "custom",
            path: ["issues", idx, "ordered_ids", idIdx],
            message: `Dangling event reference "${id}" in issue "${issue.date}"`,
          });
        } else {
          sectionCounts[evt.section] += 1;
          if (sectionCounts[evt.section] > SECTION_QUOTAS[evt.section]) {
            ctx.addIssue({
              code: "custom",
              path: ["issues", idx, "ordered_ids", idIdx],
              message: `Issue "${issue.date}" exceeds section "${evt.section}" quota (${SECTION_QUOTAS[evt.section]})`,
            });
          }
        }
      });
    });

    // 3. Check for orphan events not referenced by any issue
    data.events.forEach((evt, idx) => {
      if (!referencedIds.has(evt.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["events", idx, "id"],
          message: `Orphan event "${evt.id}" is not referenced by any issue`,
        });
      }
    });

    // 4. Validate current_issue reference
    if (data.issues.length === 0) {
      if (data.current_issue !== null && data.current_issue !== "") {
        ctx.addIssue({
          code: "custom",
          path: ["current_issue"],
          message: `Empty snapshot cannot reference current_issue "${data.current_issue}"`,
        });
      }
    } else {
      if (!data.current_issue || !issueDates.has(data.current_issue)) {
        ctx.addIssue({
          code: "custom",
          path: ["current_issue"],
          message: `current_issue "${String(data.current_issue)}" does not exist in issues`,
        });
      }
    }
  });

const newsEventV2Schema = z.strictObject({
  id: eventIdSchema,
  profile: z.enum(NEWS_PROFILES),
  tags: z.array(z.string().trim().min(1)),
  published_at: utcTimestampSchema.nullable(),
  collected_at: utcTimestampSchema,
  ai_assisted: z.boolean(),
  revisions: z.array(newsRevisionSchema).min(1),
});

export const newsSnapshotV2Schema = z
  .strictObject({
    version: z.literal(2),
    updated_at: utcTimestampSchema,
    coverage: z.enum(NEWS_COVERAGES),
    events: z.array(newsEventV2Schema),
  })
  .superRefine((data, ctx) => {
    const seenIds = new Set<string>();
    data.events.forEach((evt, idx) => {
      if (seenIds.has(evt.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["events", idx, "id"],
          message: `Duplicate event id "${evt.id}"`,
        });
      } else {
        seenIds.add(evt.id);
      }

      for (let r = 1; r < evt.revisions.length; r++) {
        if (evt.revisions[r].revision <= evt.revisions[r - 1].revision) {
          ctx.addIssue({
            code: "custom",
            path: ["events", idx, "revisions", r, "revision"],
            message: `Event "${evt.id}" revision numbers must strictly increase`,
          });
        }
      }
    });
  });

export type NewsLink = z.infer<typeof newsLinkSchema>;
export type NewsRevision = z.infer<typeof newsRevisionSchema>;
export type NewsIssue = z.infer<typeof newsIssueSchema>;
export type NewsEvent = z.infer<typeof newsEventSchema>;
export type NewsEventV2 = z.infer<typeof newsEventV2Schema>;
export type NewsSnapshotV1 = z.infer<typeof newsSnapshotV1Schema>;
export type NewsSnapshotV2 = z.infer<typeof newsSnapshotV2Schema>;
export type NewsSnapshot = NewsSnapshotV1 | NewsSnapshotV2;

export function parseNewsSnapshot(raw: unknown): NewsSnapshot {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("[monicasite/news] Snapshot root must be a JSON object");
  }
  const version = (raw as { version?: unknown }).version;
  if (version === 1) {
    return newsSnapshotV1Schema.parse(raw);
  }
  if (version === 2) {
    return newsSnapshotV2Schema.parse(raw);
  }
  throw new Error(
    `[monicasite/news] Unsupported snapshot version: ${String(version)} (expected 1 or 2)`
  );
}
