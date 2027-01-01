import test from "node:test";
import assert from "node:assert/strict";
import {
  buildArchiveApiUrl,
  buildNewsCardModel,
  buildSearchApiUrl,
  buildWindowApiUrl,
  extractSourceLabel,
  NEWS_PROFILE_META,
  renderNewsCardHtml,
} from "../src/utils/newsClient.ts";
import type { PublicNewsItem } from "../src/utils/newsD1Query.ts";

function makeItem(overrides: Partial<PublicNewsItem> = {}): PublicNewsItem {
  return {
    id: "evt_demo_01",
    profile: "finance-news",
    title: "特朗普对精炼铜加征15%关税，铜价应声大幅飙升",
    summary:
      "美国宣布对精炼铜征收15%的新关税，将于明年1月生效。消息公布后铜价大幅上涨。",
    url: "https://www.coindesk.com/markets/2026/12/31/copper-tariff",
    publisher: "CoinDesk",
    tags: ["铜关税", "大宗商品", "特朗普"],
    effective_time: "2026-12-31T09:49:00Z",
    published_at: "2026-12-31T09:49:00Z",
    collected_at: "2026-12-31T10:08:00Z",
    score: 9.2,
    revision_no: 1,
    updated_at: "2026-12-31T10:10:00Z",
    ...overrides,
  };
}

test("D5 card model & HTML: renders exact 7 fields with stretched-link and z-10 tag buttons", () => {
  const item = makeItem();
  const model = buildNewsCardModel(item, "Asia/Shanghai");

  assert.equal(model.profileLabel, "财经新闻");
  assert.equal(model.publishedText, "发布于 2026-12-31 17:49");
  assert.equal(model.collectedText, "采集于 2026-12-31 18:08");
  assert.equal(
    model.metaText,
    "财经新闻 · 发布于 2026-12-31 17:49 · 采集于 2026-12-31 18:08"
  );
  assert.equal(model.sourceLabel, "信息出处：CoinDesk");

  const html = renderNewsCardHtml(item, {
    timeZone: "Asia/Shanghai",
    headingTag: "h3",
  });

  // Relative card container + Stretched link opening external URL in new tab
  assert.match(html, /<article[^>]*class="[^"]*\bsurface-card\b[^"]*\brelative\b[^"]*"/);
  assert.match(
    html,
    /<a[^>]*href="https:\/\/www\.coindesk\.com\/markets\/2026\/12\/31\/copper-tariff"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*class="[^"]*after:absolute[^"]*after:inset-0[^"]*"/
  );

  // Meta row & summary & source
  assert.ok(html.includes("财经新闻"));
  assert.ok(html.includes("发布于 2026-12-31 17:49"));
  assert.ok(html.includes("采集于 2026-12-31 18:08"));
  assert.ok(html.includes("信息出处：CoinDesk"));
  assert.ok(html.includes(item.summary));

  // Tag buttons sit above stretched link (relative z-10)
  assert.match(
    html,
    /<button[^>]*type="button"[^>]*data-news-tag="铜关税"[^>]*class="[^"]*\brelative\b[^"]*\bz-10\b[^"]*"[^>]*>#铜关税<\/button>/
  );

  // Exactly one <a> per card (no nested links, no internal detail page links)
  assert.equal((html.match(/<a\b/g) ?? []).length, 1);

  // Zero forbidden legacy UI artifacts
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

test("D5 card: omits 发布于 when published_at is null and falls back to domain when publisher is empty", () => {
  const item = makeItem({
    profile: "tech-news",
    published_at: null,
    collected_at: "2026-12-31T10:08:00Z",
    effective_time: "2026-12-31T10:08:00Z",
    publisher: "",
    url: "https://www.openai.com/news/model-update",
    tags: ["AI"],
  });

  const model = buildNewsCardModel(item, "Asia/Shanghai");
  assert.equal(model.publishedText, null);
  assert.equal(model.collectedText, "采集于 2026-12-31 18:08");
  assert.equal(model.metaText, "科技新闻 · 采集于 2026-12-31 18:08");
  assert.equal(model.sourceLabel, "信息出处：openai.com");

  const html = renderNewsCardHtml(item, { timeZone: "Asia/Shanghai" });
  assert.equal(html.includes("发布于"), false);
  assert.ok(html.includes("采集于 2026-12-31 18:08"));
  assert.ok(html.includes("信息出处：openai.com"));
});

test("extractSourceLabel trims publisher and strips leading www. on URL fallback", () => {
  assert.equal(extractSourceLabel("  TechCrunch  ", "https://techcrunch.com/a"), "TechCrunch");
  assert.equal(extractSourceLabel("", "https://www.theverge.com/2026/news"), "theverge.com");
  assert.equal(extractSourceLabel("", "https://blog.cloudflare.com/d1"), "blog.cloudflare.com");
});

test("renderNewsCardHtml escapes HTML entities and blocks unsafe URLs", () => {
  const hostile = makeItem({
    title: '<script>alert("xss")</script>',
    summary: 'a & b < c > d',
    publisher: '"Evil"',
    tags: ['<img onerror=1>'],
    url: "javascript:alert(1)",
  });

  const html = renderNewsCardHtml(hostile, { timeZone: "UTC" });
  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img"), false);
  assert.equal(html.includes("javascript:"), false);
  assert.ok(html.includes("&lt;script&gt;"));
});

test("canonical 4 profiles and API URL builders match D3 contract", () => {
  assert.deepEqual(Object.keys(NEWS_PROFILE_META), [
    "ai-creator",
    "tech-news",
    "tech-blog",
    "finance-news",
  ]);

  const winUrl = buildWindowApiUrl({
    start: "2026-12-30T02:30:00.000Z",
    end: "2026-12-31T02:30:00.000Z",
    profile: "ai-creator",
    tag: "模型",
    limit: 3,
  });
  assert.equal(
    winUrl,
    "/api/news/window?start=2026-12-30T02%3A30%3A00.000Z&end=2026-12-31T02%3A30%3A00.000Z&profile=ai-creator&tag=%E6%A8%A1%E5%9E%8B&limit=3"
  );

  const archUrl = buildArchiveApiUrl({
    start: "2026-12-01T00:00:00.000Z",
    end: "2027-01-01T00:00:00.000Z",
    profile: "tech-blog",
    cursor: "abc123",
  });
  assert.equal(
    archUrl,
    "/api/news/archive?start=2026-12-01T00%3A00%3A00.000Z&end=2027-01-01T00%3A00%3A00.000Z&profile=tech-blog&cursor=abc123"
  );

  const searchUrl = buildSearchApiUrl({
    q: "D1",
    profile: "tech-news",
    start: "2026-12-01T00:00:00.000Z",
    end: "2026-12-31T00:00:00.000Z",
  });
  assert.equal(
    searchUrl,
    "/api/news/search?q=D1&start=2026-12-01T00%3A00%3A00.000Z&end=2026-12-31T00%3A00%3A00.000Z&profile=tech-news"
  );
});
