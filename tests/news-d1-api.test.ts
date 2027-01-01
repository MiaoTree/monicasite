import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  D1_SCHEMA_STATEMENTS,
  NewsApiError,
  encodeCursor,
  isSafePublicHttpUrl,
  queryNewsArchive,
  queryNewsMeta,
  queryNewsSearch,
  queryNewsWindow,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type D1Result,
  type NewsProfile,
} from "../src/utils/newsD1Query.ts";
import { onRequestGet as windowGet } from "../functions/api/news/window.ts";
import { onRequestGet as archiveGet } from "../functions/api/news/archive.ts";
import { onRequestGet as searchGet } from "../functions/api/news/search.ts";
import { onRequestGet as metaGet } from "../functions/api/news/meta.ts";

interface ExecutedQueryRecord {
  sql: string;
  plans: string[];
}

class NodeSqliteD1Adapter implements D1DatabaseLike {
  readonly sqlite: DatabaseSync;
  readonly executedQueries: ExecutedQueryRecord[] = [];

  constructor(sqlite?: DatabaseSync) {
    this.sqlite = sqlite ?? new DatabaseSync(":memory:");
  }

  prepare(query: string): D1PreparedStatementLike {
    const sqlite = this.sqlite;
    const executedQueries = this.executedQueries;

    const recordPlan = (bound: unknown[]) => {
      const planRows = sqlite
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .all(...(bound as never[])) as Array<{ detail?: string }>;
      executedQueries.push({
        sql: query,
        plans: planRows.map(r => String(r.detail ?? "")),
      });
    };

    const makeStatement = (bound: unknown[]): D1PreparedStatementLike => ({
      bind(...values: unknown[]): D1PreparedStatementLike {
        return makeStatement(values);
      },
      async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
        recordPlan(bound);
        const stmt = sqlite.prepare(query);
        const rows = stmt.all(...(bound as never[])) as Array<
          Record<string, unknown>
        >;
        return {
          results: rows.map(row => ({ ...row }) as T),
          success: true,
        };
      },
      async first<T = Record<string, unknown>>(
        colName?: string
      ): Promise<T | null> {
        recordPlan(bound);
        const stmt = sqlite.prepare(query);
        const row = stmt.get(...(bound as never[])) as
          | Record<string, unknown>
          | undefined;
        if (!row) return null;
        const plain = { ...row };
        if (colName !== undefined) {
          return (plain[colName] as T) ?? null;
        }
        return plain as T;
      },
      async run(): Promise<D1Result<never>> {
        const stmt = sqlite.prepare(query);
        stmt.run(...(bound as never[]));
        return { results: [], success: true };
      },
    });

