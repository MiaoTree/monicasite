import test from "node:test";
import assert from "node:assert/strict";
import {
  buildArchiveApiUrl,
  buildNewsCardModel,
  buildSearchApiUrl,
  buildWindowApiUrl,
  collectTagLabels,
  extractSourceLabel,
  getNewsProfileLabel,
  isValidNewsProfile,
  NEWS_PROFILE_META,
  NEWS_PROFILES,
  renderNewsCardHtml,
} from "../src/utils/newsClient.ts";
import {
  parseNewsSearchParams,
  serializeNewsSearchParams,
} from "../src/utils/newsSearchLogic.ts";
import { buildLocaleToggleHref } from "../src/utils/localePref.js";
import type { PublicNewsItem } from "../src/utils/newsD1Query.ts";

function makeItem(overrides: Partial<PublicNewsItem> = {}): PublicNewsItem {
  return {
    id: "evt_demo_01",
    profile: "finance-economy",
    title_zh: "美国 12 月通胀数据超预期，市场下调降息预期",
    summary_zh:
      "12 月核心 CPI 同比上涨 3.2%，高于市场预期的 3.0%，利率期货显示一季度降息概率回落。",
    title_en: "US December inflation tops forecasts, trimming rate-cut bets",
    summary_en:
      "Core CPI rose 3.2% YoY in December versus 3.0% expected, lowering implied Q1 rate-cut odds.",
    url: "https://www.coindesk.com/markets/2026/12/31/us-cpi-inflation",
    publisher: "CoinDesk",
    tags: [
      { id: "inflation", zh: "通胀", en: "Inflation" },
      { id: "fed-policy", zh: "美联储政策", en: "Fed Policy" },
    ],
    effective_time: "2026-12-31T09:49:00Z",
    published_at: "2026-12-31T09:49:00Z",
    collected_at: "2026-12-31T10:08:00Z",
    score: 9.2,
    revision_no: 1,
    updated_at: "2026-12-31T10:10:00Z",
    ...overrides,
  };
}

test("canonical 3 profiles have exact bilingual labels and reject legacy 4-profile IDs", () => {
  assert.deepEqual(NEWS_PROFILES, ["ai-tech", "tool-skill", "finance-economy"]);
  assert.deepEqual(Object.keys(NEWS_PROFILE_META), [
    "ai-tech",
    "tool-skill",
    "finance-economy",
  ]);

  assert.equal(getNewsProfileLabel("ai-tech", "zh"), "AI&科技");
  assert.equal(getNewsProfileLabel("ai-tech", "en"), "AI & Technology");
  assert.equal(getNewsProfileLabel("tool-skill", "zh"), "工具&技术");
  assert.equal(getNewsProfileLabel("tool-skill", "en"), "Tools & Techniques");
  assert.equal(getNewsProfileLabel("finance-economy", "zh"), "财经");
  assert.equal(
    getNewsProfileLabel("finance-economy", "en"),
    "Finance & Economy"
  );

  for (const legacy of [
    "ai-creator",
    "tech-news",
    "tech-blog",
    "finance-news",
  ]) {
    assert.equal(isValidNewsProfile(legacy), false);
  }
});

test("bilingual card model & HTML (zh): renders exact 7 fields with stretched-link and stable tag.id buttons", () => {
  const item = makeItem();
  const model = buildNewsCardModel(item, {
    timeZone: "Asia/Shanghai",
    locale: "zh",
  });

  assert.equal(model.profileLabel, "财经");
  assert.equal(model.publishedText, "发布于 2026-12-31 17:49");
  assert.equal(model.collectedText, "采集于 2026-12-31 18:08");
  assert.equal(
    model.metaText,
    "财经 · 发布于 2026-12-31 17:49 · 采集于 2026-12-31 18:08"
  );
  assert.equal(model.title, item.title_zh);
  assert.equal(model.summary, item.summary_zh);
  assert.equal(model.sourceLabel, "信息出处：CoinDesk");
  assert.deepEqual(
    model.tags.map(t => ({ id: t.id, label: t.label })),
    [
      { id: "inflation", label: "通胀" },
      { id: "fed-policy", label: "美联储政策" },
    ]
  );

  const html = renderNewsCardHtml(item, {
    timeZone: "Asia/Shanghai",
    locale: "zh",
    headingTag: "h3",
  });

  assert.match(
    html,
    /<article[^>]*class="[^"]*\bsurface-card\b[^"]*\brelative\b[^"]*"/
  );
  assert.match(
    html,
    /<a[^>]*href="https:\/\/www\.coindesk\.com\/markets\/2026\/12\/31\/us-cpi-inflation"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*class="[^"]*after:absolute[^"]*after:inset-0[^"]*"/
  );
  assert.ok(html.includes("财经"));
  assert.ok(html.includes("发布于 2026-12-31 17:49"));
  assert.ok(html.includes("采集于 2026-12-31 18:08"));
  assert.ok(html.includes("信息出处：CoinDesk"));
  assert.ok(html.includes(item.summary_zh));

  assert.match(
    html,
    /<button[^>]*type="button"[^>]*data-news-tag-id="inflation"[^>]*data-news-tag-label="通胀"[^>]*class="[^"]*\brelative\b[^"]*\bz-10\b[^"]*"[^>]*>#通胀<\/button>/
  );
  assert.equal((html.match(/<a\b/g) ?? []).length, 1);

  for (const forbidden of [
    "阅读原文",
    "AI 辅助",
    "/news/event/",
    "修订历史",
    "旧闻最新进展",
    "更新于",
  ]) {
    assert.equal(
      html.includes(forbidden),
      false,
      `Card HTML must not include forbidden text: ${forbidden}`
    );
  }
});

