import { describe, expect, it } from "vitest";
import {
  cleanRecords,
  compareWindows,
  datesBetween,
  getUsage,
  isWorsening,
  parseFilters,
  rawRecords,
  records,
  services,
  summarize,
  type UsageRecord,
} from "../lib/usage";
import { GET } from "../app/api/usage/route";

const defaults = { start: "2026-10-01", end: "2026-10-30" };
const makeRow = (date: string, errors = 1, requests = 100): UsageRecord => ({
  date,
  service: "example",
  region: "test",
  requests,
  errors,
  p95_ms: null,
  cost_usd: 1,
});

describe("deterministic cleanup", () => {
  it("preserves the raw input and applies exactly two exclusions", () => {
    const before = JSON.stringify(rawRecords);
    const cleaned = cleanRecords(rawRecords);
    expect(JSON.stringify(rawRecords)).toBe(before);
    expect(rawRecords).toHaveLength(241);
    expect(cleaned).toHaveLength(239);
    expect(services).toHaveLength(8);
    expect(
      cleaned.every((row) => row.service === row.service.toLowerCase()),
    ).toBe(true);
  });
  it("excludes the disputed uppercase entry and keeps the lowercase October 19 entry", () => {
    expect(
      records.filter(
        (row) => row.service === "payments-api" && row.date === "2026-10-19",
      ),
    ).toEqual([expect.objectContaining({ requests: 95398, cost_usd: 96.98 })]);
    expect(
      records.some(
        (row) => row.requests === 588035 && row.date === "2026-10-19",
      ),
    ).toBe(false);
  });
  it("retains only one exact October 12 duplicate and preserves distinct records", () => {
    expect(
      records.filter(
        (row) => row.service === "payments-api" && row.date === "2026-10-12",
      ),
    ).toHaveLength(1);
    const row = makeRow("2026-10-01");
    expect(
      cleanRecords([row, { ...row }, { ...row, requests: 101 }]),
    ).toHaveLength(2);
  });
  it("retains both null latency readings without losing other metrics", () => {
    expect(records.filter((row) => row.p95_ms === null)).toHaveLength(2);
    const report = getUsage({
      start: "2026-10-05",
      end: "2026-10-05",
      service: "media-resize",
    });
    expect(report.services[0]).toMatchObject({
      p95: null,
      p95Date: null,
      requests: 56975,
      observedDays: 1,
    });
  });
});

describe("metrics and coverage", () => {
  it("uses request-weighted errors rather than a mean of daily rates", () => {
    expect(
      summarize([
        makeRow("2026-10-01", 10, 100),
        makeRow("2026-10-02", 0, 900),
      ]),
    ).toMatchObject({ requests: 1000, errors: 10, errorRate: 1, cost: 2 });
  });
  it("avoids zero division and returns an unavailable rate", () => {
    expect(summarize([]).errorRate).toBeNull();
    expect(summarize([makeRow("2026-10-01", 0, 0)]).errorRate).toBeNull();
  });
  it("returns a gap rather than zero for a missing service-day", () => {
    const report = getUsage({
      start: "2026-10-18",
      end: "2026-10-20",
      service: "web-gateway",
    });
    expect(report.daily[1]).toMatchObject({
      date: "2026-10-19",
      requests: null,
      cost: null,
      errors: null,
      errorRate: null,
      observedServices: 0,
      expectedServices: 1,
    });
    expect(report.services[0]).toMatchObject({
      observedDays: 2,
      expectedDays: 3,
    });
    expect(report.daily[0].requests).toBeGreaterThan(0);
  });
  it("returns unavailable totals when the entire selection has no records", () => {
    const report = getUsage({
      start: "2026-10-19",
      end: "2026-10-19",
      service: "web-gateway",
    });
    expect(report.summary).toEqual({
      requests: null,
      errors: null,
      errorRate: null,
      cost: null,
    });
  });
  it("annotates incomplete all-service daily totals", () => {
    const report = getUsage(defaults);
    expect(report.daily.find((row) => row.date === "2026-10-19")).toMatchObject(
      { observedServices: 7, expectedServices: 8 },
    );
    expect(report.quality).toMatchObject({
      selectedObserved: 239,
      selectedExpected: 240,
      removedDuplicates: 1,
      removedUppercase: 1,
    });
    expect(report.quality.missingDays).toEqual([
      { service: "web-gateway", date: "2026-10-19" },
    ]);
  });
  it("uses inclusive date filters and excludes unselected services", () => {
    const report = getUsage({
      start: "2026-10-01",
      end: "2026-10-01",
      service: "auth-api",
    });
    expect(report.daily).toHaveLength(1);
    expect(report.services).toHaveLength(1);
    expect(report.summary).toMatchObject({
      requests: 179502,
      errors: 263,
      cost: 39.13,
    });
    expect(report.options.services).toHaveLength(8);
  });
  it("labels the latest available p95 without averaging or inventing a missing reading", () => {
    const report = getUsage({
      start: "2026-10-14",
      end: "2026-10-15",
      service: "auth-api",
    });
    expect(report.services[0].p95Date).toBe("2026-10-14");
    expect(report.services[0].p95).toBe(
      records.find(
        (row) => row.service === "auth-api" && row.date === "2026-10-14",
      )?.p95_ms,
    );
  });
});

