import test from "node:test";
import assert from "node:assert/strict";
import {
  formatLocalDateTime,
  getLast24hUtcRange,
  getLocalDateRangeUtc,
  getLocalMonthUtcRange,
  getLocalYearMonth,
  isValidIanaTimeZone,
  resolveBrowserTimeZone,
} from "../src/utils/newsTime.ts";

test("isValidIanaTimeZone and resolveBrowserTimeZone handle valid IANA zones and UTC fallback", () => {
  assert.equal(isValidIanaTimeZone("Asia/Shanghai"), true);
  assert.equal(isValidIanaTimeZone("America/New_York"), true);
  assert.equal(isValidIanaTimeZone("UTC"), true);
  assert.equal(isValidIanaTimeZone("Mars/Olympus"), false);
  assert.equal(isValidIanaTimeZone("+08:00"), false);
  assert.equal(isValidIanaTimeZone(""), false);

  assert.equal(
    resolveBrowserTimeZone("America/New_York", "Asia/Shanghai"),
    "America/New_York"
  );
  assert.equal(
    resolveBrowserTimeZone(null, "Asia/Shanghai"),
    "Asia/Shanghai"
  );
  assert.equal(resolveBrowserTimeZone("Invalid/Zone", "Asia/Shanghai"), "UTC");
  assert.equal(resolveBrowserTimeZone(null, "Bad/Zone"), "UTC");
  assert.equal(resolveBrowserTimeZone(null, ""), "UTC");
});

test("getLast24hUtcRange returns exact half-open [now - 24h, now) UTC ISO strings", () => {
  const nowMs = Date.parse("2026-12-31T02:30:00.000Z");
  const range = getLast24hUtcRange(nowMs);
  assert.equal(range.startUtc, "2026-12-30T02:30:00.000Z");
  assert.equal(range.endUtc, "2026-12-31T02:30:00.000Z");
  assert.equal(
    Date.parse(range.endUtc) - Date.parse(range.startUtc),
    24 * 60 * 60 * 1000
  );
});

test("getLocalYearMonth resolves cross-year boundary accurately per timezone", () => {
  const crossYearMs = Date.parse("2026-12-31T16:05:00Z");

  assert.deepEqual(getLocalYearMonth(crossYearMs, "Asia/Shanghai"), {
    year: 2027,
    month: 1,
    ym: "2027-01",
  });

  assert.deepEqual(getLocalYearMonth(crossYearMs, "America/New_York"), {
    year: 2026,
    month: 12,
    ym: "2026-12",
  });
});

test("getLocalMonthUtcRange handles cross-year Dec->Jan and DST 23h/25h transitions", () => {
  // Cross-year in Asia/Shanghai (UTC+8)
  const shDec = getLocalMonthUtcRange(2026, 12, "Asia/Shanghai");
  assert.equal(shDec.startUtc, "2026-11-30T16:00:00.000Z");
  assert.equal(shDec.endUtc, "2026-12-31T16:00:00.000Z");

  // Cross-year in America/New_York (EST UTC-5)
  const nyDec = getLocalMonthUtcRange(2026, 12, "America/New_York");
  assert.equal(nyDec.startUtc, "2026-12-01T05:00:00.000Z");
  assert.equal(nyDec.endUtc, "2027-01-01T05:00:00.000Z");

  // DST spring-forward month (March 2026 in America/New_York: 31 days - 1h = 743h)
  const nyMar = getLocalMonthUtcRange(2026, 3, "America/New_York");
  assert.equal(nyMar.startUtc, "2026-03-01T05:00:00.000Z");
  assert.equal(nyMar.endUtc, "2026-04-01T04:00:00.000Z");
  assert.equal(
    (Date.parse(nyMar.endUtc) - Date.parse(nyMar.startUtc)) / 3600_000,
    743
  );

  // DST fall-back month (November 2026 in America/New_York: 30 days + 1h = 721h)
  const nyNov = getLocalMonthUtcRange(2026, 11, "America/New_York");
  assert.equal(nyNov.startUtc, "2026-11-01T04:00:00.000Z");
  assert.equal(nyNov.endUtc, "2026-12-01T05:00:00.000Z");
  assert.equal(
    (Date.parse(nyNov.endUtc) - Date.parse(nyNov.startUtc)) / 3600_000,
    721
  );

  // Invalid month rejected
  assert.throws(() => getLocalMonthUtcRange(2026, 0, "UTC"), RangeError);
  assert.throws(() => getLocalMonthUtcRange(2026, 13, "UTC"), RangeError);
});

test("getLocalDateRangeUtc converts inclusive local dates to half-open UTC range including DST days", () => {
  // 23h spring-forward day in America/New_York
  const springDay = getLocalDateRangeUtc(
    "2026-03-08",
    "2026-03-08",
    "America/New_York"
  );
  assert.ok(springDay);
  assert.equal(springDay.startUtc, "2026-03-08T05:00:00.000Z");
  assert.equal(springDay.endUtc, "2026-03-09T04:00:00.000Z");
  assert.equal(
    (Date.parse(springDay.endUtc) - Date.parse(springDay.startUtc)) / 3600_000,
    23
  );

  // 25h fall-back day in America/New_York
  const fallDay = getLocalDateRangeUtc(
    "2026-11-01",
    "2026-11-01",
    "America/New_York"
  );
  assert.ok(fallDay);
  assert.equal(fallDay.startUtc, "2026-11-01T04:00:00.000Z");
  assert.equal(fallDay.endUtc, "2026-11-02T05:00:00.000Z");
  assert.equal(
    (Date.parse(fallDay.endUtc) - Date.parse(fallDay.startUtc)) / 3600_000,
    25
  );

  // Cross-year in Asia/Shanghai
  const shNewYear = getLocalDateRangeUtc(
    "2027-01-01",
    "2027-01-01",
    "Asia/Shanghai"
  );
  assert.deepEqual(shNewYear, {
    startUtc: "2026-12-31T16:00:00.000Z",
    endUtc: "2027-01-01T16:00:00.000Z",
  });

  // Invalid or inverted range returns null
  assert.equal(
    getLocalDateRangeUtc("2026-12-31", "2026-12-01", "Asia/Shanghai"),
    null
  );
  assert.equal(
    getLocalDateRangeUtc("2026-02-30", "2026-03-01", "UTC"),
    null
  );
});

test("formatLocalDateTime formats UTC timestamps to YYYY-MM-DD HH:mm in target timezone", () => {
  assert.equal(
    formatLocalDateTime("2026-12-31T09:49:00Z", "Asia/Shanghai"),
    "2026-12-31 17:49"
  );
  assert.equal(
    formatLocalDateTime("2026-12-31T16:00:00Z", "Asia/Shanghai"),
    "2027-01-01 00:00"
  );
  assert.equal(
    formatLocalDateTime("2026-12-31T02:30:00Z", "America/New_York"),
    "2026-12-30 21:30"
  );
});
