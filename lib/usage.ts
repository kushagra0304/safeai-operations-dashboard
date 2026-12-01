import source from "../data/service-usage.json";

export interface UsageRecord {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
}

export const rawRecords: readonly UsageRecord[] = source;

// Exclude the explicitly disputed identifier before lowercasing names.
// Fingerprints use fields in a fixed order, independent of object key order.
export function cleanRecords(records: readonly UsageRecord[]) {
  const seen = new Set<string>();
  return records
    .filter((row) => row.service !== "Payments-API")
    .filter((row) => {
      const fingerprint = JSON.stringify([
        row.date,
        row.service,
        row.region,
        row.requests,
        row.errors,
        row.p95_ms,
        row.cost_usd,
      ]);
      if (seen.has(fingerprint)) return false;
      seen.add(fingerprint);
      return true;
    })
    .map((row) => ({ ...row, service: row.service.toLowerCase() }));
}

export const records = cleanRecords(rawRecords);
export const services = [...new Set(records.map((row) => row.service))].sort();
export const bounds = {
  start: records.reduce(
    (min, row) => (row.date < min ? row.date : min),
    records[0].date,
  ),
  end: records.reduce(
    (max, row) => (row.date > max ? row.date : max),
    records[0].date,
  ),
};

export function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function datesBetween(start: string, end: string) {
  const dates: string[] = [];
  for (let date = start; date <= end; date = shiftDate(date, 1))
    dates.push(date);
  return dates;
}

export function summarize(rows: readonly UsageRecord[]) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const cost = rows.reduce((sum, row) => sum + row.cost_usd, 0);
  return {
    requests,
    errors,
    cost,
    errorRate: requests > 0 ? (errors / requests) * 100 : null,
  };
}

export const warningThresholds = { relative: 50, percentagePoints: 0.2 };

export function isWorsening(before: number, after: number) {
  const absolute = after - before;
  return (
    absolute >= warningThresholds.percentagePoints &&
    (before === 0 || (absolute / before) * 100 >= warningThresholds.relative)
  );
}

export function compareWindows(
  rows: readonly UsageRecord[],
  start: string,
  end: string,
  names: string[],
) {
  const recentStart = shiftDate(end, -6);
  const previousEnd = shiftDate(end, -7);
  const previousStart = shiftDate(end, -13);
  const windows = { previousStart, previousEnd, recentStart, recentEnd: end };
  const comparisons = names.map((service) => {
    const own = rows.filter((row) => row.service === service);
    const previous = own.filter(
      (row) => row.date >= previousStart && row.date <= previousEnd,
    );
    const recent = own.filter(
      (row) => row.date >= recentStart && row.date <= end,
    );
    const before = summarize(previous).errorRate;
    const after = summarize(recent).errorRate;
    const complete = (items: UsageRecord[], from: string, to: string) =>
      datesBetween(from, to).every(
        (date) => items.filter((row) => row.date === date).length === 1,
      );
    const insufficient =
      start > previousStart
        ? "Select at least 14 days to compare trends."
        : !complete(previous, previousStart, previousEnd) ||
            !complete(recent, recentStart, end)
          ? "Missing daily records in the comparison windows."
          : before === null || after === null
            ? "No requests in one or both comparison windows."
            : null;
    const change = before !== null && after !== null ? after - before : null;
    return {
      service,
      before,
      after,
      change,
      relativeChange:
        before !== null && before > 0 && change !== null
          ? (change / before) * 100
          : null,
      insufficient,
      worsening:
        !insufficient &&
        before !== null &&
        after !== null &&
        isWorsening(before, after),
    };
  });
  return {
    windows,
    warnings: comparisons
      .filter((item) => item.worsening)
      .sort((a, b) => b.change! - a.change!),
    insufficient: comparisons.filter((item) => item.insufficient),
    comparedCount: comparisons.filter((item) => !item.insufficient).length,
  };
}

export function getUsage(filters: {
  start: string;
  end: string;
  service?: string;
}) {
  const { start, end, service } = filters;
  const selectedServices = service ? [service] : services;
  const dates = datesBetween(start, end);
  const selected = records.filter(
    (row) =>
      row.date >= start &&
      row.date <= end &&
      (!service || row.service === service),
  );
  const totals = summarize(selected);
  const summary = {
    ...totals,
    requests: selected.length ? totals.requests : null,
    errors: selected.length ? totals.errors : null,
    cost: selected.length ? totals.cost : null,
  };
  const daily = dates.map((date) => {
    const rows = selected.filter((row) => row.date === date);
    const totals = summarize(rows);
    return {
      date,
      requests: rows.length ? totals.requests : null,
      cost: rows.length ? totals.cost : null,
      errorRate: totals.errorRate,
      errors: rows.length ? totals.errors : null,
      observedServices: new Set(rows.map((row) => row.service)).size,
      expectedServices: selectedServices.length,
    };
  });
  const serviceRows = selectedServices.map((name) => {
    const rows = selected.filter((row) => row.service === name);
    const latest = rows
      .filter((row) => row.p95_ms !== null)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return {
      service: name,
      ...summarize(rows),
      observedDays: new Set(rows.map((row) => row.date)).size,
      expectedDays: dates.length,
      p95: latest?.p95_ms ?? null,
      p95Date: latest?.date ?? null,
    };
  });
  return {
    filters,
    options: { services, bounds },
    summary,
    daily,
    services: serviceRows,
    trends: compareWindows(selected, start, end, selectedServices),
    quality: {
      rawCount: rawRecords.length,
      cleanedCount: records.length,
      removedUppercase: rawRecords.filter(
        (row) => row.service === "Payments-API",
      ).length,
      removedDuplicates:
        rawRecords.length -
        records.length -
        rawRecords.filter((row) => row.service === "Payments-API").length,
      missingDays: services.flatMap((name) =>
        datesBetween(bounds.start, bounds.end)
          .filter(
            (date) =>
              !records.some((row) => row.service === name && row.date === date),
          )
          .map((date) => ({ service: name, date })),
      ),
      missingLatency: records
        .filter((row) => row.p95_ms === null)
        .map((row) => ({ service: row.service, date: row.date })),
      selectedObserved: selected.length,
      selectedExpected: dates.length * selectedServices.length,
    },
  };
}

export type UsageResponse = ReturnType<typeof getUsage>;

export function parseFilters(params: URLSearchParams) {
  const start = params.get("start") ?? bounds.start;
  const end = params.get("end") ?? bounds.end;
  const service = params.get("service") ?? undefined;
  const validDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!validDate(start) || !validDate(end))
    throw new Error("Use valid dates in YYYY-MM-DD format.");
  if (start > end) throw new Error("Start date must be on or before end date.");
  if (start < bounds.start || end > bounds.end)
    throw new Error(`Dates must be between ${bounds.start} and ${bounds.end}.`);
  if (service !== undefined && !services.includes(service))
    throw new Error("Unknown service. Choose a service from the list.");
  return { start, end, service };
}
