"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronDown,
  CircleHelp,
  Database,
  DollarSign,
  Layers3,
  LayoutDashboard,
  LoaderCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { UsageResponse } from "../lib/usage";

const DEFAULTS = { start: "2026-10-01", end: "2026-10-30", service: "" };
const integer = new Intl.NumberFormat("en-US");
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});
const shortNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const percent = (value: number | null) =>
  value === null ? "N/A" : `${value.toFixed(2)}%`;
const dateLabel = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
type Metric = "errorRate" | "requests" | "cost";
type SortKey =
  | "service"
  | "requests"
  | "errors"
  | "errorRate"
  | "cost"
  | "p95"
  | "observedDays";
const metricLabels = {
  errorRate: "Error rate",
  requests: "Requests",
  cost: "Cost",
};

function TrendChart({
  data,
  metric,
}: {
  data: UsageResponse["daily"];
  metric: Metric;
}) {
  const gradientId = useId().replace(/:/g, "");
  const hasPoints = data.some((row) => row[metric] !== null);
  return (
    <div
      className="chart-wrap"
      role="img"
      aria-label={`Daily ${metricLabels[metric].toLowerCase()} trend. Exact values are available in the daily data table below.`}
    >
      {!hasPoints ? (
        <div className="chart-empty">
          No readings available for this selection.
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={data}
            margin={{ top: 18, right: 30, bottom: 8, left: 0 }}
            accessibilityLayer
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#168373" stopOpacity={0.14} />
                <stop offset="100%" stopColor="#168373" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="#e9eeec"
              strokeDasharray="4 4"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              tickFormatter={dateLabel}
              minTickGap={48}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#78857f", fontSize: 11 }}
              dy={12}
            />
            <YAxis
              width={62}
              tickFormatter={(value) =>
                metric === "errorRate"
                  ? `${value}%`
                  : metric === "cost"
                    ? `$${shortNumber.format(value)}`
                    : shortNumber.format(value)
              }
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#78857f", fontSize: 11 }}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]
                  .payload as UsageResponse["daily"][number];
                const value = row[metric];
                return (
                  <div className="chart-tooltip">
                    <strong>{dateLabel(row.date)}, 2026</strong>
                    <span>
                      {metricLabels[metric]}{" "}
                      <b>
                        {value === null
                          ? "N/A"
                          : metric === "errorRate"
                            ? percent(value)
                            : metric === "cost"
                              ? money.format(value)
                              : integer.format(value)}
                      </b>
                    </span>
                    <small>
                      {row.observedServices}/{row.expectedServices} services
                      reporting
                      {row.observedServices < row.expectedServices
                        ? " · Incomplete coverage"
                        : ""}
                    </small>
                  </div>
                );
              }}
            />
            <Area
              type="linear"
              dataKey={metric}
              fill={`url(#${gradientId})`}
              stroke="none"
              connectNulls={false}
              isAnimationActive={false}
              tooltipType="none"
            />
            <Line
              type="linear"
              dataKey={metric}
              stroke="#168373"
              strokeWidth={2.5}
              dot={data.length === 1 ? { r: 4 } : false}
              activeDot={{ r: 5, stroke: "white", strokeWidth: 3 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}

export default function Dashboard() {
  const [filters, setFilters] = useState(DEFAULTS);
  const [data, setData] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [metric, setMetric] = useState<Metric>("errorRate");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>(
    { key: "errorRate", direction: "desc" },
  );
  const invalidRange =
    !filters.start || !filters.end || filters.start > filters.end;

  useEffect(() => {
    if (invalidRange) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      start: filters.start,
      end: filters.end,
    });
    if (filters.service) params.set("service", filters.service);
    fetch(`/api/usage?${params}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error || "Unable to load usage.");
        return result as UsageResponse;
      })
      .then((result) => {
        setData(result);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error ? reason.message : "Unable to load usage.",
        );
        setLoading(false);
      });
    return () => controller.abort();
  }, [filters, attempt, invalidRange]);

  const rows = useMemo(() => {
    const selected = (data?.services ?? []).filter((row) =>
      row.service.toLowerCase().includes(search.toLowerCase().trim()),
    );
    return [...selected].sort((a, b) => {
      const left = a[sort.key];
      const right = b[sort.key];
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      const result =
        typeof left === "string" && typeof right === "string"
          ? left.localeCompare(right)
          : Number(left) - Number(right);
      return (
        (sort.direction === "asc" ? result : -result) ||
        a.service.localeCompare(b.service)
      );
    });
  }, [data, search, sort]);
  const reset = () => {
    setFilters(DEFAULTS);
    setSearch("");
    setMetric("errorRate");
    setSort({ key: "errorRate", direction: "desc" });
    setAttempt((value) => value + 1);
  };
  const sortBy = (key: SortKey) =>
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === "desc" ? "asc" : "desc",
    }));
  const sortHeader = (key: SortKey, label: string) => (
    <th
      scope="col"
      aria-sort={
        sort.key === key
          ? sort.direction === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <button onClick={() => sortBy(key)}>
        {label}
        {sort.key === key ? (
          sort.direction === "asc" ? (
            <ArrowUp size={12} />
          ) : (
            <ArrowDown size={12} />
          )
        ) : (
          <ChevronDown size={12} className="sort-idle" />
        )}
      </button>
    </th>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to dashboard
      </a>
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="SafeAI home">
          <span className="brand-mark">
            <ShieldCheck size={23} strokeWidth={2} />
          </span>
          <span>
            SafeAI<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="workspace">
          <span className="workspace-avatar">S</span>
          <div>
            <strong>Operations workspace</strong>
            <small>Service intelligence</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav aria-label="Main navigation">
          <a href="#main" className="nav-item active" aria-current="page">
            <LayoutDashboard size={17} />
            Overview
            <span className="nav-dot" />
          </a>
          <a href="#services" className="nav-item">
            <Layers3 size={17} />
            Services<span className="nav-count">8</span>
          </a>
          <a href="#data-quality" className="nav-item">
            <Database size={17} />
            Data quality
          </a>
        </nav>
        <div className="sidebar-note">
          <span className="note-icon">
            <Activity size={17} />
          </span>
          <strong>A clearer start to your day.</strong>
          <p>
            Your service signals, in one place. Investigate what needs
            attention.
          </p>
          <span>OCTOBER 2026 DATASET</span>
        </div>
        <div className="sidebar-footer">
          <span className="avatar">OL</span>
          <div>
            <strong>Operations lead</strong>
            <small>SafeAI assessment</small>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div>
            <span className="mobile-brand">SafeAI.</span>
            <span className="breadcrumb">
              Workspace <span>/</span> <strong>Overview</strong>
            </span>
          </div>
          <span className="dataset-badge">
            <span />
            Static dataset · Oct 2026
          </span>
        </header>
        <main id="main" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <p className="eyebrow">OPERATIONS / OVERVIEW</p>
              <h1>Service overview</h1>
              <p className="subtitle">
                Your morning read on reliability, traffic, and spend.
              </p>
            </div>
            <div className="period-label">
              <BarChart3 size={17} />
              <span>
                30 days. 8 services.<small>One place to start.</small>
              </span>
            </div>
          </div>

          <section className="filter-bar" aria-label="Dashboard filters">
            <label className="service-control">
              <span>Service</span>
              <select
                value={filters.service}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    service: event.target.value,
                  }))
                }
              >
                <option value="">All services</option>
                {(data?.options.services ?? []).map((service) => (
                  <option key={service} value={service}>
                    {service}
                  </option>
                ))}
              </select>
            </label>
            <div className="filter-divider" />
            <div className="date-controls">
              <label>
                <span>From</span>
                <input
                  type="date"
                  min={DEFAULTS.start}
                  max={DEFAULTS.end}
                  value={filters.start}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      start: event.target.value,
                    }))
                  }
                />
              </label>
              <ArrowRight size={15} aria-hidden="true" />
              <label>
                <span>To</span>
                <input
                  type="date"
                  min={DEFAULTS.start}
                  max={DEFAULTS.end}
                  value={filters.end}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      end: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <button className="reset-button" onClick={reset}>
              <RotateCcw size={14} />
              Reset
            </button>
          </section>

          {invalidRange ? (
            <div className="error-state" role="alert">
              <TriangleAlert size={22} />
              <h2>Check your date range</h2>
              <p>Choose a start date on or before the end date.</p>
              <button className="primary-button" onClick={reset}>
                Reset filters
              </button>
            </div>
          ) : error ? (
            <div className="error-state" role="alert">
              <TriangleAlert size={22} />
              <h2>We couldn’t load service usage</h2>
              <p>{error}</p>
              <button
                className="primary-button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </button>
            </div>
          ) : loading || !data ? (
            <div className="loading-state" role="status">
              <LoaderCircle className="spin" size={20} />
              <span>Loading service usage…</span>
              <div className="skeleton-grid">
                <i />
                <i />
                <i />
              </div>
              <div className="skeleton-chart" />
            </div>
          ) : (
            <div aria-busy={false}>
              <div className="metrics-grid" aria-label="Usage summary">
                <section className="metric-card">
                  <div className="metric-top">
                    <span>Error rate</span>
                    <span className="metric-icon">
                      <Activity size={17} />
                    </span>
                  </div>
                  <strong data-testid="summary-errorRate">
                    {percent(data.summary.errorRate)}
                  </strong>
                  <p>
                    {data.summary.errors === null
                      ? "No error readings available"
                      : `${integer.format(data.summary.errors)} errors across observed requests`}
                  </p>
                  <span className="metric-foot">
                    <span className="small-dot" />
                    Request-weighted · selected period
                  </span>
                </section>
                <section className="metric-card">
                  <div className="metric-top">
                    <span>Total requests</span>
                    <span className="metric-icon">
                      <ArrowUpRight size={18} />
                    </span>
                  </div>
                  <strong
                    data-testid="summary-requests"
                    title={
                      data.summary.requests === null
                        ? "No readings available"
                        : integer.format(data.summary.requests)
                    }
                  >
                    {data.summary.requests === null
                      ? "N/A"
                      : shortNumber.format(data.summary.requests)}
                  </strong>
                  <p>
                    {data.summary.requests === null
                      ? "No request readings available"
                      : `${integer.format(data.summary.requests)} requests processed`}
                  </p>
                  <span className="metric-foot">
                    {data.quality.selectedObserved} of{" "}
                    {data.quality.selectedExpected} service-days reporting
                  </span>
                </section>
                <section className="metric-card">
                  <div className="metric-top">
                    <span>Total cost</span>
                    <span className="metric-icon">
                      <DollarSign size={17} />
                    </span>
                  </div>
                  <strong data-testid="summary-cost">
                    {data.summary.cost === null
                      ? "N/A"
                      : money.format(data.summary.cost)}
                  </strong>
                  <p>USD · observed usage in selected period</p>
                  <span className="metric-foot">
                    {data.filters.service || "All services"} ·{" "}
                    {dateLabel(filters.start)}–{dateLabel(filters.end)}
                  </span>
                </section>
              </div>

              <section
                className={`attention-panel ${data.trends.warnings.length ? "has-warning" : ""}`}
                aria-labelledby="attention-title"
              >
                <div className="attention-heading">
                  <span className="attention-icon">
                    {data.trends.warnings.length ? (
                      <TriangleAlert size={19} />
                    ) : (
                      <Activity size={19} />
                    )}
                  </span>
                  <div>
                    <h2 id="attention-title">
                      {data.trends.warnings.length
                        ? "Worth a closer look"
                        : "Trend check"}
                      {data.trends.warnings.length > 0 && (
                        <span className="warning-count">
                          {data.trends.warnings.length} signal
                        </span>
                      )}
                    </h2>
                    <p>Last 7 days vs. previous 7 days within your selection</p>
                  </div>
                  <span className="auto-label">AUTOMATIC INSIGHTS</span>
                </div>
                {data.trends.warnings.map((warning) => (
                  <div className="warning-detail" key={warning.service}>
                    <div>
                      <strong>{warning.service} error rate is rising</strong>
                      <p>
                        {percent(warning.before)} →{" "}
                        <b>{percent(warning.after)}</b>
                        <span className="change-badge">
                          +{warning.change!.toFixed(2)} pp
                          {warning.relativeChange !== null
                            ? ` / +${Math.round(warning.relativeChange)}%`
                            : ""}
                        </span>
                      </p>
                      <small>
                        {dateLabel(data.trends.windows.previousStart)}–
                        {dateLabel(data.trends.windows.previousEnd)} compared
                        with {dateLabel(data.trends.windows.recentStart)}–
                        {dateLabel(data.trends.windows.recentEnd)}
                      </small>
                    </div>
                    <button
                      className="investigate-button"
                      onClick={() =>
                        setFilters((current) => ({
                          ...current,
                          service: warning.service,
                        }))
                      }
                    >
                      View service
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ))}
                {!data.trends.warnings.length && (
                  <p className="no-warning">
                    {data.trends.comparedCount ? (
                      <>
                        <Check size={15} />
                        No worsening trend detected in{" "}
                        {data.trends.comparedCount} compared{" "}
                        {data.trends.comparedCount === 1
                          ? "service"
                          : "services"}
                        .
                      </>
                    ) : (
                      "Insufficient data to compare trends."
                    )}
                  </p>
                )}
                {data.trends.insufficient.length > 0 && (
                  <p className="insufficient-note">
                    <CircleHelp size={14} />
                    <span>
                      {filters.end &&
                      data.trends.windows.previousStart < filters.start ? (
                        "Select at least 14 days for a trend comparison."
                      ) : (
                        <>
                          Insufficient data:{" "}
                          {data.trends.insufficient
                            .map((item) => item.service)
                            .join(", ")}
                          . {data.trends.insufficient[0].insufficient}
                        </>
                      )}
                    </span>
                  </p>
                )}
                <details className="method-details">
                  <summary>How we flag a trend</summary>
                  <p>
                    A service is flagged when its request-weighted error rate
                    rises by at least 50% and 0.2 percentage points. A zero
                    baseline uses only the absolute threshold. Each window needs
                    seven daily records and a positive request total. These are
                    heuristics, not service-level targets.
                  </p>
                </details>
              </section>

              <section
                className="panel trend-panel"
                aria-labelledby="trend-title"
              >
                <div className="panel-header">
                  <div>
                    <h2 id="trend-title">Daily trends</h2>
                    <p>
                      {filters.service || "All services"} ·{" "}
                      {dateLabel(filters.start)}–{dateLabel(filters.end)}, 2026
                    </p>
                  </div>
                  <div className="metric-tabs" aria-label="Trend metric">
                    {(["errorRate", "requests", "cost"] as Metric[]).map(
                      (key) => (
                        <button
                          key={key}
                          aria-pressed={metric === key}
                          className={metric === key ? "selected" : ""}
                          onClick={() => setMetric(key)}
                        >
                          {metricLabels[key]}
                        </button>
                      ),
                    )}
                  </div>
                </div>
                <div className="chart-legend">
                  <span className="legend-line" />
                  {metricLabels[metric]}
                  <span className="chart-context">
                    Daily ·{" "}
                    {metric === "errorRate"
                      ? "request-weighted"
                      : "observed totals"}
                  </span>
                </div>
                <TrendChart data={data.daily} metric={metric} />
                <div className="chart-footer">
                  <span>
                    <CircleHelp size={13} />
                    {data.quality.selectedObserved <
                    data.quality.selectedExpected
                      ? "Incomplete coverage in this period. Missing values are not counted as zero."
                      : "All service-days are present for this selection."}
                  </span>
                  <span>{data.daily.length} days</span>
                </div>
                <details className="daily-details">
                  <summary>View daily values</summary>
                  <div className="table-scroll">
                    <table>
                      <caption className="sr-only">
                        Exact daily values and coverage
                      </caption>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Error rate</th>
                          <th>Requests</th>
                          <th>Cost</th>
                          <th>Coverage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.daily.map((row) => (
                          <tr key={row.date}>
                            <th scope="row">{row.date}</th>
                            <td>{percent(row.errorRate)}</td>
                            <td>
                              {row.requests === null
                                ? "N/A"
                                : integer.format(row.requests)}
                            </td>
                            <td>
                              {row.cost === null
                                ? "N/A"
                                : money.format(row.cost)}
                            </td>
                            <td>
                              {row.observedServices}/{row.expectedServices}{" "}
                              services
                              {row.observedServices < row.expectedServices
                                ? " · Incomplete"
                                : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>

              <section
                className="panel services-panel"
                id="services"
                aria-labelledby="services-title"
              >
                <div className="panel-header">
                  <div>
                    <h2 id="services-title">
                      Service breakdown{" "}
                      <span className="count-badge">
                        {data.services.length}
                      </span>
                    </h2>
                    <p>
                      Compare observed usage. Select a service to investigate.
                    </p>
                  </div>
                  <label className="table-search">
                    <Search size={15} />
                    <span className="sr-only">Search table</span>
                    <input
                      type="search"
                      placeholder="Search table…"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                    {search && (
                      <button
                        aria-label="Clear search"
                        onClick={() => setSearch("")}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </label>
                </div>
                <div className="table-scroll">
                  <table className="service-table">
                    <caption className="sr-only">
                      Service metrics for the selected date range. Search
                      affects only this table.
                    </caption>
                    <thead>
                      <tr>
                        {sortHeader("service", "Service")}
                        {sortHeader("requests", "Requests")}
                        {sortHeader("errors", "Errors")}
                        {sortHeader("errorRate", "Error rate")}
                        {sortHeader("cost", "Cost (USD)")}
                        {sortHeader("p95", "Latest daily p95")}
                        {sortHeader("observedDays", "Coverage")}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.service}>
                          <th scope="row">
                            <button
                              className="service-link"
                              onClick={() =>
                                setFilters((current) => ({
                                  ...current,
                                  service: row.service,
                                }))
                              }
                            >
                              <span className="service-symbol">
                                <Layers3 size={14} />
                              </span>
                              {row.service}
                              <ArrowUpRight size={13} />
                            </button>
                          </th>
                          <td>
                            {row.observedDays
                              ? integer.format(row.requests)
                              : "N/A"}
                          </td>
                          <td>
                            {row.observedDays
                              ? integer.format(row.errors)
                              : "N/A"}
                          </td>
                          <td>
                            <span
                              className={
                                data.trends.warnings.some(
                                  (item) => item.service === row.service,
                                )
                                  ? "rate-pill elevated"
                                  : "rate-pill"
                              }
                            >
                              {percent(row.errorRate)}
                            </span>
                          </td>
                          <td>
                            {row.observedDays ? money.format(row.cost) : "N/A"}
                          </td>
                          <td>
                            {row.p95 === null ? (
                              "N/A"
                            ) : (
                              <>
                                {integer.format(row.p95)}{" "}
                                <span className="unit">ms</span>
                                <small className="cell-date">
                                  {dateLabel(row.p95Date!)}
                                </small>
                              </>
                            )}
                          </td>
                          <td>
                            <span
                              className={
                                row.observedDays < row.expectedDays
                                  ? "coverage incomplete"
                                  : "coverage"
                              }
                            >
                              {row.observedDays < row.expectedDays ? (
                                <TriangleAlert size={12} />
                              ) : (
                                <span className="small-dot" />
                              )}
                              {row.observedDays}/{row.expectedDays} days
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rows.length === 0 && (
                    <div className="empty-search">
                      <Search size={22} />
                      <strong>No services match “{search}”</strong>
                      <p>
                        Try another service name. Summary metrics are unchanged.
                      </p>
                      <button
                        className="text-button"
                        onClick={() => setSearch("")}
                      >
                        Clear search
                      </button>
                    </div>
                  )}
                </div>
                <div className="table-footer">
                  <span>
                    Showing {rows.length} of {data.services.length} services ·
                    Search filters this table only
                  </span>
                  <span>
                    p95 = 95th-percentile response time for the labeled day
                  </span>
                </div>
              </section>

              <details className="quality-panel" id="data-quality">
                <summary>
                  <span className="quality-icon">
                    <Database size={16} />
                  </span>
                  <span>
                    <strong>About this data</strong>
                    <span className="quality-summary">
                      239 records · 2 exclusions · 1 missing service-day · 2
                      missing latency readings
                    </span>
                  </span>
                  <ChevronDown size={16} />
                </summary>
                <div className="quality-content">
                  <p>
                    The original 241-record dataset is preserved. The dashboard
                    uses {data.quality.cleanedCount} records after these
                    documented exclusions:
                  </p>
                  <ul>
                    <li>
                      Removed one exact duplicate for <code>payments-api</code>{" "}
                      on October 12.
                    </li>
                    <li>
                      Removed the disputed <code>Payments-API</code> record on
                      October 19, then normalized remaining service names to
                      lowercase.
                    </li>
                    <li>
                      <code>web-gateway</code> has no record for October 19.
                      Missing data stays unknown; no values are estimated.
                    </li>
                    <li>
                      Latency is missing for <code>media-resize</code> on
                      October 5 and <code>auth-api</code> on October 15. Other
                      fields remain usable.
                    </li>
                  </ul>
                  <p>
                    Costs and request counts are observed totals; incomplete
                    periods may undercount actual activity. Daily p95 values are
                    never averaged into an overall percentile.
                  </p>
                </div>
              </details>
              <footer className="page-footer">
                <span>
                  <ShieldCheck size={14} />
                  SafeAI · Operations dashboard
                </span>
                <span>Source: service-usage.json · October 2026</span>
              </footer>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
