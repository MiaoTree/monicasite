import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TIME_WINDOWS,
  dedupeEventsById,
  filterEventsForRolling,
  filterEventsForWindow,
  formatDateTimeInTimeZone,
  getEffectiveEventTime,
  getLocalDateInTimeZone,
  getLocalMonthInTimeZone,
  getRevisionUpdates,
  getUtcMonthsForLocalMonth,
  getUtcMonthsForLocalRange,
  isValidIanaTimeZone,
  localWallTimeToUtcMs,
  resolveCurrentWindow,
  resolveReaderTimezone,
  validateTimeWindows,
  type TimeWindowConfig,
  type TimeAwareEvent,
} from "../src/utils/newsTime.ts";
import {
  filterAndSortNewsRecords,
  selectMonthsForTimeZone,
} from "../src/utils/newsSearchLogic.ts";

function makeEvent(
  id: string,
  opts: {
    published_at: string | null;
    collected_at?: string | null;
    first_seen_at?: string;
    updated_at?: string;
    revision_count?: number;
  }
): TimeAwareEvent {
  const collected = opts.collected_at ?? opts.first_seen_at ?? "2026-12-30T10:00:00Z";
  return {
    id,
    published_at: opts.published_at,
    collected_at: opts.collected_at !== undefined ? opts.collected_at : collected,
    display_time: opts.published_at ?? collected,
    display_time_kind: opts.published_at ? "published" : "collected",
    updated_at: opts.updated_at ?? opts.published_at ?? collected,
    revision_count: opts.revision_count ?? 1,
  };
}

test("C06: resolveReaderTimezone prioritizes explicit > browser > UTC fallback with notice", () => {
  assert.equal(isValidIanaTimeZone("Asia/Shanghai"), true);
  assert.equal(isValidIanaTimeZone("America/New_York"), true);
  assert.equal(isValidIanaTimeZone("UTC"), true);
  assert.equal(isValidIanaTimeZone("Mars/Olympus"), false);
  assert.equal(isValidIanaTimeZone("+08:00"), false);
  assert.equal(isValidIanaTimeZone(""), false);

  const explicit = resolveReaderTimezone({
    explicitTimeZone: "America/New_York",
    browserTimeZone: "Asia/Shanghai",
  });
  assert.equal(explicit.timeZone, "America/New_York");
  assert.equal(explicit.source, "explicit");
  assert.equal(explicit.fallbackNotice, null);

  const browser = resolveReaderTimezone({
    explicitTimeZone: "",
    browserTimeZone: "Asia/Shanghai",
  });
  assert.equal(browser.timeZone, "Asia/Shanghai");
  assert.equal(browser.source, "browser");
  assert.equal(browser.fallbackNotice, null);

  const badExplicit = resolveReaderTimezone({
    explicitTimeZone: "Invalid/Zone",
    browserTimeZone: "Asia/Shanghai",
  });
  assert.equal(badExplicit.timeZone, "UTC");
  assert.equal(badExplicit.source, "utc-fallback");
  assert.ok(badExplicit.fallbackNotice && badExplicit.fallbackNotice.includes("UTC"));

  const badBrowser = resolveReaderTimezone({
    explicitTimeZone: null,
    browserTimeZone: "Not/A_Zone",
  });
  assert.equal(badBrowser.timeZone, "UTC");
  assert.equal(badBrowser.source, "utc-fallback");
  assert.ok(badBrowser.fallbackNotice && badBrowser.fallbackNotice.includes("UTC"));
});

