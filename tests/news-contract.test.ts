import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseNewsSnapshot, validatePublicHttpUrl } from "../src/utils/newsSchema.ts";
import {
  buildNewsStoreFromSnapshot,
  expandHomePath,
  getNewsStore,
} from "../src/utils/news.ts";
import os from "node:os";
import {
  filterAndSortNewsRecords,
  selectInitialMonths,
} from "../src/utils/newsSearchLogic.ts";

const samplePath = path.resolve(
  process.cwd(),
  "tests/fixtures/news.v1.sample.json"
);
const emptyPath = path.resolve(
  process.cwd(),
  "tests/fixtures/news.v1.empty.json"
);

const sampleJson = JSON.parse(fs.readFileSync(samplePath, "utf8"));
const emptyJson = JSON.parse(fs.readFileSync(emptyPath, "utf8"));

function clone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

test("accepts contract v1 sample and builds store & hashed monthly index", () => {
  const parsed = parseNewsSnapshot(sampleJson);
  const store = buildNewsStoreFromSnapshot(parsed, true);

  assert.equal(store.currentIssueDate, "2026-12-29");
  assert.equal(store.featuredEvents.length, 1);
  assert.equal(store.featuredEvents[0].id, "evt_demo1");
  assert.equal(store.featuredEvents[0].latest.revision, 2);
  assert.equal(store.progressEvents.length, 0);
  assert.equal(store.months.length, 1);
  assert.equal(store.months[0], "2026-12");
  assert.match(store.manifest.months[0].file, /^2026-12\.[a-f0-9]{8}\.json$/);
});

test("accepts valid empty snapshot after last retraction", () => {
  const parsed = parseNewsSnapshot(emptyJson);
  const store = buildNewsStoreFromSnapshot(parsed, true);
  assert.equal(store.events.length, 0);
  assert.equal(store.issues.length, 0);
  assert.equal(store.currentIssueDate, null);
  assert.equal(store.manifest.months.length, 0);
});

test("expands ~/ home directory prefix in NEWS_SNAPSHOT_PATH", () => {
  assert.equal(
    expandHomePath("~/.local/share/horizon-news/export/news.v1.json"),
    path.join(
      os.homedir(),
      ".local/share/horizon-news/export/news.v1.json"
    )
  );
  assert.equal(expandHomePath("/tmp/news.v1.json"), "/tmp/news.v1.json");
  assert.equal(expandHomePath("tests/fixtures/news.v1.sample.json"), "tests/fixtures/news.v1.sample.json");
});

