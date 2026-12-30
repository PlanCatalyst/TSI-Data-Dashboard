import type { Indicator, IndicatorStatus, OutlookRecord } from "../../data/contract/types";
import { BENCHMARK_RULE_NOTE, describeIndicatorStatus } from "../../content/data-notes";
import { WhyLink } from "../scores/WhyLink";
import { OutlookChip } from "../scores/OutlookChip";
import { trendBucket, trendDelta } from "../../data/contract/selectors";
import {
  ABOUT_FORECASTING_ANCHOR,
  HELD_BACK_COPY,
  UX_UNAVAILABLE_COPY,
  outlookBandPoints,
} from "../../data/contract/projections";

/** What the country panel knows about one indicator's outlook. */
export type MiniOutlook = {
  /** From meta.projections: published, or held back for every country. */
  status: "forecast" | "held_back";
  /** The country's record once projections.json has loaded; null before or after a failed load. */
  record: OutlookRecord | null;
  outlookYear: number | null;
  /** Nominal band coverage from meta, e.g. 0.8. */
  bandLevel: number | null;
};

type Props = {
  indicator: Indicator;
  series: Array<number | null>;
  years: number[];
  color: string;
  /** Present only when meta.projections.enabled. */
  outlook?: MiniOutlook | null;
  /** Optional §3.1 status explaining a null series. */
  status?: IndicatorStatus | null;
};

/** Whole-percent band level for text, or null when meta does not give one. */
export function bandPercent(bandLevel: number | null | undefined): number | null {
  return bandLevel == null ? null : Math.round(bandLevel * 100);
}