test("validateTimeWindows validates default, cross-midnight, 24:00, and rejects gaps/overlaps", () => {
  const defRes = validateTimeWindows(DEFAULT_TIME_WINDOWS);
  assert.equal(defRes.ok, true);

  const crossMidnight: TimeWindowConfig[] = [
    { id: "night", label: "夜间", start: "22:00", end: "06:00" },
    { id: "day", label: "日间", start: "06:00", end: "14:00" },
    { id: "eve", label: "傍晚", start: "14:00", end: "22:00" },
  ];
  assert.equal(validateTimeWindows(crossMidnight).ok, true);

  // Gap error locates uncovered range
  const withGap: TimeWindowConfig[] = [
    { id: "a", label: "A", start: "00:00", end: "10:00" },
    { id: "b", label: "B", start: "12:00", end: "24:00" },
  ];
  const gapRes = validateTimeWindows(withGap);
  assert.equal(gapRes.ok, false);
  if (!gapRes.ok) {
    assert.match(gapRes.error, /10:00/);
    assert.match(gapRes.error, /12:00/);
  }

  // Overlap error locates overlapping windows
  const withOverlap: TimeWindowConfig[] = [
    { id: "a", label: "A", start: "00:00", end: "13:00" },
    { id: "b", label: "B", start: "12:00", end: "24:00" },
  ];
  const overlapRes = validateTimeWindows(withOverlap);
  assert.equal(overlapRes.ok, false);
  if (!overlapRes.ok) {
    assert.match(overlapRes.error, /12:00/);
  }

  // 24:00 cannot be start
  const badStart: TimeWindowConfig[] = [
    { id: "a", label: "A", start: "24:00", end: "12:00" },
    { id: "b", label: "B", start: "12:00", end: "24:00" },
  ];
  assert.equal(validateTimeWindows(badStart).ok, false);
});

test("C02: 2026-12-31T02:30:00Z yields Shanghai 早间 and New York previous-day 晚间; 2026-12-30T20:00:00Z only in Shanghai", () => {
  const visitNowMs = Date.parse("2026-12-31T02:30:00Z");

  const shWin = resolveCurrentWindow(visitNowMs, "Asia/Shanghai");
  assert.equal(shWin.localDate, "2026-12-31");
  assert.equal(shWin.window.label, "早间");
  assert.equal(new Date(shWin.startUtcMs).toISOString(), "2026-12-30T16:00:00.000Z");
  assert.equal(new Date(shWin.endUtcMs).toISOString(), "2026-12-31T04:00:00.000Z");
  assert.equal(formatDateTimeInTimeZone("2026-12-31T02:30:00Z", "Asia/Shanghai"), "2026-12-31 10:30");

  const nyWin = resolveCurrentWindow(visitNowMs, "America/New_York");
  assert.equal(nyWin.localDate, "2026-12-30");
  assert.equal(nyWin.window.label, "晚间");
  assert.equal(new Date(nyWin.startUtcMs).toISOString(), "2026-12-30T23:00:00.000Z");
  assert.equal(new Date(nyWin.endUtcMs).toISOString(), "2026-12-31T05:00:00.000Z");
  assert.equal(formatDateTimeInTimeZone("2026-12-31T02:30:00Z", "America/New_York"), "2026-12-30 21:30");

  const events = [
    makeEvent("evt_sh_only", { published_at: "2026-12-30T20:00:00Z" }),
    makeEvent("evt_both", { published_at: "2026-12-31T01:00:00Z" }),
    makeEvent("evt_future", { published_at: "2026-12-31T03:00:00Z" }),
  ];

  const shFiltered = filterEventsForWindow(events, shWin, visitNowMs);
  assert.deepEqual(
    shFiltered.map(e => e.id),
    ["evt_sh_only", "evt_both"]
  );

  const nyFiltered = filterEventsForWindow(events, nyWin, visitNowMs);
  assert.deepEqual(
    nyFiltered.map(e => e.id),
    ["evt_both"]
  );
});