test("bilingual card model & HTML (en): renders English fields and identical stable tag.id", () => {
  const item = makeItem();
  const model = buildNewsCardModel(item, {
    timeZone: "America/New_York",
    locale: "en",
  });

  assert.equal(model.profileLabel, "Finance & Economy");
  assert.equal(model.publishedText, "Published 2026-12-31 04:49");
  assert.equal(model.collectedText, "Collected 2026-12-31 05:08");
  assert.equal(
    model.metaText,
    "Finance & Economy · Published 2026-12-31 04:49 · Collected 2026-12-31 05:08"
  );
  assert.equal(model.title, item.title_en);
  assert.equal(model.summary, item.summary_en);
  assert.equal(model.sourceLabel, "Source: CoinDesk");
  assert.equal(model.tagsAriaLabel, "Tags");

  const html = renderNewsCardHtml(item, {
    timeZone: "America/New_York",
    locale: "en",
    headingTag: "h2",
  });

  assert.ok(html.includes("Finance &amp; Economy"));
  assert.ok(html.includes("Published 2026-12-31 04:49"));
  assert.ok(html.includes("Collected 2026-12-31 05:08"));
  assert.ok(html.includes("Source: CoinDesk"));
  assert.ok(html.includes(item.title_en));
  assert.ok(html.includes(item.summary_en));
  assert.match(
    html,
    /<button[^>]*type="button"[^>]*data-news-tag-id="inflation"[^>]*data-news-tag-label="Inflation"[^>]*class="[^"]*\brelative\b[^"]*\bz-10\b[^"]*"[^>]*>#Inflation<\/button>/
  );
  assert.equal((html.match(/<a\b/g) ?? []).length, 1);
});

test("card omits Published/发布于 when published_at is null and falls back to domain when publisher is empty", () => {
  const item = makeItem({
    profile: "ai-tech",
    published_at: null,
    collected_at: "2026-12-31T10:08:00Z",
    effective_time: "2026-12-31T10:08:00Z",
    publisher: "",
    url: "https://www.openai.com/news/model-update",
    tags: [{ id: "llm", zh: "大模型", en: "LLM" }],
  });

  const zhModel = buildNewsCardModel(item, {
    timeZone: "Asia/Shanghai",
    locale: "zh",
  });
  assert.equal(zhModel.publishedText, null);
  assert.equal(zhModel.collectedText, "采集于 2026-12-31 18:08");
  assert.equal(zhModel.metaText, "AI&科技 · 采集于 2026-12-31 18:08");
  assert.equal(zhModel.sourceLabel, "信息出处：openai.com");

  const zhHtml = renderNewsCardHtml(item, {
    timeZone: "Asia/Shanghai",
    locale: "zh",
  });
  assert.equal(zhHtml.includes("发布于"), false);
  assert.ok(zhHtml.includes("采集于 2026-12-31 18:08"));

  const enModel = buildNewsCardModel(item, { timeZone: "UTC", locale: "en" });
  assert.equal(enModel.publishedText, null);
  assert.equal(enModel.collectedText, "Collected 2026-12-31 10:08");
  assert.equal(enModel.metaText, "AI & Technology · Collected 2026-12-31 10:08");
  assert.equal(enModel.sourceLabel, "Source: openai.com");

  const enHtml = renderNewsCardHtml(item, { timeZone: "UTC", locale: "en" });
  assert.equal(enHtml.includes("Published"), false);
  assert.ok(enHtml.includes("Collected 2026-12-31 10:08"));
});

test("extractSourceLabel trims publisher, strips www., and uses localized fallback", () => {
  assert.equal(
    extractSourceLabel("  TechCrunch  ", "https://techcrunch.com/a", "zh"),
    "TechCrunch"
  );
  assert.equal(
    extractSourceLabel("", "https://www.theverge.com/2026/news", "en"),
    "theverge.com"
  );
  assert.equal(extractSourceLabel("", "not-a-url", "zh"), "未知来源");
  assert.equal(extractSourceLabel("", "not-a-url", "en"), "Unknown source");
});