    return makeStatement([]);
  }

  initSchema(): void {
    for (const sql of D1_SCHEMA_STATEMENTS) {
      this.sqlite.exec(sql);
    }
  }

  insertNews(item: {
    id: string;
    profile: NewsProfile;
    title: string;
    summary: string;
    url: string;
    publisher?: string;
    tags?: string[];
    effective_time: string;
    published_at?: string | null;
    collected_at?: string;
    score?: number;
    revision_no?: number;
    updated_at?: string;
  }): void {
    const tags = item.tags ?? [];
    this.sqlite
      .prepare(
        `INSERT INTO public_news (
          id, profile, title, summary, url, publisher,
          tags_json, tags_text, effective_time, published_at,
          collected_at, score, revision_no, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        item.profile,
        item.title,
        item.summary,
        item.url,
        item.publisher ?? "Example Publisher",
        JSON.stringify(tags),
        tags.join(" "),
        item.effective_time,
        item.published_at === undefined ? item.effective_time : item.published_at,
        item.collected_at ?? item.effective_time,
        item.score ?? 5,
        item.revision_no ?? 1,
        item.updated_at ?? item.effective_time
      );
  }

  close(): void {
    this.sqlite.close();
  }
}

function assertNoPublicNewsTableScan(records: ExecutedQueryRecord[]): void {
  assert.ok(records.length > 0, "Expected at least one executed query");
  for (const record of records) {
    for (const detail of record.plans) {
      // Bare "SCAN public_news" (or "SCAN public_news AS p") without "USING INDEX"
      // indicates a full table scan of public_news.
      const isBareScan =
        /\bSCAN (?:public_news|p)\b/.test(detail) &&
        !/\bUSING (?:COVERING )?INDEX\b/.test(detail) &&
        !/\bVIRTUAL TABLE\b/.test(detail);
      assert.equal(
        isBareScan,
        false,
        `Unexpected full table scan in EXPLAIN QUERY PLAN:\n  detail: ${detail}\n  sql: ${record.sql}`
      );
    }
  }
}

test("D1 schema creates tables, indexes, and FTS5 triggers that stay in sync across INSERT/UPDATE/DELETE", () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_1",
      profile: "tech-news",
      title: "Cloudflare D1 launches edge SQLite",
      summary: "Fast globally distributed SQLite database.",
      url: "https://example.com/d1",
      publisher: "Example Tech",
      tags: ["Cloudflare", "SQLite"],
      effective_time: "2026-12-31T10:00:00Z",
    });

    const afterInsert = (
      db.sqlite
        .prepare(
          `SELECT p.id FROM public_news_fts
           JOIN public_news p ON p.rowid = public_news_fts.rowid
           WHERE public_news_fts MATCH '"Cloudflare"'`
        )
        .all() as Array<{ id: string }>
    ).map(r => r.id);
    assert.deepEqual(afterInsert, ["evt_1"]);

    // UPDATE replaces old FTS entry with new terms
    db.sqlite
      .prepare(`UPDATE public_news SET title = ?, revision_no = 2 WHERE id = ?`)
      .run("Edge Workers SQLite Upgrade", "evt_1");

    const oldTermAfterUpdate = db.sqlite
      .prepare(
        `SELECT p.id FROM public_news_fts
         JOIN public_news p ON p.rowid = public_news_fts.rowid
         WHERE public_news_fts MATCH '"launches"'`
      )
      .all();
    assert.equal(oldTermAfterUpdate.length, 0);

    const newTermAfterUpdate = (
      db.sqlite
        .prepare(
          `SELECT p.id FROM public_news_fts
           JOIN public_news p ON p.rowid = public_news_fts.rowid
           WHERE public_news_fts MATCH '"Upgrade"'`
        )
        .all() as Array<{ id: string }>
    ).map(r => r.id);
    assert.deepEqual(newTermAfterUpdate, ["evt_1"]);

    // DELETE removes entry from FTS index
    db.sqlite.prepare(`DELETE FROM public_news WHERE id = ?`).run("evt_1");

    const afterDelete = db.sqlite
      .prepare(
        `SELECT p.id FROM public_news_fts
         JOIN public_news p ON p.rowid = public_news_fts.rowid
         WHERE public_news_fts MATCH '"Upgrade"'`
      )
      .all();
    assert.equal(afterDelete.length, 0);
  } finally {
    db.close();
  }
});

test("queryNewsMeta returns unknown defaults on empty sync_meta and parses populated global row", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    const emptyMeta = await queryNewsMeta(db);
    assert.deepEqual(emptyMeta, {
      last_synced_at: null,
      coverage: "unknown",
      total_count: 0,
      available_months: [],
    });

    db.sqlite
      .prepare(
        `INSERT INTO sync_meta (key, last_synced_at, coverage, total_count, available_months_json)
         VALUES ('global', ?, ?, ?, ?)`
      )
      .run(
        "2026-12-31T18:00:00Z",
        "complete",
        42,
        JSON.stringify(["2026-12", "2026-11"])
      );

    const populated = await queryNewsMeta(db);
    assert.deepEqual(populated, {
      last_synced_at: "2026-12-31T18:00:00Z",
      coverage: "complete",
      total_count: 42,
      available_months: ["2026-12", "2026-11"],
    });
  } finally {
    db.close();
  }
});

test("EXPLAIN QUERY PLAN verifies zero SCAN public_news across window, archive, cursor, and FTS5 search queries", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    for (let i = 1; i <= 10; i += 1) {
      const hour = String(i).padStart(2, "0");
      db.insertNews({
        id: `evt_${hour}`,
        profile: i % 2 === 0 ? "tech-news" : "ai-creator",
        title: `Story ${hour} about Cloudflare D1`,
        summary: `Summary ${hour} covering SQLite edge indexing.`,
        url: `https://example.com/story-${hour}`,
        tags: ["Cloudflare", i % 2 === 0 ? "Infra" : "AI"],
        effective_time: `2026-12-31T${hour}:00:00Z`,
      });
    }

    const cursor = encodeCursor({
      effective_time: "2026-12-31T08:00:00Z",
      id: "evt_08",
    });

    await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
    });
    await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
      profile: "tech-news",
      tag: "Infra",
      cursor,
      limit: 5,
    });
    await queryNewsArchive(db, {
      start: "2026-12-01T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
    });
    await queryNewsArchive(db, {
      start: "2026-12-01T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
      profile: "ai-creator",
      cursor,
      limit: 5,
    });
    await queryNewsSearch(db, {
      q: "Cloudflare edge",
      profile: "tech-news",
      start: "2026-12-01T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
      cursor,
      limit: 5,
    });
    await queryNewsSearch(db, {
      start: "2026-12-31T00:00:00Z",
      end: "2027-01-01T00:00:00Z",
      limit: 5,
    });
    await queryNewsSearch(db, {
      limit: 5,
    });

    assertNoPublicNewsTableScan(db.executedQueries);
  } finally {
    db.close();
  }
});