// Per-indicator mini chart shown inside an open subdomain block. Pure SVG.
// History is the solid line. A published outlook adds the calibrated band and
// the dashed median from the latest score to the outlook year
// (docs/data-contract.md section 8); nothing is drawn for a held-back
// indicator or an unavailable series.
export function IndicatorTrendMini({ indicator, series, years, color, outlook, status }: Props) {
  const statusNote = describeIndicatorStatus(status);
  const published = outlook?.status === "forecast";
  const heldBack = outlook?.status === "held_back";
  const record = outlook?.record ?? null;
  const band = published ? outlookBandPoints(record) : [];
  const hasForecast = band.length > 0;
  const unavailable = published && record?.status === "unavailable";

  // The x axis runs to the outlook year for a published indicator, before and
  // after the file loads, so the chart does not rescale when the band arrives.
  const lastYear = years[years.length - 1];
  const extra: number[] = [];
  if (published && outlook?.outlookYear != null && lastYear != null) {
    for (let y = lastYear + 1; y <= outlook.outlookYear; y++) extra.push(y);
  }
  const chartYears = [...years, ...extra];
  const idxOf = (year: number) => chartYears.indexOf(year);

  // Trend and latest value use observed scores only.
  const latestIdx = (() => {
    for (let i = series.length - 1; i >= 0; i--) if (series[i] != null) return i;
    return -1;
  })();
  const firstObservedIdx = series.findIndex((v) => v != null);
  const latest = latestIdx >= 0 ? series[latestIdx] : null;
  const delta = trendDelta(series);
  const bucket = trendBucket(delta);

  const W = 320;
  const H = 110;
  const PAD = { t: 12, b: 24, l: 30, r: 8 };
  const tW = W - PAD.l - PAD.r;
  const tH = H - PAD.t - PAD.b;
  const n = chartYears.length;

  const numericVals: number[] = series.filter((v): v is number => v != null);
  for (const p of band) numericVals.push(p.lo, p.hi);
  const hasData = series.some((v) => v != null);

  const yMin = numericVals.length ? Math.max(0, Math.floor((Math.min(...numericVals) - 5) / 5) * 5) : 0;
  const yMaxRaw = numericVals.length ? Math.ceil((Math.max(...numericVals) + 5) / 5) * 5 : 100;
  const yMax = Math.max(yMaxRaw, yMin + 10);

  const xS = (i: number) => PAD.l + (n > 1 ? (i / (n - 1)) * tW : tW / 2);
  const yS = (v: number) => PAD.t + (1 - (Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin || 1)) * tH;

  const yStep = Math.max(5, Math.ceil((yMax - yMin) / 4 / 5) * 5);
  const yTicks: number[] = [];
  for (let y = Math.ceil(yMin / yStep) * yStep; y <= yMax; y += yStep) yTicks.push(y);

  const yearTickIdx =
    n <= 5 ? Array.from({ length: n }, (_, i) => i) : [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];

  const linePts = series
    .map((v, i) => (v != null ? `${xS(i).toFixed(1)},${yS(v).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");

  const bandOnAxis = band.filter((p) => idxOf(p.year) >= 0);
  const bandPolygon =
    bandOnAxis.length > 1
      ? [
          ...bandOnAxis.map((p) => `${xS(idxOf(p.year)).toFixed(1)},${yS(p.hi).toFixed(1)}`),
          ...bandOnAxis
            .slice()
            .reverse()
            .map((p) => `${xS(idxOf(p.year)).toFixed(1)},${yS(p.lo).toFixed(1)}`),
        ].join(" ")
      : null;
  const medianPts = bandOnAxis.map((p) => `${xS(idxOf(p.year)).toFixed(1)},${yS(p.value).toFixed(1)}`).join(" ");
  const dividerX = hasForecast && record?.lastYear != null && idxOf(record.lastYear) >= 0 ? xS(idxOf(record.lastYear)) : null;
  const end = band[band.length - 1];
  const pct = bandPercent(outlook?.bandLevel);

  const deltaCol =
    bucket === "up" ? "var(--need-low-ink)" : bucket === "down" ? "var(--need-severe-ink)" : "var(--n-600)";
  const deltaStartYear = firstObservedIdx >= 0 ? years[firstObservedIdx] : years[0];
  const deltaStr =
    delta == null
      ? "–"
      : Math.round(delta) === 0
        ? `No change since ${deltaStartYear}`
        : `${delta > 0 ? "+" : ""}${Math.round(delta)} since ${deltaStartYear}`;

  const chipClass = bucket === "up" ? "chip-up" : bucket === "flat" ? "chip-fl" : "chip-em";
  const chipText =
    bucket === "up" ? "▲ Improving" : bucket === "down" ? "↓ Declining" : bucket === "flat" ? "→ Stable" : "–";

  // With outlooks on, the slot beside the latest value carries the outlook
  // chip instead of the past-trend chip, so "Improving" never means two
  // things in one panel. Unavailable series show their line below instead.
  const outlookChipRecord = record && record.status !== "unavailable" ? record : null;

  return (
    <div className="ind-row-dp" data-indicator={indicator.key}>
      <div className="ind-name">
        {indicator.sdg != null && `${indicator.sdg} · `}
        {indicator.label}
      </div>
      <div className="ind-meta">{indicator.unit}</div>
      <div className="ind-src">{indicator.source}</div>

      <div style={{ display: "flex", gap: 12, marginTop: 8, alignItems: "flex-start" }}>
        <div style={{ flexShrink: 0, width: 108 }}>
          <div style={{ fontSize: 22, fontWeight: 700, color, lineHeight: 1 }}>{latest != null ? latest : "–"}</div>
          <div style={{ fontSize: 9.5, color: "var(--n-600)", marginTop: 3, lineHeight: 1.3 }}>
            {latest != null && latestIdx >= 0
              ? `as of ${years[latestIdx]}`
              : status?.status === "out_of_scope"
                ? "out of scope"
                : "no data"}
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: deltaCol, marginTop: 5 }}>{deltaStr}</div>
          {outlook ? (
            <div className="ind-outlook-chip">{outlookChipRecord && <OutlookChip record={outlookChipRecord} />}</div>
          ) : (
            <span className={`ind-chip ${chipClass}`} style={{ marginTop: 4, display: "inline-block" }}>
              {chipText}
            </span>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {!hasData ? (
            <div
              style={{
                fontSize: 11,
                color: "var(--n-600)",
                fontStyle: "italic",
                padding: "20px 0",
                textAlign: statusNote ? "left" : "center",
              }}
            >
              {statusNote ?? "No data available for this indicator."} <WhyLink to="blank-kinds" />
            </div>
          ) : (
            <svg
              width="100%"
              viewBox={`0 0 ${W} ${H}`}
              style={{ display: "block", overflow: "visible" }}
              role="img"
              aria-label={
                hasForecast
                  ? `${indicator.label}: observed data and outlook to ${outlook?.outlookYear}`
                  : `${indicator.label}: observed data`
              }
            >
              {yTicks.map((y) => (
                <g key={y}>
                  <line
                    x1={PAD.l}
                    y1={yS(y).toFixed(1)}
                    x2={W - PAD.r}
                    y2={yS(y).toFixed(1)}
                    style={{ stroke: "var(--n-100)" }}
                    strokeWidth={1}
                  />
                  <text
                    x={PAD.l - 5}
                    y={Number(yS(y).toFixed(1)) + 3.5}
                    textAnchor="end"
                    fontSize={9}
                    style={{ fill: "var(--n-400)" }}
                  >
                    {y}
                  </text>
                </g>
              ))}
              {yearTickIdx.map((i) => (
                <text
                  key={i}
                  x={xS(i).toFixed(1)}
                  y={(H - PAD.b + 11).toFixed(1)}
                  textAnchor="middle"
                  fontSize={9}
                  style={{ fill: "var(--n-400)" }}
                >
                  {chartYears[i]}
                </text>
              ))}
              {dividerX != null && (
                <line
                  x1={dividerX}
                  y1={PAD.t}
                  x2={dividerX}
                  y2={H - PAD.b}
                  style={{ stroke: "var(--n-200)" }}
                  strokeWidth={1}
                  strokeDasharray="2,2"
                />
              )}
              {bandPolygon && (
                <polygon className="outlook-band" points={bandPolygon} style={{ fill: color }} opacity={0.16} />
              )}
              {linePts && (
                <polyline
                  points={linePts}
                  fill="none"
                  style={{ stroke: color }}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {hasForecast && (
                <polyline
                  className="outlook-median"
                  points={medianPts}
                  fill="none"
                  style={{ stroke: color }}
                  strokeWidth={1.5}
                  strokeDasharray="4,3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {series.map((v, i) =>
                v == null ? null : (
                  <circle
                    key={`h-${i}`}
                    cx={xS(i).toFixed(1)}
                    cy={yS(v).toFixed(1)}
                    r={3}
                    style={{ fill: color }}
                    opacity={0.85}
                  >
                    <title>{`${chartYears[i]}: ${v}`}</title>
                  </circle>
                ),
              )}
            </svg>
          )}

          {hasForecast && record && end && (
            <p className="ind-outlook-note">
              Score {record.lastValue} in {record.lastYear}. {pct != null ? `${pct}% range` : "Range"} in {end.year}:{" "}
              {end.lo} to {end.hi}.
            </p>
          )}
          {heldBack && (
            <p className="ind-outlook-note">
              {HELD_BACK_COPY}. <WhyLink to={ABOUT_FORECASTING_ANCHOR} label="How we test forecasts" />
            </p>
          )}
          {unavailable && <p className="ind-outlook-note">{UX_UNAVAILABLE_COPY}</p>}
          {hasData && (
            <div style={{ fontSize: 10.5, color: "var(--n-600)", marginTop: 6, lineHeight: 1.35 }}>
              {BENCHMARK_RULE_NOTE} <WhyLink to="flat-at-100" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