test("renderNewsCardHtml escapes HTML entities and blocks unsafe URLs in both locales", () => {
  const hostile = makeItem({
    title_zh: '<script>alert("xss")</script>',
    summary_zh: "a & b < c > d",
    title_en: '<script>alert("en-xss")</script>',
    summary_en: "x & y < z",
    publisher: '"Evil"',
    tags: [{ id: "bad", zh: "<img onerror=1>", en: "<svg onload=1>" }],
    url: "javascript:alert(1)",
  });

  for (const locale of ["zh", "en"] as const) {
    const html = renderNewsCardHtml(hostile, { timeZone: "UTC", locale });
    assert.equal(html.includes("<script>"), false);
    assert.equal(html.includes("<img"), false);
    assert.equal(html.includes("<svg"), false);
    assert.equal(html.includes("javascript:"), false);
    assert.ok(html.includes("&lt;script&gt;"));
  }
});

test("API URL builders forward canonical profiles and stable tag IDs", () => {
  const winUrl = buildWindowApiUrl({
    start: "2026-12-30T02:30:00.000Z",
    end: "2026-12-31T02:30:00.000Z",
    profile: "ai-tech",
    tag: "llm",
    limit: 3,
  });
  assert.equal(
    winUrl,
    "/api/news/window?start=2026-12-30T02%3A30%3A00.000Z&end=2026-12-31T02%3A30%3A00.000Z&profile=ai-tech&tag=llm&limit=3"
  );

  const archUrl = buildArchiveApiUrl({
    start: "2026-12-01T00:00:00.000Z",
    end: "2027-01-01T00:00:00.000Z",
    profile: "tool-skill",
    tag: "agent-sdk",
    cursor: "abc123",
  });
  assert.equal(
    archUrl,
    "/api/news/archive?start=2026-12-01T00%3A00%3A00.000Z&end=2027-01-01T00%3A00%3A00.000Z&profile=tool-skill&tag=agent-sdk&cursor=abc123"
  );

  const searchUrl = buildSearchApiUrl({
    q: "CPI",
    profile: "finance-economy",
    tag: "inflation",
    start: "2026-12-01T00:00:00.000Z",
    end: "2026-12-31T00:00:00.000Z",
  });
  assert.equal(
    searchUrl,
    "/api/news/search?q=CPI&start=2026-12-01T00%3A00%3A00.000Z&end=2026-12-31T00%3A00%3A00.000Z&profile=finance-economy&tag=inflation"
  );
});

test("URL query sync & language-switch preservation keep q, profile, tag, dates, and test clock intact", () => {
  const parsed = parseNewsSearchParams(
    "?q=CPI&profile=finance-economy&tag=inflation&from=2026-12-01&to=2026-12-31&tz=Asia/Shanghai&now=2026-12-31T12:00:00Z"
  );
  assert.deepEqual(parsed, {
    q: "CPI",
    profile: "finance-economy",
    tag: "inflation",
    from: "2026-12-01",
    to: "2026-12-31",
  });

  // Legacy profile is ignored
  assert.equal(parseNewsSearchParams("?profile=finance-news").profile, "");

  const serialized = serializeNewsSearchParams(
    parsed,
    "?tz=Asia/Shanghai&now=2026-12-31T12:00:00Z"
  );
  assert.equal(
    serialized,
    "tz=Asia%2FShanghai&now=2026-12-31T12%3A00%3A00Z&q=CPI&profile=finance-economy&tag=inflation&from=2026-12-01&to=2026-12-31"
  );

  // Locale toggle preserves full query string and hash idempotently
  const enHref = buildLocaleToggleHref(
    "/en/news/search/",
    `?${serialized}`,
    "#results"
  );
  assert.equal(enHref, `/en/news/search/?${serialized}#results`);

  // Calling again with stale query on baseHref replaces it cleanly without duplicating
  const zhHref = buildLocaleToggleHref(
    "/news/search/?old=1",
    "?q=CPI&tag=inflation"
  );
  assert.equal(zhHref, "/news/search/?q=CPI&tag=inflation");
});

test("collectTagLabels resolves localized tag display labels by stable tag.id", () => {
  const items = [makeItem()];
  const zhMap = collectTagLabels(items, "zh");
  const enMap = collectTagLabels(items, "en");
  assert.equal(zhMap.get("inflation"), "通胀");
  assert.equal(enMap.get("inflation"), "Inflation");
  assert.equal(zhMap.get("fed-policy"), "美联储政策");
  assert.equal(enMap.get("fed-policy"), "Fed Policy");
});