test("cursor pagination traverses all rows with timestamp ties without duplicates or drops", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    const rows: Array<{ id: string; time: string }> = [
      { id: "evt_b", time: "2026-12-31T12:00:00.000Z" },
      { id: "evt_a", time: "2026-12-31T12:00:00.000Z" },
      { id: "evt_c", time: "2026-12-31T12:00:00.000Z" },
      { id: "evt_d", time: "2026-12-31T11:00:00.000Z" },
      { id: "evt_e", time: "2026-12-31T10:00:00.000Z" },
    ];
    for (const r of rows) {
      db.insertNews({
        id: r.id,
        profile: "tech-blog",
        title: `Post ${r.id}`,
        summary: `Summary ${r.id}`,
        url: `https://example.com/${r.id}`,
        effective_time: r.time,
      });
    }

    const collected: string[] = [];
    let cursor: string | null = null;
    let pages = 0;

    while (true) {
      pages += 1;
      assert.ok(pages <= 10, "Pagination loop did not terminate");
      const page = await queryNewsWindow(db, {
        start: "2026-12-31T00:00:00Z",
        end: "2027-01-01T00:00:00Z",
        limit: 2,
        cursor,
      });
      collected.push(...page.items.map(item => item.id));
      if (!page.has_more) {
        assert.equal(page.next_cursor, null);
        break;
      }
      assert.ok(page.next_cursor);
      cursor = page.next_cursor;
    }

    // Ordered by effective_time DESC, id ASC
    assert.deepEqual(collected, ["evt_a", "evt_b", "evt_c", "evt_d", "evt_e"]);
    assert.equal(pages, 3);
  } finally {
    db.close();
  }
});

test("FTS5 search matches terms safely and never throws on special punctuation or operator injection", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_copper",
      profile: "finance-news",
      title: "特朗普对精炼铜加征15%关税，铜价飙升",
      summary: "美国宣布对精炼铜征收新关税，C++ 交易系统监测到大宗商品波动。",
      url: "https://coindesk.com/copper-tariff",
      publisher: "CoinDesk",
      tags: ["铜关税", "大宗商品"],
      effective_time: "2026-12-31T17:49:00Z",
      published_at: "2026-12-31T17:49:00Z",
      collected_at: "2026-12-31T18:08:00Z",
    });

    const zhMatch = await queryNewsSearch(db, { q: "铜关税" });
    assert.deepEqual(
      zhMatch.items.map(i => i.id),
      ["evt_copper"]
    );

    // Special punctuation / FTS5 operators must never cause SQLite syntax errors
    const hostileQueries = [
      '"unclosed quote',
      "C++",
      "title:copper OR NOT NEAR",
      "foo-bar (baz)^2",
      "*** ??? ---",
      '""""',
    ];
    for (const q of hostileQueries) {
      const res = await queryNewsSearch(db, { q });
      assert.ok(Array.isArray(res.items), `Failed on query: ${q}`);
    }

    // Punctuation-only query returns empty set instead of all rows
    const punctOnly = await queryNewsSearch(db, { q: "*** ???" });
    assert.deepEqual(punctOnly.items, []);
  } finally {
    db.close();
  }
});

test("isSafePublicHttpUrl blocks unsafe schemes, credentials, loopback, and private network hosts", () => {
  assert.equal(isSafePublicHttpUrl("https://example.com/news/1"), true);
  assert.equal(isSafePublicHttpUrl("http://news.ycombinator.com/item?id=1"), true);

  const unsafe = [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "https://user:pass@example.com/secret",
    "http://localhost:3000/admin",
    "http://sub.localhost/test",
    "http://printer.local/status",
    "http://127.0.0.1/secret",
    "http://0x7f000001/secret",
    "http://10.0.0.1/internal",
    "http://172.16.0.1/internal",
    "http://192.168.1.1/router",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/secret",
    "http://[::ffff:127.0.0.1]/secret",
    "http://[fd00::1]/internal",
    "not-a-url",
    "",
  ];
  for (const url of unsafe) {
    assert.equal(isSafePublicHttpUrl(url), false, `Should reject: ${url}`);
  }
});

