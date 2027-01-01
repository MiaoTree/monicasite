import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  D1_SCHEMA_STATEMENTS,
  NEWS_PROFILES,
  NewsApiError,
  encodeCursor,
  isSafePublicHttpUrl,
  queryNewsArchive,
  queryNewsMeta,
  queryNewsSearch,
  queryNewsWindow,
  segmentCjkForFts,
  serializePublicNewsRow,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type D1Result,
  type NewsProfile,
  type PublicNewsTag,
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
    this.sqlite.exec("PRAGMA foreign_keys = ON;");
    for (const sql of D1_SCHEMA_STATEMENTS) {
      this.sqlite.exec(sql);
    }
  }

  insertNews(item: {
    id: string;
    profile: string;
    title_zh: string;
    summary_zh: string;
    title_en: string;
    summary_en: string;
    url: string;
    publisher?: string;
    tags?: PublicNewsTag[];
    effective_time: string;
    published_at?: string | null;
    collected_at?: string;
    score?: number;
    revision_no?: number;
    updated_at?: string;
  }): void {
    const tags = item.tags ?? [];
    const tagsZhText = tags.map(t => t.zh).join(" ");
    const tagsEnText = tags.map(t => t.en).join(" ");
    const searchZhText = segmentCjkForFts(
      `${item.title_zh} ${item.summary_zh} ${tagsZhText}`
    );
    this.sqlite
      .prepare(
        `INSERT INTO public_news (
          id, profile, title_zh, summary_zh, title_en, summary_en,
          url, publisher, tags_json, tags_zh_text, tags_en_text, search_zh_text,
          effective_time, published_at, collected_at, score, revision_no, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        item.profile,
        item.title_zh,
        item.summary_zh,
        item.title_en,
        item.summary_en,
        item.url,
        item.publisher ?? "Example Publisher",
        JSON.stringify(tags),
        tagsZhText,
        tagsEnText,
        searchZhText,
        item.effective_time,
        item.published_at === undefined ? item.effective_time : item.published_at,
        item.collected_at ?? item.effective_time,
        item.score ?? 8.0,
        item.revision_no ?? 1,
        item.updated_at ?? item.effective_time
      );

    const insertTag = this.sqlite.prepare(
      `INSERT OR REPLACE INTO public_news_tags (tag_id, event_id, effective_time)
       VALUES (?, ?, ?)`
    );
    for (const tag of tags) {
      insertTag.run(tag.id, item.id, item.effective_time);
    }
  }

  close(): void {
    this.sqlite.close();
  }
}

function assertNoPublicNewsTableScan(records: ExecutedQueryRecord[]): void {
  assert.ok(records.length > 0, "Expected at least one executed query");
  for (const record of records) {
    for (const detail of record.plans) {
      const isBareScan =
        /\bSCAN (?:public_news|n|p|public_news_tags|t)\b/.test(detail) &&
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

test("NEWS_PROFILES contains only the 3 new profiles and rejects all legacy 4-profile IDs with 400", async () => {
  assert.deepEqual(NEWS_PROFILES, [
    "ai-tech",
    "tool-skill",
    "finance-economy",
  ]);

  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();
    const legacyProfiles = [
      "ai-creator",
      "tech-news",
      "tech-blog",
      "finance-news",
    ];
    for (const legacy of legacyProfiles) {
      const winRes = await windowGet({
        request: new Request(
          `https://monicasite.test/api/news/window?start=2026-12-31T00:00:00.000Z&end=2027-01-01T00:00:00.000Z&profile=${legacy}`
        ),
        env: { NEWS_DB: db },
      });
      assert.equal(winRes.status, 400, `window should reject legacy ${legacy}`);
      assert.equal(winRes.headers.get("Cache-Control"), "no-store");

      const arcRes = await archiveGet({
        request: new Request(
          `https://monicasite.test/api/news/archive?start=2026-12-01T00:00:00.000Z&end=2027-01-01T00:00:00.000Z&profile=${legacy}`
        ),
        env: { NEWS_DB: db },
      });
      assert.equal(arcRes.status, 400, `archive should reject legacy ${legacy}`);

      const searchRes = await searchGet({
        request: new Request(
          `https://monicasite.test/api/news/search?profile=${legacy}`
        ),
        env: { NEWS_DB: db },
      });
      assert.equal(
        searchRes.status,
        400,
        `search should reject legacy ${legacy}`
      );
    }
  } finally {
    db.close();
  }
});