test("invalidates cached store when snapshot file changes on disk", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "monicasite-news-"));
  const tmpFile = path.join(tmpDir, "news.v1.json");
  const prevEnabled = process.env.NEWS_ENABLED;
  const prevPath = process.env.NEWS_SNAPSHOT_PATH;

  try {
    fs.writeFileSync(tmpFile, JSON.stringify(sampleJson), "utf8");
    process.env.NEWS_ENABLED = "true";
    process.env.NEWS_SNAPSHOT_PATH = tmpFile;

    const first = getNewsStore();
    assert.equal(
      first.featuredEvents[0].latest.title,
      "示例构建工具将离线依赖检查扩展至编辑器"
    );

    const updated = clone(sampleJson);
    updated.events[0].revisions[1].title = "示例构建工具已更新并触发缓存失效";
    fs.writeFileSync(tmpFile, JSON.stringify(updated), "utf8");
    const future = new Date(Date.now() + 2000);
    fs.utimesSync(tmpFile, future, future);

    const second = getNewsStore();
    assert.equal(
      second.featuredEvents[0].latest.title,
      "示例构建工具已更新并触发缓存失效"
    );
  } finally {
    if (prevEnabled === undefined) delete process.env.NEWS_ENABLED;
    else process.env.NEWS_ENABLED = prevEnabled;
    if (prevPath === undefined) delete process.env.NEWS_SNAPSHOT_PATH;
    else process.env.NEWS_SNAPSHOT_PATH = prevPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("rejects unknown fields, unknown version, dangling refs, and bad URLs", () => {
  // Unknown version (v1 payload with version 2 rejected by v2 strict schema, version 3 rejected as unknown)
  const badVer = clone(sampleJson);
  badVer.version = 2;
  assert.throws(() => parseNewsSnapshot(badVer));

  const unknownVer = clone(sampleJson);
  unknownVer.version = 3;
  assert.throws(() => parseNewsSnapshot(unknownVer));

  // Unknown field (strictObject)
  const extraField = clone(sampleJson);
  extraField.events[0].internal_score = 9.5;
  assert.throws(() => parseNewsSnapshot(extraField));

  // ai_assisted must be true
  const badAi = clone(sampleJson);
  badAi.events[0].ai_assisted = false;
  assert.throws(() => parseNewsSnapshot(badAi));

  // Dangling ordered_ids reference
  const dangling = clone(sampleJson);
  dangling.issues[0].ordered_ids.push("evt_missing");
  assert.throws(() => parseNewsSnapshot(dangling));

  // Orphan event
  const orphan = clone(sampleJson);
  const evt2 = clone(orphan.events[0]);
  evt2.id = "evt_orphan";
  orphan.events.push(evt2);
  assert.throws(() => parseNewsSnapshot(orphan));

  // Non-increasing revision
  const badRev = clone(sampleJson);
  badRev.events[0].revisions[1].revision = 1;
  assert.throws(() => parseNewsSnapshot(badRev));

  // Non-UTC timestamp
  const badTs = clone(sampleJson);
  badTs.updated_at = "2026-12-29T10:20:00+08:00";
  assert.throws(() => parseNewsSnapshot(badTs));

  // Forbidden URLs
  assert.ok(validatePublicHttpUrl("http://127.0.0.1:8080/a") !== null);
  assert.ok(validatePublicHttpUrl("http://localhost/a") !== null);
  assert.ok(validatePublicHttpUrl("https://user:pass@example.org/a") !== null);
  assert.ok(validatePublicHttpUrl("https://example.org/a?token=abc") !== null);
  assert.ok(validatePublicHttpUrl("javascript:alert(1)") !== null);
  assert.equal(validatePublicHttpUrl("https://example.org/releases/1"), null);
});

test("search filtering supports Chinese substring, ASCII case-insensitivity, punctuation, and sorting", () => {
  const records = [
    {
      id: "evt_b",
      issue: "2026-12-29",
      section: "tech" as const,
      tags: ["KMP", "构建"],
      title: "Kotlin 2.1.3 发布",
      summary: "支持离线依赖检查与快速增量编译。",
      publisher: "JetBrains",
      display_time: "2026-12-28T12:00:00Z",
      display_time_kind: "published" as const,
      updated_at: "2026-12-29T01:00:00Z",
      order: 1,
    },
    {
      id: "evt_a",
      issue: "2026-12-29",
      section: "ai" as const,
      tags: ["模型"],
      title: "本地推理引擎 v1.2.3 更新",
      summary: "降低量化内存占用。",
      publisher: "OpenEngine",
      display_time: "2026-12-28T10:00:00Z",
      display_time_kind: "first_seen" as const,
      updated_at: "2026-12-29T02:00:00Z",
      order: 0,
    },
  ];

  // English case-insensitive tag/text match
  const kmpRes = filterAndSortNewsRecords(records, { q: "kmp" });
  assert.deepEqual(
    kmpRes.map(r => r.id),
    ["evt_b"]
  );

  // Version punctuation preserved
  const verRes = filterAndSortNewsRecords(records, { q: "1.2.3" });
  assert.deepEqual(
    verRes.map(r => r.id),
    ["evt_a"]
  );

  // Chinese substring + section intersection
  const zhRes = filterAndSortNewsRecords(records, {
    q: "离线依赖",
    section: "tech",
    from: "2026-12-01",
    to: "2026-12-29",
  });
  assert.deepEqual(
    zhRes.map(r => r.id),
    ["evt_b"]
  );

  // Sort by importance vs effective time (display_time, not revision updated_at)
  assert.deepEqual(
    filterAndSortNewsRecords(records, { sort: "importance" }).map(r => r.id),
    ["evt_a", "evt_b"]
  );
  assert.deepEqual(
    filterAndSortNewsRecords(records, { sort: "time" }).map(r => r.id),
    ["evt_b", "evt_a"]
  );

  // Initial month selection
  assert.deepEqual(
    selectInitialMonths([
      { month: "2026-12", count: 2 },
      { month: "2026-11", count: 5 },
    ]),
    ["2026-12"]
  );
  assert.deepEqual(
    selectInitialMonths(
      [
        { month: "2026-12", count: 2 },
        { month: "2026-11", count: 5 },
      ],
      "2026-11-01",
      "2026-12-29"
    ),
    ["2026-12", "2026-11"]
  );
});

function makeV2Event(
  id: string,
  profile: "ai-creator" | "tech-news" | "tech-blog" | "finance-news",
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    profile,
    tags: ["标签A"],
    published_at: "2026-12-30T10:00:00Z",
    collected_at: "2026-12-30T11:00:00Z",
    ai_assisted: true,
    revisions: [
      {
        revision: 1,
        updated_at: "2026-12-30T11:30:00Z",
        title: `事件 ${id} 标题`,
        summary: `事件 ${id} 摘要内容。`,
        primary: {
          publisher: "Official Source",
          url: `https://example.org/events/${id}`,
        },
        links: [],
      },
    ],
    ...overrides,
  };
}

