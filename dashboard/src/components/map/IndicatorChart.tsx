import { ticks } from "d3";

import type { OutlookPoint } from "../../data/contract/projections";

/** Observed years shown before the latest score when a chart is zoomed to its forecast. */
const YEARS_BEFORE_LATEST = 2;
/** Smallest score range on the y axis, so a change of 1 point does not look large. */
const MIN_SPAN = 10;

/** Years of a chart zoomed to its forecast: a short run of history, then every forecast year. */
export function forecastWindow(lastYear: number, outlookYear: number): number[] {
  const start = lastYear - YEARS_BEFORE_LATEST;
  return Array.from({ length: outlookYear - start + 1 }, (_, i) => start + i);
}

/** Y range: the values with some room around them, at least MIN_SPAN wide, inside 0 to 100. */
export function scoreDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 100];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.min(100, Math.max(MIN_SPAN, (max - min) * 1.2));
  const lo = Math.max(0, Math.min(100 - span, (min + max) / 2 - span / 2));
  return [lo, lo + span];
}

type Props = {
  /** Accessible name. */
  label: string;
  color: string;
  /** Years of `series`, one value per year. */
  years: number[];
  series: Array<number | null>;
  /** Latest score, then one point per forecast year; empty without a forecast. */
  band: OutlookPoint[];
  /** Years on the x axis. Observed scores outside them are not drawn. */
  chartYears: number[];
};

// Drawn close to its display width (about 215px in the country panel), so the
// 11px labels stay near 11px on screen.
const W = 230;
const H = 132;
const PAD = { t: 20, b: 18, l: 26, r: 30 };
/** Narrowest area that fits its "Observed" or "Forecast" label. */
const LABEL_MIN = 50;

/** Score history as a solid line; the forecast as a shaded area with its range and dashed median. */
export function IndicatorChart({ label, color, years, series, band, chartYears }: Props) {
  const observed = years.flatMap((year, i) => {
    const value = series[i];
    return value != null && chartYears.includes(year) ? [{ year, value }] : [];
  });
  const forecast = band.filter((p) => chartYears.includes(p.year));
  const hasForecast = forecast.length > 1;

  const [yMin, yMax] = scoreDomain([...observed.map((p) => p.value), ...forecast.flatMap((p) => [p.lo, p.hi])]);
  const first = chartYears[0];
  const last = chartYears[chartYears.length - 1];
  const right = W - PAD.r;
  const bottom = H - PAD.b;
  const x = (year: number) => PAD.l + ((year - first) / Math.max(1, last - first)) * (right - PAD.l);
  const y = (v: number) => PAD.t + ((yMax - v) / (yMax - yMin)) * (bottom - PAD.t);
  const points = (ps: Array<[number, number]>) => ps.map(([yr, v]) => `${x(yr).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  const split = hasForecast ? x(forecast[0].year) : right;
  const end = forecast[forecast.length - 1];
  // Both parts are named, or neither: on an all-years chart the forecast is too narrow for its label.
  const named = hasForecast && split - PAD.l >= LABEL_MIN && right - split >= LABEL_MIN;
  const yearLabels = named ? [first, forecast[0].year, last] : [first, last];

  return (
    <svg className="ind-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {hasForecast && (
        <rect
          className="outlook-area"
          x={split}
          y={PAD.t}
          width={right - split}
          height={bottom - PAD.t}
          style={{ fill: color }}
        />
      )}
      {ticks(yMin, yMax, 3).map((v) => (
        <g key={v}>
          <line className="grid" x1={PAD.l} x2={right} y1={y(v)} y2={y(v)} />
          <text x={PAD.l - 5} y={y(v) + 4} textAnchor="end">{v}</text>
        </g>
      ))}
      {yearLabels.map((yr) => (
        <text key={yr} x={x(yr)} y={H - 4} textAnchor={yr === first ? "start" : "middle"}>{yr}</text>
      ))}
      {named && (
        <>
          <text x={PAD.l} y={13}>Observed</text>
          <text className="strong" x={split + 5} y={13}>Forecast</text>
        </>
      )}
      {hasForecast && (
        <>
          <line className="divider" x1={split} x2={split} y1={PAD.t - 14} y2={bottom} />
          <polygon
            className="outlook-band"
            points={`${points(forecast.map((p) => [p.year, p.hi]))} ${points([...forecast].reverse().map((p) => [p.year, p.lo]))}`}
            style={{ fill: color }}
          />
        </>
      )}
      {observed.length > 1 && (
        <polyline className="observed-line" points={points(observed.map((p) => [p.year, p.value]))} style={{ stroke: color }} />
      )}
      {hasForecast && (
        <polyline className="outlook-median" points={points(forecast.map((p) => [p.year, p.value]))} style={{ stroke: color }} />
      )}
      {observed.map((p) => (
        <circle key={p.year} className="observed" cx={x(p.year)} cy={y(p.value)} r={observed.length > 10 ? 1.75 : 3} style={{ fill: color }}>
          <title>{`${p.year}: ${p.value}`}</title>
        </circle>
      ))}
      {hasForecast && (
        <>
          <circle className="outlook-end" cx={x(end.year)} cy={y(end.value)} r={3.5} style={{ stroke: color }}>
            <title>{`${end.year} forecast: ${end.value}`}</title>
          </circle>
          <text className="strong outlook-end-label" x={right + 6} y={y(end.value) + 4}>{end.value}</text>
        </>
      )}
    </svg>
  );
}