test("C03: half-open boundaries, cross-midnight custom windows, and rolling 24h identical across timezones", () => {
  // Event right at Shanghai 12:00 (2026-12-31T04:00:00Z)
  const boundaryEvt = makeEvent("evt_noon", { published_at: "2026-12-31T04:00:00Z" });
  const beforeNoonMs = Date.parse("2026-12-31T03:59:59Z");
  const atNoonMs = Date.parse("2026-12-31T04:00:00Z");

  const morningWin = resolveCurrentWindow(beforeNoonMs, "Asia/Shanghai");
  assert.equal(morningWin.window.label, "早间");
  assert.equal(filterEventsForWindow([boundaryEvt], morningWin, beforeNoonMs).length, 0);

  const afternoonWin = resolveCurrentWindow(atNoonMs, "Asia/Shanghai");
  assert.equal(afternoonWin.window.label, "午间");
  assert.deepEqual(
    filterEventsForWindow([boundaryEvt], afternoonWin, atNoonMs).map(e => e.id),
    ["evt_noon"]
  );

  // Cross-midnight window: 22:00 - 06:00
  const customWindows: TimeWindowConfig[] = [
    { id: "night", label: "跨夜", start: "22:00", end: "06:00" },
    { id: "day", label: "白班", start: "06:00", end: "22:00" },
  ];
  // Shanghai 2026-12-31 02:00 = 2026-12-30T18:00:00Z -> night window [2026-12-30 22:00, 2026-12-31 06:00)
  // = [2026-12-30T14:00:00Z, 2026-12-30T22:00:00Z)
  const nightNowMs = Date.parse("2026-12-30T18:00:00Z");
  const nightWin = resolveCurrentWindow(nightNowMs, "Asia/Shanghai", customWindows);
  assert.equal(nightWin.window.id, "night");
  assert.equal(new Date(nightWin.startUtcMs).toISOString(), "2026-12-30T14:00:00.000Z");
  assert.equal(new Date(nightWin.endUtcMs).toISOString(), "2026-12-30T22:00:00.000Z");

  // Rolling 24h at 2026-12-31T02:30:00Z: identical event set regardless of timezone
  const visitNowMs = Date.parse("2026-12-31T02:30:00Z");
  const rollingPool = [
    makeEvent("evt_too_old", { published_at: "2026-12-30T02:29:59Z" }),
    makeEvent("evt_start_inclusive", { published_at: "2026-12-30T02:30:00Z" }),
    makeEvent("evt_mid", { published_at: "2026-12-30T20:00:00Z" }),
    makeEvent("evt_end_exclusive", { published_at: "2026-12-31T02:30:00Z" }),
  ];
  const shRolling = filterEventsForRolling(rollingPool, visitNowMs, 24);
  const nyRolling = filterEventsForRolling(rollingPool, visitNowMs, 24);
  assert.deepEqual(
    shRolling.map(e => e.id),
    ["evt_start_inclusive", "evt_mid"]
  );
  assert.deepEqual(
    nyRolling.map(e => e.id),
    shRolling.map(e => e.id)
  );
  // Labels differ between timezones for the same event
  assert.notEqual(
    formatDateTimeInTimeZone(shRolling[1].display_time, "Asia/Shanghai"),
    formatDateTimeInTimeZone(nyRolling[1].display_time, "America/New_York")
  );
});