describe("trend comparisons", () => {
  it("flags search at approximately 0.84% → 2.70% and discloses gateway coverage", () => {
    const trends = getUsage(defaults).trends;
    expect(trends.warnings.map((row) => row.service)).toEqual(["search"]);
    expect(trends.warnings[0].before).toBeCloseTo(0.84, 2);
    expect(trends.warnings[0].after).toBeCloseTo(2.7, 2);
    expect(trends.insufficient.map((row) => row.service)).toEqual([
      "web-gateway",
    ]);
  });
  it("requires both relative and absolute thresholds, including a zero baseline", () => {
    expect(isWorsening(0.1, 0.2)).toBe(false);
    expect(isWorsening(1, 1.3)).toBe(false);
    expect(isWorsening(1, 1.5)).toBe(true);
    expect(isWorsening(0, 0.2)).toBe(true);
    expect(isWorsening(0, 0.1)).toBe(false);
    expect(isWorsening(2, 1)).toBe(false);
  });
  it("requires 14 selected calendar days and respects service selection", () => {
    const short = getUsage({
      start: "2026-10-18",
      end: "2026-10-30",
      service: "search",
    }).trends;
    expect(short.warnings).toHaveLength(0);
    expect(short.insufficient).toHaveLength(1);
    expect(
      getUsage({ ...defaults, service: "auth-api" }).trends.warnings,
    ).toHaveLength(0);
  });
  it("does not compare a window with zero requests", () => {
    const rows = datesBetween("2026-10-01", "2026-10-14").map((date, index) =>
      makeRow(date, 0, index < 7 ? 0 : 100),
    );
    const result = compareWindows(rows, "2026-10-01", "2026-10-14", [
      "example",
    ]);
    expect(result.warnings).toHaveLength(0);
    expect(result.insufficient[0].insufficient).toContain("No requests");
  });
});

describe("API contract", () => {
  it("serves usable defaults without query parameters", async () => {
    const response = GET(new Request("http://localhost/api/usage"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.services).toHaveLength(8);
    expect(body.daily).toHaveLength(30);
    expect(body.summary.errorRate).toBeGreaterThan(0);
  });
  it("serves filtered summaries", async () => {
    const response = GET(
      new Request(
        "http://localhost/api/usage?service=auth-api&start=2026-10-01&end=2026-10-01",
      ),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).summary.requests).toBe(179502);
  });
  it.each([
    "start=2026-10-32",
    "start=2026-02-30",
    "start=bad",
    "start=",
    "start=2026-10-20&end=2026-10-01",
    "start=2026-09-30",
    "end=2026-10-31",
    "service=unknown",
    "service=Payments-API",
    "service=",
  ])("rejects invalid filters: %s", async (query) => {
    const response = GET(new Request(`http://localhost/api/usage?${query}`));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toEqual(expect.any(String));
  });
  it("defaults dates independently", () => {
    expect(parseFilters(new URLSearchParams("start=2026-10-15"))).toMatchObject(
      { start: "2026-10-15", end: "2026-10-30" },
    );
  });
});