test("accepts valid empty v2 snapshot without issues or current_issue", () => {
  const emptyV2 = {
    version: 2,
    updated_at: "2026-12-31T02:30:00Z",
    coverage: "complete",
    events: [],
  };
  const parsed = parseNewsSnapshot(emptyV2);
  assert.equal(parsed.version, 2);
  const store = buildNewsStoreFromSnapshot(parsed, true);
  assert.equal(store.schemaVersion, 2);
  assert.equal(store.coverage, "complete");
  assert.equal(store.currentIssueDate, null);
  assert.equal(store.issues.length, 0);
  assert.equal(store.events.length, 0);
  assert.deepEqual(store.activeTopics, [
    "ai-creator",
    "tech-news",
    "tech-blog",
    "finance-news",
  ]);
});

test("accepts 32-item v2 snapshot across 4 profiles and preserves producer order & time basis", () => {
  const profiles = [
    "ai-creator",
    "tech-news",
    "tech-blog",
    "finance-news",
  ] as const;
  const events = [];
  for (let p = 0; p < profiles.length; p++) {
    for (let i = 0; i < 8; i++) {
      const idx = p * 8 + i;
      const id = `evt_v2_${String(idx).padStart(2, "0")}`;
      events.push(
        makeV2Event(id, profiles[p], {
          published_at: idx === 1 ? null : `2026-12-30T${String(23 - (idx % 24)).padStart(2, "0")}:00:00Z`,
          collected_at: "2026-12-30T23:30:00Z",
          ai_assisted: idx % 2 === 0,
        })
      );
    }
  }
  const v2 = {
    version: 2,
    updated_at: "2026-12-31T02:30:00Z",
    coverage: "partial",
    events,
  };
  const parsed = parseNewsSnapshot(v2);
  assert.equal(parsed.version, 2);
  assert.equal(parsed.events.length, 32);

  const store = buildNewsStoreFromSnapshot(parsed, true);
  assert.equal(store.schemaVersion, 2);
  assert.equal(store.coverage, "partial");
  assert.equal(store.events.length, 32);
  assert.equal(store.featuredEvents.length, 3);
  assert.equal(store.progressEvents.length, 29);
  assert.deepEqual(
    store.events.map(e => e.id),
    events.map(e => e.id)
  );
  assert.equal(store.events[0].displayTimeKind, "published");
  assert.equal(store.events[1].displayTimeKind, "collected");
  assert.equal(store.events[1].displayTime, "2026-12-30T23:30:00Z");
  assert.equal(store.events[1].aiAssisted, false);
  assert.equal(store.events[0].profile, "ai-creator");
  assert.equal(store.months[0], "2026-12");
  assert.equal(store.monthIndexes[0].count, 32);
});