test("C04: America/New_York DST 23h spring-forward (2026-03-08) and 25h fall-back (2026-11-01)", () => {
  const tz = "America/New_York";

  // Spring forward: 2026-03-08 natural day is 23 hours
  const springStart = localWallTimeToUtcMs(2026, 3, 8, 0, 0, tz);
  const springEnd = localWallTimeToUtcMs(2026, 3, 8, 24, 0, tz);
  assert.equal((springEnd - springStart) / 3600_000, 23);

  // Skipped local time 2026-03-08 02:30 rolls forward to 03:00 EDT (07:00:00Z)
  const skippedBoundary = localWallTimeToUtcMs(2026, 3, 8, 2, 30, tz);
  assert.equal(new Date(skippedBoundary).toISOString(), "2026-03-08T07:00:00.000Z");

  // Fall back: 2026-11-01 natural day is 25 hours
  const fallStart = localWallTimeToUtcMs(2026, 11, 1, 0, 0, tz);
  const fallEnd = localWallTimeToUtcMs(2026, 11, 1, 24, 0, tz);
  assert.equal((fallEnd - fallStart) / 3600_000, 25);

  // Repeated local time 2026-11-01 01:30 boundary picks FIRST occurrence (05:30:00Z EDT)
  const repeatedBoundary = localWallTimeToUtcMs(2026, 11, 1, 1, 30, tz);
  assert.equal(new Date(repeatedBoundary).toISOString(), "2026-11-01T05:30:00.000Z");

  // Two distinct events at the two local 01:30 instants (EDT 05:30Z and EST 06:30Z)
  const evtFirst0130 = makeEvent("evt_dst_first", { published_at: "2026-11-01T05:30:00Z" });
  const evtSecond0130 = makeEvent("evt_dst_second", { published_at: "2026-11-01T06:30:00Z" });
  assert.equal(formatDateTimeInTimeZone(evtFirst0130.display_time, tz), "2026-11-01 01:30");
  assert.equal(formatDateTimeInTimeZone(evtSecond0130.display_time, tz), "2026-11-01 01:30");

  // Under default morning window [00:00, 12:00) on 2026-11-01 (13 hours long!), BOTH events are visible
  const visitMorningMs = Date.parse("2026-11-01T15:00:00Z"); // 10:00 EST
  const fallMorning = resolveCurrentWindow(visitMorningMs, tz);
  assert.equal((fallMorning.endUtcMs - fallMorning.startUtcMs) / 3600_000, 13);
  const visible = filterEventsForWindow([evtFirst0130, evtSecond0130], fallMorning, visitMorningMs);
  assert.deepEqual(
    visible.map(e => e.id),
    ["evt_dst_first", "evt_dst_second"]
  );

  // Even with a custom boundary at 01:30, adjacent windows share FIRST 01:30 (05:30Z) -> zero loss, zero dup
  const splitAt0130: TimeWindowConfig[] = [
    { id: "early", label: "凌晨", start: "00:00", end: "01:30" },
    { id: "rest", label: "其余", start: "01:30", end: "24:00" },
  ];
  const wEarly = resolveCurrentWindow(Date.parse("2026-11-01T05:00:00Z"), tz, splitAt0130);
  const wRest = resolveCurrentWindow(Date.parse("2026-11-01T07:00:00Z"), tz, splitAt0130);
  assert.equal(wEarly.endUtcMs, wRest.startUtcMs);
  assert.equal(new Date(wEarly.endUtcMs).toISOString(), "2026-11-01T05:30:00.000Z");
  // First 01:30 (05:30Z) is at start of wRest; second 01:30 (06:30Z) is inside wRest -> both readable, zero dup
  assert.equal(filterEventsForWindow([evtFirst0130, evtSecond0130], wEarly, Date.parse("2026-11-01T05:29:59Z")).length, 0);
  assert.deepEqual(
    filterEventsForWindow([evtFirst0130, evtSecond0130], wRest, Date.parse("2026-11-01T07:00:00Z")).map(e => e.id),
    ["evt_dst_first", "evt_dst_second"]
  );
});

test("C05: cross-year event 2026-12-31T16:05:00Z maps to 2027-01 in Shanghai and 2026-12 in New York, with adjacent UTC shard loading & dedup", () => {
  const iso = "2026-12-31T16:05:00Z";
  assert.equal(getLocalMonthInTimeZone(iso, "Asia/Shanghai"), "2027-01");
  assert.equal(getLocalDateInTimeZone(iso, "Asia/Shanghai"), "2027-01-01");
  assert.equal(getLocalMonthInTimeZone(iso, "America/New_York"), "2026-12");
  assert.equal(getLocalDateInTimeZone(iso, "America/New_York"), "2026-12-31");

  // Adjacent UTC shards for local month 2027-01 in Shanghai must include 2026-12 and 2027-01
  assert.deepEqual(getUtcMonthsForLocalMonth("2027-01", "Asia/Shanghai"), [
    "2026-12",
    "2027-01",
  ]);
  // Adjacent UTC shards for local month 2026-12 in New York must include 2026-12 and 2027-01
  assert.deepEqual(getUtcMonthsForLocalMonth("2026-12", "America/New_York"), [
    "2026-12",
    "2027-01",
  ]);
  // Local date range across year boundary
  assert.deepEqual(
    getUtcMonthsForLocalRange("2027-01-01", "2027-01-01", "Asia/Shanghai"),
    ["2026-12", "2027-01"]
  );

  // Deduplication by event ID
  const duped = [
    makeEvent("evt_cross_year", { published_at: iso }),
    makeEvent("evt_cross_year", { published_at: iso }),
    makeEvent("evt_other", { published_at: "2026-12-31T01:00:00Z" }),
  ];
  const deduped = dedupeEventsById(duped);
  assert.deepEqual(
    deduped.map(e => e.id),
    ["evt_cross_year", "evt_other"]
  );
});