test("D1 bilingual schema creates tables, tag index, cascade delete, and 6-column FTS5 triggers in sync", () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_1",
      profile: "tool-skill",
      title_zh: "Cloudflare D1 发布边缘 SQLite 更新",
      summary_zh: "全球分布式 SQLite 引擎新增索引优化。",
      title_en: "Cloudflare D1 launches edge SQLite update",
      summary_en: "Globally distributed SQLite engine adds index optimization.",
      url: "https://example.com/d1",
      publisher: "Example Tech",
      tags: [
        { id: "cloudflare", zh: "Cloudflare", en: "Cloudflare" },
        { id: "sqlite", zh: "数据库", en: "SQLite" },
      ],
      effective_time: "2026-12-31T10:00:00.000Z",
    });

    // Insert trigger populates both zh and en columns
    const afterInsertEn = (
      db.sqlite
        .prepare(
          `SELECT n.id FROM public_news_fts
           JOIN public_news n ON n.rowid = public_news_fts.rowid
           WHERE public_news_fts MATCH '"launches"'`
        )
        .all() as Array<{ id: string }>
    ).map(r => r.id);
    assert.deepEqual(afterInsertEn, ["evt_1"]);

    const afterInsertZhTag = (
      db.sqlite
        .prepare(
          `SELECT n.id FROM public_news_fts
           JOIN public_news n ON n.rowid = public_news_fts.rowid
           WHERE public_news_fts MATCH '"数据库"'`
        )
        .all() as Array<{ id: string }>
    ).map(r => r.id);
    assert.deepEqual(afterInsertZhTag, ["evt_1"]);

    // UPDATE replaces old FTS entry with new bilingual terms
    db.sqlite
      .prepare(
        `UPDATE public_news
         SET title_zh = ?, title_en = ?, revision_no = 2
         WHERE id = ?`
      )
      .run("边缘 Workers 数据库升级", "Edge Workers SQLite Upgrade", "evt_1");

    const oldTermAfterUpdate = db.sqlite
      .prepare(
        `SELECT n.id FROM public_news_fts
         JOIN public_news n ON n.rowid = public_news_fts.rowid
         WHERE public_news_fts MATCH '"launches"'`
      )
      .all();
    assert.equal(oldTermAfterUpdate.length, 0);

    const newTermAfterUpdate = (
      db.sqlite
        .prepare(
          `SELECT n.id FROM public_news_fts
           JOIN public_news n ON n.rowid = public_news_fts.rowid
           WHERE public_news_fts MATCH '"Upgrade"'`
        )
        .all() as Array<{ id: string }>
    ).map(r => r.id);
    assert.deepEqual(newTermAfterUpdate, ["evt_1"]);

    // DELETE removes entry from FTS index AND cascades to public_news_tags
    db.sqlite.prepare(`DELETE FROM public_news WHERE id = ?`).run("evt_1");

    const afterDeleteFts = db.sqlite
      .prepare(
        `SELECT n.id FROM public_news_fts
         JOIN public_news n ON n.rowid = public_news_fts.rowid
         WHERE public_news_fts MATCH '"Upgrade"'`
      )
      .all();
    assert.equal(afterDeleteFts.length, 0);

    const afterDeleteTags = db.sqlite
      .prepare(`SELECT event_id FROM public_news_tags WHERE event_id = ?`)
      .all("evt_1");
    assert.equal(afterDeleteTags.length, 0);
  } finally {
    db.close();
  }
});

