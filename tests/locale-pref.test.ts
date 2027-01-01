import test from "node:test";
import assert from "node:assert/strict";
import {
  detectBrowserLocale,
  isChineseLanguageTag,
  pathnameForLocale,
  resolveLocaleNavigation,
} from "../src/utils/localePref.js";

test("Chinese language tags, including traditional and simplified, map to zh", () => {
  for (const tag of [
    "zh",
    "zh-CN",
    "zh-TW",
    "zh-HK",
    "zh-Hans",
    "zh-Hant",
    "zh-Hant-TW",
    "zh_SG",
    "cmn",
    "yue",
    "zho",
  ]) {
    assert.equal(isChineseLanguageTag(tag), true, tag);
    assert.equal(detectBrowserLocale([tag]), "zh", tag);
  }
});

test("non-Chinese and empty browser languages map to en", () => {
  assert.equal(detectBrowserLocale(["en-US"]), "en");
  assert.equal(detectBrowserLocale(["ja"]), "en");
  assert.equal(detectBrowserLocale(["fr-FR", "zh-CN"]), "en");
  assert.equal(detectBrowserLocale([]), "en");
  assert.equal(detectBrowserLocale(undefined, "de"), "en");
  assert.equal(detectBrowserLocale(undefined, "zh-HK"), "zh");
});

test("locale paths do not stack the en prefix", () => {
  assert.equal(pathnameForLocale("/posts/", "en"), "/en/posts/");
  assert.equal(pathnameForLocale("/en/posts/", "en"), "/en/posts/");
  assert.equal(pathnameForLocale("/en/posts/?q=1", "zh"), "/posts/?q=1");
  assert.equal(pathnameForLocale("/", "en"), "/en/");
  assert.equal(pathnameForLocale("/en/", "zh"), "/");
  assert.equal(pathnameForLocale("/enterprise", "en"), "/en/enterprise");
});

test("browser language is used until an explicit choice is stored", () => {
  const firstVisit = resolveLocaleNavigation({
    pathname: "/news/",
    stored: null,
    languages: ["en-US", "zh-CN"],
  });
  assert.equal(firstVisit.locale, "en");
  assert.equal(firstVisit.redirectTo, "/en/news/");
  assert.equal(firstVisit.persist, "en");

  const chineseBrowser = resolveLocaleNavigation({
    pathname: "/",
    stored: null,
    languages: ["zh-Hant-TW"],
  });
  assert.equal(chineseBrowser.locale, "zh");
  assert.equal(chineseBrowser.redirectTo, null);
  assert.equal(chineseBrowser.persist, "zh");

  const stored = resolveLocaleNavigation({
    pathname: "/en/about/",
    stored: "zh",
    languages: ["en-US"],
  });
  assert.equal(stored.locale, "zh");
  assert.equal(stored.redirectTo, "/about/");
  assert.equal(stored.persist, null);
});