test("C06: undated event falls back to collected_at; late revision never moves window but appears in revision updates", () => {
  const visitNowMs = Date.parse("2026-12-31T02:30:00Z");
  const shWin = resolveCurrentWindow(visitNowMs, "Asia/Shanghai");

  const undated = makeEvent("evt_undated", {
    published_at: null,
    collected_at: "2026-12-30T21:00:00Z",
    updated_at: "2026-12-30T21:05:00Z",
  });
  const effUndated = getEffectiveEventTime(undated);
  assert.equal(effUndated.kind, "collected");
  assert.equal(effUndated.iso, "2026-12-30T21:00:00Z");

  // Old news published Dec 28, revised Dec 31 01:00Z (revision_count = 2)
  const oldRevised = makeEvent("evt_old_revised", {
    published_at: "2026-12-28T10:00:00Z",
    collected_at: "2026-12-28T11:00:00Z",
    updated_at: "2026-12-31T01:00:00Z",
    revision_count: 2,
  });

  const currentWindow = filterEventsForWindow([undated, oldRevised], shWin, visitNowMs);
  assert.deepEqual(
    currentWindow.map(e => e.id),
    ["evt_undated"]
  );

  const revisions = getRevisionUpdates(
    [undated, oldRevised],
    new Set(currentWindow.map(e => e.id)),
    visitNowMs
  );
  assert.deepEqual(
    revisions.map(e => e.id),
    ["evt_old_revised"]
  );
});

test("C05/search: timezone-aware search filters by local date, loads adjacent UTC shards, and deduplicates by ID", () => {
  const crossYearRecord = {
    id: "evt_cross_year",
    issue: "2026-12-31",
    section: "ai-creator" as const,
    tags: ["跨年"],
    title: "跨年模型发布",
    summary: "UTC 2026-12-31 16:05 发布。",
    publisher: "Example AI",
    display_time: "2026-12-31T16:05:00Z",
    display_time_kind: "published" as const,
    published_at: "2026-12-31T16:05:00Z",
    collected_at: "2026-12-31T16:10:00Z",
    updated_at: "2026-12-31T16:10:00Z",
    revision_count: 1,
    ai_assisted: true,
    order: 0,
  };

  // Duplicate records across shards should be deduplicated by ID
  const shJan = filterAndSortNewsRecords(
    [crossYearRecord, crossYearRecord],
    {
      from: "2027-01-01",
      to: "2027-01-31",
      timeZone: "Asia/Shanghai",
    }
  );
  assert.deepEqual(
    shJan.map(r => r.id),
    ["evt_cross_year"]
  );

  // Same range in New York should NOT match (local date is 2026-12-31)
  const nyJan = filterAndSortNewsRecords([crossYearRecord], {
    from: "2027-01-01",
    to: "2027-01-31",
    timeZone: "America/New_York",
  });
  assert.equal(nyJan.length, 0);

  // In New York, 2026-12-01..2026-12-31 matches
  const nyDec = filterAndSortNewsRecords([crossYearRecord], {
    from: "2026-12-01",
    to: "2026-12-31",
    timeZone: "America/New_York",
  });
  assert.deepEqual(
    nyDec.map(r => r.id),
    ["evt_cross_year"]
  );

  // Adjacent UTC shard selection for Shanghai 2027-01-01..2027-01-31 includes 2026-12 shard!
  const available = [
    { month: "2027-01", count: 2 },
    { month: "2026-12", count: 5 },
    { month: "2026-11", count: 3 },
  ];
  assert.deepEqual(
    selectMonthsForTimeZone(available, "Asia/Shanghai", "2027-01-01", "2027-01-31"),
    ["2027-01", "2026-12"]
  );
});

