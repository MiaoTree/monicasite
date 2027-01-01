import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const AUTHOR_EMAIL = "miaotreetech@gmail.com";
const GITHUB_URL = "https://github.com/cl-hedgehog/HorizonTomorrow";
const FEED_URL = "https://monicasite.pages.dev/rss.xml";
const ZH_COPIED = "邮箱地址已复制到剪贴板，发邮件联系作者";
const EN_COPIED = "Email address copied. Email the author to get in touch.";
const ZH_FAILED = "复制失败，请手动复制邮箱地址";
const EN_FAILED = "Could not copy the email address. Copy it manually.";

function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function hrefs(source: string): string[] {
  return [...source.matchAll(/href=\{?["'`]([^"'`]+)["'`]/g)].map(
    match => match[1]
  );
}

test("site config publishes the confirmed GitHub URL and author email", () => {
  const config = read("astro-paper.config.ts");
  assert.match(config, new RegExp(`url: "${GITHUB_URL}"`));
  assert.match(config, new RegExp(`url: "mailto:${AUTHOR_EMAIL}"`));
  assert.match(config, /url: "https:\/\/monicasite\.pages\.dev\/"/);
  assert.doesNotMatch(config, /hello@monicasite\.dev/);
});

test("header primary navigation offers only news", () => {
  const header = read("src/components/Header.astro");
  const nav = header.slice(
    header.indexOf("<ul"),
    header.indexOf("</ul>") + "</ul>".length
  );

  assert.match(nav, /getRelativeLocaleUrl\(locale, "news"\)/);
  assert.match(nav, /\{t\.nav\.news\}/);
  for (const hidden of ["tools", "posts", "tags", "archives", "about", "search"]) {
    assert.equal(nav.includes(`"${hidden}"`), false, hidden);
    assert.equal(nav.includes(`t.nav.${hidden}`), false, hidden);
  }
  assert.equal(header.includes("IconSearch"), false);
  assert.equal(header.includes('getRelativeLocaleUrl(locale, "search")'), false);
  assert.match(header, /\{site\.title\}/);
});

test("RSS sits immediately after the language toggle and opens the subscription page", () => {
  const theme = read("src/components/ThemeToggle.astro");
  const localeAt = theme.indexOf("<LocaleToggle");
  const rssAt = theme.indexOf("data-shell-rss");
  assert.ok(localeAt >= 0);
  assert.ok(rssAt > localeAt);
  assert.equal(theme.indexOf("data-shell-rss", rssAt + 1), -1);
  assert.match(theme, /getRelativeLocaleUrl\(locale, "subscribe"\)/);
  assert.match(theme, /\{t\.nav\.rss\}/);
  assert.match(theme, /data-theme-option="appearance"/);
  assert.match(theme, /data-theme-option="system"/);

  const header = read("src/components/Header.astro");
  assert.equal(header.includes("<ThemeToggle"), true);
  assert.equal((header.match(/<ThemeToggle/g) ?? []).length >= 1, true);
});

test("subscription page shows the absolute feed URL and links to the existing feed", () => {
  const page = read("src/pages/subscribe.astro");
  assert.match(page, /rss\.xml/);
  assert.match(page, /new URL\(/);
  assert.match(page, /\{t\.subscribe\.title\}/);
  assert.match(page, /\{t\.subscribe\.feedLabel\}/);
  assert.match(page, /\{feedUrl\}/);
  assert.doesNotMatch(page, /getCollection\("news"\)/);

  const zh = read("src/i18n/lang/zh.ts");
  const en = read("src/i18n/lang/en.ts");
  assert.match(zh, /title: "订阅"/);
  assert.match(zh, /feedLabel: "订阅地址"/);
  assert.match(en, /title: "Subscribe"/);
  assert.match(en, /feedLabel: "Feed address"/);
  assert.equal(FEED_URL.endsWith("/rss.xml"), true);
});

test("footer GitHub is an external link and mail is a copy button for the configured address", () => {
  const socials = read("src/components/Socials.astro");
  const script = read("src/scripts/copyEmail.ts");
  const zh = read("src/i18n/lang/zh.ts");
  const en = read("src/i18n/lang/en.ts");

  assert.match(socials, /name === "mail"/);
  assert.match(socials, /target="_blank"/);
  assert.match(socials, /rel="noopener noreferrer"/);
  assert.match(socials, /data-copy-email/);
  assert.match(socials, /data-copy-success=\{t\.footer\.emailCopied\}/);
  assert.match(socials, /data-copy-failure=\{t\.footer\.emailCopyFailed\}/);
  assert.match(socials, /role="status"/);
  assert.match(socials, /aria-live="polite"/);
  assert.match(socials, /mailto:/);
  assert.doesNotMatch(socials, /href=\{mailUrl\}/);

  assert.match(zh, new RegExp(`emailCopied: "${ZH_COPIED}"`));
  assert.match(zh, new RegExp(`emailCopyFailed: "${ZH_FAILED}"`));
  assert.match(zh, /copyEmail: "复制邮箱地址"/);
  assert.match(en, new RegExp(`emailCopied: "${EN_COPIED}"`));
  assert.match(en, new RegExp(`emailCopyFailed: "${EN_FAILED}"`));
  assert.match(en, /copyEmail: "Copy email address"/);

  assert.match(script, /clipboard\?\.writeText/);
  assert.match(script, /textContent/);
  assert.match(script, /classList\.remove\("hidden"\)/);
  assert.match(script, /clearTimeout/);
  assert.match(script, /catch/);
  assert.doesNotMatch(script, /hello@monicasite\.dev/);
});

test("article share mail still opens a draft", () => {
  const share = read("src/pages/posts/[...slug]/_components/ShareLinks.astro");
  const config = read("astro-paper.config.ts");
  assert.match(share, /href=\{`\$\{url\}\$\{pageUrl\}`\}/);
  assert.doesNotMatch(share, /data-copy-email/);
  assert.match(config, /mailto:\?subject=/);
});

test("hidden section pages remain as routes", () => {
  for (const route of [
    "src/pages/tools/index.astro",
    "src/pages/posts/[...page].astro",
    "src/pages/tags/index.astro",
    "src/pages/archives/index.astro",
    "src/pages/about.astro",
    "src/pages/search.astro",
    "src/pages/news/search.astro",
    "src/pages/rss.xml.ts",
  ]) {
    assert.equal(read(route).length > 0, true, route);
  }
});