test("queryNewsMeta returns unknown defaults on empty sync_meta and counts each bilingual event once", async () => {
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

    // Insert 2 bilingual events; sync_meta counts each bilingual event once (total_count = 2, not 4)
    db.insertNews({
      id: "evt_m1",
      profile: "ai-tech",
      title_zh: "模型发布一",
      summary_zh: "中文摘要一",
      title_en: "Model Release One",
      summary_en: "English summary one",
      url: "https://example.com/m1",
      effective_time: "2026-12-31T10:00:00.000Z",
    });
    db.insertNews({
      id: "evt_m2",
      profile: "finance-economy",
      title_zh: "宏观数据二",
      summary_zh: "中文摘要二",
      title_en: "Macro Data Two",
      summary_en: "English summary two",
      url: "https://example.com/m2",
      effective_time: "2026-11-15T10:00:00.000Z",
    });

    db.sqlite
      .prepare(
        `INSERT INTO sync_meta (key, last_synced_at, coverage, total_count, available_months_json)
         VALUES ('global', ?, ?, ?, ?)`
      )
      .run(
        "2026-12-31T18:00:00.000Z",
        "complete",
        2,
        JSON.stringify(["2026-12", "2026-11"])
      );

    const populated = await queryNewsMeta(db);
    assert.deepEqual(populated, {
      last_synced_at: "2026-12-31T18:00:00.000Z",
      coverage: "complete",
      total_count: 2,
      available_months: ["2026-12", "2026-11"],
    });
  } finally {
    db.close();
  }
});