test("Pages Functions end-to-end: 200 responses, Cache-Control headers, minimal fields, unsafe URL filtering, 400 and 503", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_safe",
      profile: "ai-creator",
      title: "Safe Public Story",
      summary: "Public summary text.",
      url: "https://example.com/safe",
      publisher: "AI Weekly",
      tags: ["LLM", "Agents"],
      effective_time: "2026-12-31T15:00:00Z",
      published_at: null,
      collected_at: "2026-12-31T15:00:00Z",
      score: 9.2,
      revision_no: 2,
      updated_at: "2026-12-31T15:05:00Z",
    });
    db.insertNews({
      id: "evt_unsafe_js",
      profile: "ai-creator",
      title: "Unsafe JS URL",
      summary: "Must be filtered out before response.",
      url: "javascript:alert(1)",
      effective_time: "2026-12-31T16:00:00Z",
    });
    db.insertNews({
      id: "evt_unsafe_loopback",
      profile: "ai-creator",
      title: "Unsafe Loopback URL",
      summary: "Must be filtered out before response.",
      url: "http://127.0.0.1:8080/internal",
      effective_time: "2026-12-31T16:01:00Z",
    });

    db.sqlite
      .prepare(
        `INSERT INTO sync_meta (key, last_synced_at, coverage, total_count, available_months_json)
         VALUES ('global', ?, ?, ?, ?)`
      )
      .run(
        "2026-12-31T18:00:00Z",
        "partial",
        1,
        JSON.stringify(["2026-12"])
      );

    // 1. GET /api/news/window — 200 OK, filters unsafe URLs, returns exact public fields
    const windowRes = await windowGet({
      request: new Request(
        "https://monicasite.test/api/news/window?start=2026-12-31T00:00:00Z&end=2027-01-01T00:00:00Z&profile=ai-creator"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(windowRes.status, 200);
    assert.equal(
      windowRes.headers.get("Cache-Control"),
      "public, max-age=30, s-maxage=60"
    );
    assert.match(
      windowRes.headers.get("Content-Type") ?? "",
      /^application\/json/
    );
    const windowJson = (await windowRes.json()) as {
      items: Array<Record<string, unknown>>;
      has_more: boolean;
      next_cursor: string | null;
    };
    assert.equal(windowJson.items.length, 1);
    assert.deepEqual(Object.keys(windowJson.items[0]!).sort(), [
      "collected_at",
      "effective_time",
      "id",
      "profile",
      "published_at",
      "publisher",
      "revision_no",
      "score",
      "summary",
      "tags",
      "title",
      "updated_at",
      "url",
    ]);
    assert.equal(windowJson.items[0]?.id, "evt_safe");
    assert.equal(windowJson.items[0]?.published_at, null);

    // 2. GET /api/news/archive — 200 OK within 32d, 400 when > 32d
    const archiveOk = await archiveGet({
      request: new Request(
        "https://monicasite.test/api/news/archive?start=2026-12-01T00:00:00Z&end=2027-01-01T00:00:00Z"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(archiveOk.status, 200);
    assert.equal(
      archiveOk.headers.get("Cache-Control"),
      "public, max-age=30, s-maxage=60"
    );

    const archiveTooWide = await archiveGet({
      request: new Request(
        "https://monicasite.test/api/news/archive?start=2026-11-01T00:00:00Z&end=2027-01-01T00:00:00Z"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(archiveTooWide.status, 400);
    assert.equal(archiveTooWide.headers.get("Cache-Control"), "no-store");

    // 3. GET /api/news/search — 200 OK on FTS match, 400 on half-range (start without end)
    const searchOk = await searchGet({
      request: new Request(
        "https://monicasite.test/api/news/search?q=Agents&profile=ai-creator"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(searchOk.status, 200);
    const searchJson = (await searchOk.json()) as {
      items: Array<{ id: string }>;
    };
    assert.deepEqual(
      searchJson.items.map(i => i.id),
      ["evt_safe"]
    );

    const searchHalfRange = await searchGet({
      request: new Request(
        "https://monicasite.test/api/news/search?q=Agents&start=2026-12-01T00:00:00Z"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(searchHalfRange.status, 400);
    assert.equal(searchHalfRange.headers.get("Cache-Control"), "no-store");

    // 4. GET /api/news/meta — 200 OK
    const metaOk = await metaGet({
      request: new Request("https://monicasite.test/api/news/meta"),
      env: { NEWS_DB: db },
    });
    assert.equal(metaOk.status, 200);
    assert.equal(
      metaOk.headers.get("Cache-Control"),
      "public, max-age=30, s-maxage=60"
    );
    const metaJson = (await metaOk.json()) as Record<string, unknown>;
    assert.deepEqual(metaJson, {
      last_synced_at: "2026-12-31T18:00:00Z",
      coverage: "partial",
      total_count: 1,
      available_months: ["2026-12"],
    });

    // 5. Invalid params -> 400 with no-store
    const invalidUrls = [
      "https://monicasite.test/api/news/window?start=2026-02-30T00:00:00Z&end=2026-03-01T00:00:00Z",
      "https://monicasite.test/api/news/window?start=2026-12-31T10:00:00Z&end=2026-12-31T10:00:00Z",
      "https://monicasite.test/api/news/window?start=2026-12-31T00:00:00Z&end=2027-01-01T00:00:00Z&profile=invalid",
      "https://monicasite.test/api/news/window?start=2026-12-31T00:00:00Z&end=2027-01-01T00:00:00Z&limit=101",
      "https://monicasite.test/api/news/window?start=2026-12-31T00:00:00Z&end=2027-01-01T00:00:00Z&cursor=!!!bad!!!",
    ];
    for (const url of invalidUrls) {
      const res = await windowGet({
        request: new Request(url),
        env: { NEWS_DB: db },
      });
      assert.equal(res.status, 400, `Expected 400 for ${url}`);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
    }

    // 6. Missing NEWS_DB -> 503 with no-store
    for (const handler of [windowGet, archiveGet, searchGet, metaGet]) {
      const res = await handler({
        request: new Request(
          "https://monicasite.test/api/news/meta?start=2026-12-31T00:00:00Z&end=2027-01-01T00:00:00Z"
        ),
        env: {},
      });
      assert.equal(res.status, 503);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      const errBody = (await res.json()) as {
        error: { code: string; message: string };
      };
      assert.equal(errBody.error.code, "DB_UNAVAILABLE");
    }
  } finally {
    db.close();
  }
});

test("queryNewsWindow rejects oversized >168h spans with NewsApiError(400)", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();
    await assert.rejects(
      () =>
        queryNewsWindow(db, {
          start: "2026-12-01T00:00:00Z",
          end: "2026-12-08T00:00:01Z",
        }),
      (err: unknown) =>
        err instanceof NewsApiError &&
        err.status === 400 &&
        err.code === "RANGE_TOO_LARGE"
    );
  } finally {
    db.close();
  }
});

test("canonical fixed-width .sssZ timestamps prevent SQLite lexicographical boundary bugs", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_before_start",
      profile: "tech-news",
      title: "At 08:00:00.000Z on Dec 31",
      summary: "Must be excluded when start is 2026-12-31T08:00:00.456Z.",
      url: "https://example.com/dec31",
      effective_time: "2026-12-31T08:00:00.000Z",
    });
    db.insertNews({
      id: "evt_before_end",
      profile: "tech-news",
      title: "At 08:00:00.000Z on Jan 01",
      summary: "Must be included when end is 2027-01-01T08:00:00.456Z.",
      url: "https://example.com/jan01",
      effective_time: "2027-01-01T08:00:00.000Z",
    });

    // Sub-second window bounds
    const fracRes = await queryNewsWindow(db, {
      start: "2026-12-31T08:00:00.456Z",
      end: "2027-01-01T08:00:00.456Z",
    });
    assert.deepEqual(
      fracRes.items.map(i => i.id),
      ["evt_before_end"]
    );

    // Second-only window bounds normalize to .000Z: [Dec31 08:00:00.000Z, Jan01 08:00:00.000Z)
    const secRes = await queryNewsWindow(db, {
      start: "2026-12-31T08:00:00Z",
      end: "2027-01-01T08:00:00Z",
    });
    assert.deepEqual(
      secRes.items.map(i => i.id),
      ["evt_before_start"]
    );
  } finally {
    db.close();
  }
});