test("B1 regression: buildMonthIndexes preserves global producer issueOrder across UTC month shards", async () => {
  const { buildNewsStoreFromSnapshot } = await import("../src/utils/news.ts");
  const { parseNewsSnapshot } = await import("../src/utils/newsSchema.ts");

  const snap = parseNewsSnapshot({
    version: 2,
    updated_at: "2027-01-01T02:00:00Z",
    coverage: "complete",
    events: [
      {
        id: "evt_dec_rank0",
        profile: "ai-creator",
        tags: ["AI"],
        published_at: "2026-12-31T23:00:00Z",
        collected_at: "2026-12-31T23:05:00Z",
        ai_assisted: true,
        revisions: [
          {
            revision: 1,
            updated_at: "2026-12-31T23:10:00Z",
            title: "最高重要度跨年事件（12月UTC）",
            summary: "摘要",
            primary: { publisher: "OpenAI", url: "https://openai.com/news/rank0" },
            links: [],
          },
        ],
      },
      {
        id: "evt_jan_rank1",
        profile: "tech-news",
        tags: ["Tech"],
        published_at: "2027-01-01T00:30:00Z",
        collected_at: "2027-01-01T00:35:00Z",
        ai_assisted: true,
        revisions: [
          {
            revision: 1,
            updated_at: "2027-01-01T00:40:00Z",
            title: "次高重要度事件（1月UTC）",
            summary: "摘要",
            primary: { publisher: "Tech", url: "https://example.org/rank1" },
            links: [],
          },
        ],
      },
      {
        id: "evt_dec_rank2",
        profile: "tech-blog",
        tags: ["Blog"],
        published_at: "2026-12-31T22:00:00Z",
        collected_at: "2026-12-31T22:05:00Z",
        ai_assisted: true,
        revisions: [
          {
            revision: 1,
            updated_at: "2026-12-31T22:10:00Z",
            title: "第三重要度事件（12月UTC）",
            summary: "摘要",
            primary: { publisher: "Blog", url: "https://example.org/rank2" },
            links: [],
          },
        ],
      },
      {
        id: "evt_jan_rank3",
        profile: "finance-news",
        tags: ["Fin"],
        published_at: "2027-01-01T01:00:00Z",
        collected_at: "2027-01-01T01:05:00Z",
        ai_assisted: true,
        revisions: [
          {
            revision: 1,
            updated_at: "2027-01-01T01:10:00Z",
            title: "第四重要度事件（1月UTC）",
            summary: "摘要",
            primary: { publisher: "Fin", url: "https://example.org/rank3" },
            links: [],
          },
        ],
      },
    ],
  });

  const store = buildNewsStoreFromSnapshot(snap, true);
  const merged = store.monthIndexes.flatMap(m => m.records);
  merged.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id)));

  // Global producer order [0, 1, 2, 3] must survive UTC-month sharding & merging
  assert.deepEqual(
    merged.map(r => [r.id, r.order]),
    [
      ["evt_dec_rank0", 0],
      ["evt_jan_rank1", 1],
      ["evt_dec_rank2", 2],
      ["evt_jan_rank3", 3],
    ]
  );
  // Featured Top-3 matches global producer Top-3
  assert.deepEqual(
    merged.slice(0, 3).map(r => r.id),
    ["evt_dec_rank0", "evt_jan_rank1", "evt_dec_rank2"]
  );
});

test("B2 regression: parseWindowsSpec supports default, night_shift cross-midnight, JSON, compact, and invalid fallback", async () => {
  const { parseWindowsSpec } = await import("../src/utils/newsClient.ts");

  const def = parseWindowsSpec(null);
  assert.equal(def.preset, "default");
  assert.equal(def.windows.length, 3);

  const night = parseWindowsSpec("night_shift");
  assert.equal(night.preset, "night_shift");
  assert.equal(night.windows[0].start, "22:00");
  assert.equal(night.windows[0].end, "06:00");

  // Resolve 2026-12-31 02:30 Asia/Shanghai in night_shift -> falls in cross-midnight [22:00, 06:00)
  const resolved = resolveCurrentWindow(
    Date.parse("2026-12-30T18:30:00Z"),
    "Asia/Shanghai",
    night.windows
  );
  assert.equal(resolved.window.label, "夜班跨夜");
  assert.equal(resolved.startUtcMs, Date.parse("2026-12-30T14:00:00Z"));
  assert.equal(resolved.endUtcMs, Date.parse("2026-12-30T22:00:00Z"));

  const customCompact = parseWindowsSpec("夜班=23:00-07:00,白班=07:00-23:00");
  assert.equal(customCompact.preset, "custom");
  assert.equal(customCompact.windows.length, 2);

  const customJson = parseWindowsSpec(
    JSON.stringify([
      { id: "a", label: "前半日", start: "00:00", end: "12:00" },
      { id: "b", label: "后半日", start: "12:00", end: "24:00" },
    ])
  );
  assert.equal(customJson.preset, "custom");
  assert.equal(customJson.windows.length, 2);

  // Invalid overlapping windows fall back safely to default
  const invalid = parseWindowsSpec("A=00:00-14:00,B=12:00-24:00");
  assert.equal(invalid.preset, "default");
});