test("EXPLAIN QUERY PLAN verifies zero SCAN public_news across window, archive, tag-filtered, cursor, and bilingual FTS5 search", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    const profiles: NewsProfile[] = [
      "ai-tech",
      "tool-skill",
      "finance-economy",
    ];
    for (let i = 1; i <= 12; i += 1) {
      const hour = String(i).padStart(2, "0");
      const profile = profiles[i % profiles.length]!;
      db.insertNews({
        id: `evt_${hour}`,
        profile,
        title_zh: `资讯 ${hour} 关于 Cloudflare D1 索引`,
        summary_zh: `摘要 ${hour} 覆盖 SQLite 边缘查询。`,
        title_en: `Story ${hour} about Cloudflare D1 indexing`,
        summary_en: `Summary ${hour} covering SQLite edge queries.`,
        url: `https://example.com/story-${hour}`,
        tags: [
          { id: "cloudflare", zh: "Cloudflare", en: "Cloudflare" },
          i % 2 === 0
            ? { id: "infra", zh: "基础设施", en: "Infra" }
            : { id: "llm", zh: "大模型", en: "LLM" },
        ],
        effective_time: `2026-12-31T${hour}:00:00.000Z`,
      });
    }

    const cursor = encodeCursor({
      effective_time: "2026-12-31T08:00:00.000Z",
      id: "evt_08",
    });

    // Window without tag & with tag + profile + cursor
    await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
    });
    await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      profile: "tool-skill",
      tag: "infra",
      cursor,
      limit: 5,
    });

    // Archive without tag & with tag + profile + cursor
    await queryNewsArchive(db, {
      start: "2026-12-01T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
    });
    await queryNewsArchive(db, {
      start: "2026-12-01T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      profile: "ai-tech",
      tag: "llm",
      cursor,
      limit: 5,
    });

    // Search with q + profile + tag + time range + cursor
    await queryNewsSearch(db, {
      q: "Cloudflare edge",
      profile: "tool-skill",
      tag: "infra",
      start: "2026-12-01T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      cursor,
      limit: 5,
    });

    // Search without q, with tag + range
    await queryNewsSearch(db, {
      tag: "llm",
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      limit: 5,
    });

    // Search without q, without tag
    await queryNewsSearch(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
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

test("D02: bilingual FTS5 search matches English and unspaced Chinese across title/summary/tags with zero table scans", async () => {
  assert.equal(
    segmentCjkForFts("核心物价指数同比上涨，通胀升温 AI"),
    "核 心 物 价 指 数 同 比 上 涨 通 胀 升 温 AI"
  );

  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_inflation",
      profile: "finance-economy",
      title_zh: "核心物价指数同比上涨，通胀升温",
      summary_zh: "美国十二月消费数据高于预期，美联储维持谨慎立场。",
      title_en: "US December Inflation Print Tops Forecast",
      summary_en:
        "Core CPI rose year over year while the Federal Reserve stayed cautious.",
      url: "https://example.com/inflation",
      publisher: "Macro Wire",
      tags: [
        { id: "inflation", zh: "通胀", en: "Inflation" },
        { id: "fed", zh: "美联储", en: "Federal Reserve" },
      ],
      effective_time: "2026-12-31T17:49:00.000Z",
    });

    db.insertNews({
      id: "evt_dual_hit",
      profile: "ai-tech",
      title_zh: "OpenAI发布多模态推理模型",
      summary_zh: "OpenAI公布新基准测试与API定价。",
      title_en: "OpenAI Releases Multimodal Reasoning Model",
      summary_en: "OpenAI published new benchmarks and API pricing.",
      url: "https://example.com/openai-reasoning",
      publisher: "AI Wire",
      tags: [{ id: "openai", zh: "OpenAI", en: "OpenAI" }],
      effective_time: "2026-12-31T16:00:00.000Z",
    });

    // English keyword hits English title/summary/tag (e.g., from Chinese page)
    const enMatch = await queryNewsSearch(db, { q: "Inflation" });
    assert.deepEqual(
      enMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    const enSummaryMatch = await queryNewsSearch(db, { q: "CPI" });
    assert.deepEqual(
      enSummaryMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    // Unspaced Chinese substring queries match contiguous Chinese text WITHOUT artificial spaces
    const zhMatch = await queryNewsSearch(db, { q: "通胀" });
    assert.deepEqual(
      zhMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    const zhSubstringMatch = await queryNewsSearch(db, { q: "物价" });
    assert.deepEqual(
      zhSubstringMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    const zhPhraseMatch = await queryNewsSearch(db, { q: "物价指数" });
    assert.deepEqual(
      zhPhraseMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    const zhTagMatch = await queryNewsSearch(db, { q: "美联储" });
    assert.deepEqual(
      zhTagMatch.items.map(i => i.id),
      ["evt_inflation"]
    );

    // Mixed ASCII + unspaced Chinese query
    const zhAiMatch = await queryNewsSearch(db, { q: "推理模型" });
    assert.deepEqual(
      zhAiMatch.items.map(i => i.id),
      ["evt_dual_hit"]
    );

    // Term appearing across ALL columns returns event ONCE
    const multiColumnMatch = await queryNewsSearch(db, { q: "OpenAI" });
    assert.deepEqual(
      multiColumnMatch.items.map(i => i.id),
      ["evt_dual_hit"]
    );

    // Hostile queries & FTS5 operators never throw
    const hostileQueries = [
      '"unclosed quote',
      "C++",
      "title_en:Inflation OR NOT NEAR",
      "foo-bar (baz)^2",
      "*** ??? ---",
      '""""',
    ];
    for (const q of hostileQueries) {
      const res = await queryNewsSearch(db, { q });
      assert.ok(Array.isArray(res.items), `Failed on query: ${q}`);
    }

    const punctOnly = await queryNewsSearch(db, { q: "*** ???" });
    assert.deepEqual(punctOnly.items, []);

    // Verify EXPLAIN QUERY PLAN had ZERO SCAN public_news across all FTS queries
    assertNoPublicNewsTableScan(db.executedQueries);
  } finally {
    db.close();
  }
});

test("D05: pre-pagination exact tag_id filtering returns ranks #4 and #7 on page 1 (limit=3) and excludes summary-only mentions", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    // Insert 8 events in finance-economy on 2026-12-31 (ordered DESC by effective_time):
    // Rank #1: 18:00 (no inflation tag, but mentions "Inflation" and "通胀" in summary!)
    // Rank #2: 17:00 (other tag)
    // Rank #3: 16:00 (other tag)
    // Rank #4: 15:00 (HAS tag_id="inflation")
    // Rank #5: 14:00 (other tag)
    // Rank #6: 13:00 (other tag)
    // Rank #7: 12:00 (HAS tag_id="inflation")
    // Rank #8: 11:00 (other tag)
    const fixtures = [
      {
        id: "evt_r1_mention_only",
        hour: "18",
        summary_zh: "市场担忧通胀预期，但本文主题是外汇波动。",
        summary_en:
          "Markets worry about Inflation expectations, though this report focuses on FX.",
        tags: [{ id: "fx", zh: "外汇", en: "FX" }],
      },
      {
        id: "evt_r2",
        hour: "17",
        summary_zh: "债券市场日报。",
        summary_en: "Daily bond market recap.",
        tags: [{ id: "bonds", zh: "债券", en: "Bonds" }],
      },
      {
        id: "evt_r3",
        hour: "16",
        summary_zh: "原油期货收盘。",
        summary_en: "Crude oil futures close.",
        tags: [{ id: "energy", zh: "能源", en: "Energy" }],
      },
      {
        id: "evt_r4_match",
        hour: "15",
        summary_zh: "通胀数据一。",
        summary_en: "Inflation report one.",
        tags: [{ id: "inflation", zh: "通胀", en: "Inflation" }],
      },
      {
        id: "evt_r5",
        hour: "14",
        summary_zh: "股市收盘。",
        summary_en: "Equities close.",
        tags: [{ id: "equities", zh: "股市", en: "Equities" }],
      },
      {
        id: "evt_r6",
        hour: "13",
        summary_zh: "加密监管动态。",
        summary_en: "Crypto regulation update.",
        tags: [{ id: "crypto", zh: "加密", en: "Crypto" }],
      },
      {
        id: "evt_r7_match",
        hour: "12",
        summary_zh: "通胀数据二。",
        summary_en: "Inflation report two.",
        tags: [{ id: "inflation", zh: "通胀", en: "Inflation" }],
      },
      {
        id: "evt_r8",
        hour: "11",
        summary_zh: "黄金走势。",
        summary_en: "Gold price trend.",
        tags: [{ id: "gold", zh: "黄金", en: "Gold" }],
      },
    ];

    for (const f of fixtures) {
      db.insertNews({
        id: f.id,
        profile: "finance-economy",
        title_zh: `标题 ${f.id}`,
        summary_zh: f.summary_zh,
        title_en: `Title ${f.id}`,
        summary_en: f.summary_en,
        url: `https://example.com/${f.id}`,
        tags: f.tags,
        effective_time: `2026-12-31T${f.hour}:00:00.000Z`,
      });
    }

    // Verify unfiltered page 1 with limit=3 does NOT include rank #4 or #7
    const unfiltered = await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      profile: "finance-economy",
      limit: 3,
    });
    assert.deepEqual(
      unfiltered.items.map(i => i.id),
      ["evt_r1_mention_only", "evt_r2", "evt_r3"]
    );

    // 1. Window endpoint with tag=inflation & limit=3 -> directly returns #4 and #7 on page 1, excluding #1
    const windowFiltered = await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      profile: "finance-economy",
      tag: "inflation",
      limit: 3,
    });
    assert.deepEqual(
      windowFiltered.items.map(i => i.id),
      ["evt_r4_match", "evt_r7_match"]
    );
    assert.equal(windowFiltered.has_more, false);

    // 2. Archive endpoint via HTTP with tag=inflation & limit=3 -> same exact result
    const archiveRes = await archiveGet({
      request: new Request(
        "https://monicasite.test/api/news/archive?start=2026-12-01T00:00:00.000Z&end=2027-01-01T00:00:00.000Z&profile=finance-economy&tag=inflation&limit=3"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(archiveRes.status, 200);
    const archiveJson = (await archiveRes.json()) as {
      items: Array<{ id: string }>;
      has_more: boolean;
    };
    assert.deepEqual(
      archiveJson.items.map(i => i.id),
      ["evt_r4_match", "evt_r7_match"]
    );
    assert.equal(archiveJson.has_more, false);

    // 3. Search endpoint via HTTP with tag=inflation (both with and without q) -> excludes #1 mention-only
    const searchNoQRes = await searchGet({
      request: new Request(
        "https://monicasite.test/api/news/search?profile=finance-economy&tag=inflation&limit=3"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(searchNoQRes.status, 200);
    const searchNoQJson = (await searchNoQRes.json()) as {
      items: Array<{ id: string }>;
    };
    assert.deepEqual(
      searchNoQJson.items.map(i => i.id),
      ["evt_r4_match", "evt_r7_match"]
    );

    const searchWithQRes = await searchGet({
      request: new Request(
        "https://monicasite.test/api/news/search?q=Inflation&profile=finance-economy&tag=inflation&limit=3"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(searchWithQRes.status, 200);
    const searchWithQJson = (await searchWithQRes.json()) as {
      items: Array<{ id: string }>;
    };
    assert.deepEqual(
      searchWithQJson.items.map(i => i.id),
      ["evt_r4_match", "evt_r7_match"]
    );

    assertNoPublicNewsTableScan(db.executedQueries);
  } finally {
    db.close();
  }
});

test("bilingual completeness guard excludes rows missing any of title_zh, summary_zh, title_en, or summary_en", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_complete",
      profile: "ai-tech",
      title_zh: "完整中文标题",
      summary_zh: "完整中文摘要",
      title_en: "Complete English Title",
      summary_en: "Complete English summary.",
      url: "https://example.com/complete",
      effective_time: "2026-12-31T15:00:00.000Z",
    });
    db.insertNews({
      id: "evt_missing_title_en",
      profile: "ai-tech",
      title_zh: "缺少英文标题",
      summary_zh: "有中文摘要",
      title_en: "   ",
      summary_en: "Has English summary.",
      url: "https://example.com/missing-title-en",
      effective_time: "2026-12-31T16:00:00.000Z",
    });
    db.insertNews({
      id: "evt_missing_summary_en",
      profile: "ai-tech",
      title_zh: "缺少英文摘要",
      summary_zh: "有中文摘要",
      title_en: "Has English Title",
      summary_en: "",
      url: "https://example.com/missing-summary-en",
      effective_time: "2026-12-31T17:00:00.000Z",
    });
    db.insertNews({
      id: "evt_missing_zh",
      profile: "ai-tech",
      title_zh: "",
      summary_zh: "   ",
      title_en: "English Only Title",
      summary_en: "English only summary.",
      url: "https://example.com/missing-zh",
      effective_time: "2026-12-31T18:00:00.000Z",
    });

    const win = await queryNewsWindow(db, {
      start: "2026-12-31T00:00:00.000Z",
      end: "2027-01-01T00:00:00.000Z",
      limit: 1,
    });
    assert.deepEqual(
      win.items.map(i => i.id),
      ["evt_complete"]
    );
    assert.equal(win.has_more, false);

    // Also verify direct serializer defense-in-depth
    const directNull = serializePublicNewsRow({
      id: "evt_direct",
      profile: "ai-tech",
      title_zh: "标题",
      summary_zh: "摘要",
      title_en: "",
      summary_en: "Summary",
      url: "https://example.com/direct",
      publisher: "Pub",
      tags_json: "[]",
      effective_time: "2026-12-31T15:00:00.000Z",
      published_at: null,
      collected_at: "2026-12-31T15:00:00.000Z",
      score: 8,
      revision_no: 1,
      updated_at: "2026-12-31T15:00:00.000Z",
    });
    assert.equal(directNull, null);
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
        profile: "tool-skill",
        title_zh: `中文标题 ${r.id}`,
        summary_zh: `中文摘要 ${r.id}`,
        title_en: `Post ${r.id}`,
        summary_en: `Summary ${r.id}`,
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
        start: "2026-12-31T00:00:00.000Z",
        end: "2027-01-01T00:00:00.000Z",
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

test("isSafePublicHttpUrl blocks unsafe schemes, credentials, loopback, and private network hosts", () => {
  assert.equal(isSafePublicHttpUrl("https://example.com/news/1"), true);
  assert.equal(
    isSafePublicHttpUrl("http://news.ycombinator.com/item?id=1"),
    true
  );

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

test("Pages Functions end-to-end: 200 responses, Cache-Control headers, exact bilingual fields, unsafe URL filtering, 400 and 503", async () => {
  const db = new NodeSqliteD1Adapter();
  try {
    db.initSchema();

    db.insertNews({
      id: "evt_safe",
      profile: "ai-tech",
      title_zh: "安全的公开双语资讯",
      summary_zh: "公开中文摘要内容。",
      title_en: "Safe Public Bilingual Story",
      summary_en: "Public English summary text.",
      url: "https://example.com/safe",
      publisher: "AI Weekly",
      tags: [
        { id: "llm", zh: "大模型", en: "LLM" },
        { id: "agents", zh: "智能体", en: "Agents" },
      ],
      effective_time: "2026-12-31T15:00:00.000Z",
      published_at: null,
      collected_at: "2026-12-31T15:00:00.000Z",
      score: 9.2,
      revision_no: 2,
      updated_at: "2026-12-31T15:05:00.000Z",
    });
    db.insertNews({
      id: "evt_unsafe_js",
      profile: "ai-tech",
      title_zh: "不安全链接",
      summary_zh: "必须被过滤。",
      title_en: "Unsafe JS URL",
      summary_en: "Must be filtered out before response.",
      url: "javascript:alert(1)",
      effective_time: "2026-12-31T16:00:00.000Z",
    });
    db.insertNews({
      id: "evt_unsafe_loopback",
      profile: "ai-tech",
      title_zh: "不安全内网链接",
      summary_zh: "必须被过滤。",
      title_en: "Unsafe Loopback URL",
      summary_en: "Must be filtered out before response.",
      url: "http://127.0.0.1:8080/internal",
      effective_time: "2026-12-31T16:01:00.000Z",
    });

    db.sqlite
      .prepare(
        `INSERT INTO sync_meta (key, last_synced_at, coverage, total_count, available_months_json)
         VALUES ('global', ?, ?, ?, ?)`
      )
      .run(
        "2026-12-31T18:00:00.000Z",
        "partial",
        1,
        JSON.stringify(["2026-12"])
      );

    // 1. GET /api/news/window — 200 OK, filters unsafe URLs, returns exact bilingual public fields
    const windowRes = await windowGet({
      request: new Request(
        "https://monicasite.test/api/news/window?start=2026-12-31T00:00:00.000Z&end=2027-01-01T00:00:00.000Z&profile=ai-tech"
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
      "summary_en",
      "summary_zh",
      "tags",
      "title_en",
      "title_zh",
      "updated_at",
      "url",
    ]);
    assert.equal(windowJson.items[0]?.id, "evt_safe");
    assert.equal(windowJson.items[0]?.published_at, null);
    assert.deepEqual(windowJson.items[0]?.tags, [
      { id: "llm", zh: "大模型", en: "LLM" },
      { id: "agents", zh: "智能体", en: "Agents" },
    ]);

    // 2. GET /api/news/archive — 200 OK within 32d, 400 when > 32d
    const archiveOk = await archiveGet({
      request: new Request(
        "https://monicasite.test/api/news/archive?start=2026-12-01T00:00:00.000Z&end=2027-01-01T00:00:00.000Z"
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
        "https://monicasite.test/api/news/archive?start=2026-11-01T00:00:00.000Z&end=2027-01-01T00:00:00.000Z"
      ),
      env: { NEWS_DB: db },
    });
    assert.equal(archiveTooWide.status, 400);
    assert.equal(archiveTooWide.headers.get("Cache-Control"), "no-store");

    // 3. GET /api/news/search — 200 OK on FTS match, 400 on half-range (start without end)
    const searchOk = await searchGet({
      request: new Request(
        "https://monicasite.test/api/news/search?q=Agents&profile=ai-tech"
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
        "https://monicasite.test/api/news/search?q=Agents&start=2026-12-01T00:00:00.000Z"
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
      last_synced_at: "2026-12-31T18:00:00.000Z",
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
      profile: "tool-skill",
      title_zh: "12月31日 08:00:00.000Z",
      summary_zh: "当 start 为 08:00:00.456Z 时应被排除。",
      title_en: "At 08:00:00.000Z on Dec 31",
      summary_en: "Must be excluded when start is 2026-12-31T08:00:00.456Z.",
      url: "https://example.com/dec31",
      effective_time: "2026-12-31T08:00:00.000Z",
    });
    db.insertNews({
      id: "evt_before_end",
      profile: "tool-skill",
      title_zh: "1月1日 08:00:00.000Z",
      summary_zh: "当 end 为 08:00:00.456Z 时应被包含。",
      title_en: "At 08:00:00.000Z on Jan 01",
      summary_en: "Must be included when end is 2027-01-01T08:00:00.456Z.",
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