test("v1 snapshot preserves historical section semantics without guessing Profile", () => {
  const parsed = parseNewsSnapshot(sampleJson);
  const store = buildNewsStoreFromSnapshot(parsed, true);
  assert.equal(store.schemaVersion, 1);
  assert.deepEqual(store.activeTopics, ["ai", "tech", "guide"]);
  assert.equal(store.events[0].section, "tech");
  assert.equal(store.events[0].profile, null);
});

test("rejects invalid v2 snapshots: unknown fields, duplicate IDs, bad UTC, empty/non-increasing revisions, unsafe links", () => {
  const baseV2 = {
    version: 2,
    updated_at: "2026-12-31T02:30:00Z",
    coverage: "complete",
    events: [makeV2Event("evt_a", "ai-creator")],
  };

  // Unknown top-level field (e.g. v1 current_issue/issues)
  assert.throws(() =>
    parseNewsSnapshot({ ...clone(baseV2), current_issue: "2026-12-31" })
  );
  assert.throws(() => parseNewsSnapshot({ ...clone(baseV2), issues: [] }));

  // Unknown event field (e.g. score / private_notes / review_note)
  const extraEvtField = clone(baseV2);
  (extraEvtField.events[0] as Record<string, unknown>).score = 9.0;
  assert.throws(() => parseNewsSnapshot(extraEvtField));

  // Unknown profile (e.g. private or v1 section)
  const badProfile = clone(baseV2);
  (badProfile.events[0] as Record<string, unknown>).profile = "private";
  assert.throws(() => parseNewsSnapshot(badProfile));

  // Duplicate event ID
  const dupId = clone(baseV2);
  dupId.events.push(makeV2Event("evt_a", "tech-news"));
  assert.throws(() => parseNewsSnapshot(dupId));

  // Non-Z UTC timestamps
  const badUpdated = clone(baseV2);
  badUpdated.updated_at = "2026-12-31T10:30:00+08:00";
  assert.throws(() => parseNewsSnapshot(badUpdated));

  const badCollected = clone(baseV2);
  badCollected.events[0].collected_at = "2026-12-31 02:30:00";
  assert.throws(() => parseNewsSnapshot(badCollected));

  const badPublished = clone(baseV2);
  badPublished.events[0].published_at = "2026-12-31T10:30:00+08:00";
  assert.throws(() => parseNewsSnapshot(badPublished));

  // Empty revisions
  const emptyRevs = clone(baseV2);
  emptyRevs.events[0].revisions = [];
  assert.throws(() => parseNewsSnapshot(emptyRevs));

  // Non-increasing revisions
  const nonIncRevs = clone(baseV2);
  nonIncRevs.events[0].revisions.push({
    ...clone(nonIncRevs.events[0].revisions[0]),
    revision: 1,
  });
  assert.throws(() => parseNewsSnapshot(nonIncRevs));

  // Unsafe / private links
  for (const badUrl of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "http://127.0.0.1:8080/internal",
    "http://10.0.0.1/secret",
    "https://example.org/doc?token=secret",
  ]) {
    const badLink = clone(baseV2);
    badLink.events[0].revisions[0].primary.url = badUrl;
    assert.throws(() => parseNewsSnapshot(badLink), `Expected rejection for ${badUrl}`);
  }
});
