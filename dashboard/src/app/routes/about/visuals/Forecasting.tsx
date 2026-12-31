import { useMemo, useState } from "react";

import { FORECAST_EXAMPLES, MOMENTUM_RANGE } from "../../../../content/about/forecast-examples";
import { FORECAST_VISUAL_COPY, LABEL_SCALE } from "../../../../content/about/s10-forecasting";
import { Segmented } from "../../../../components/controls/Segmented";
import { DISABLED_COPY, OUTLOOK_TEXT } from "../../../../data/contract/projections";
import type { IndicatorForecastStatus, MetaPayload } from "../../../../data/contract/types";
import { useDashboardData } from "../../../../state/dashboard-context";
import { forecastSettings, percent, type ForecastSettings } from "../facts";
import { Rich } from "../rich";
import { ShowAsTable } from "../ShowAsTable";
import { useWiki } from "../WikiContext";
import { ConfidenceRating } from "./ConfidenceRating";
import { errorText, indicatorLabel, shortLabel } from "./data";
import { bandZ, chances, labelFor, momentumForecast } from "./forecastMath";

/**
 * Visual for "How we forecast": the interactive explainer, the label scale, the
 * confidence checks and the per-indicator test table. Every method number comes from
 * meta.projections; with forecasts off, only the label scale shows, in words.
 */

type BandMode = "model" | "calibrated";

const W = 640;
const H = 260;
const M = { l: 40, r: 16, t: 14, b: 28 };

const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const clamp = (v: number) => Math.max(0, Math.min(100, v));

function Explainer({ s }: { s: ForecastSettings }) {
  const [exampleId, setExampleId] = useState(FORECAST_EXAMPLES[0].id);
  const example = FORECAST_EXAMPLES.find((e) => e.id === exampleId) ?? FORECAST_EXAMPLES[0];
  const [momentumById, setMomentumById] = useState<Record<string, number>>({});
  const momentum = momentumById[example.id] ?? example.momentum;
  const [mode, setMode] = useState<BandMode>("calibrated");

  const years = useMemo(() => {
    const n = example.values.length;
    return example.values.map((_, i) => s.lastObservedYear - (n - 1) + i);
  }, [example, s.lastObservedYear]);

  const horizon = s.outlookYear - s.lastObservedYear;
  const out = useMemo(() => {
    const path = momentumForecast(example.values, momentum, horizon);
    const widen = mode === "calibrated" ? example.widening : 1;
    const z = bandZ(s.bandLevel);
    const lo = path.median.map((m, i) => clamp(m - z * path.sd[i] * widen));
    const hi = path.median.map((m, i) => clamp(m + z * path.sd[i] * widen));
    const latest = example.values[example.values.length - 1];
    const last = path.median.length - 1;
    const p = chances(latest, path.median[last], path.sd[last] * widen, s.materialChange);
    return { median: path.median, lo, hi, latest, p, label: labelFor(p, s.likelyThreshold), width: hi[last] - lo[last] };
  }, [example, momentum, horizon, mode, s.bandLevel, s.materialChange, s.likelyThreshold]);

  const futureYears = Array.from({ length: horizon }, (_, i) => s.lastObservedYear + 1 + i);
  const allYears = [...years, ...futureYears];
  const values = [...example.values, ...out.lo, ...out.hi, out.latest - s.materialChange, out.latest + s.materialChange];
  const yMin = Math.max(0, Math.floor((Math.min(...values) - 3) / 5) * 5);
  const yMax = Math.min(100, Math.ceil((Math.max(...values) + 3) / 5) * 5);
  const x = (yr: number) => M.l + ((yr - allYears[0]) / (allYears[allYears.length - 1] - allYears[0])) * (W - M.l - M.r);
  const y = (v: number) => H - M.b - ((v - yMin) / (yMax - yMin)) * (H - M.t - M.b);
  const ticks = [yMin, (yMin + yMax) / 2, yMax];

  const histPts = years.map((yr, i) => `${x(yr)},${y(example.values[i])}`).join(" ");
  const medPts = [`${x(s.lastObservedYear)},${y(out.latest)}`, ...futureYears.map((yr, i) => `${x(yr)},${y(out.median[i])}`)].join(" ");
  const bandTop = [[s.lastObservedYear, out.latest] as const, ...futureYears.map((yr, i) => [yr, out.hi[i]] as const)];
  const bandBottom = [...futureYears.map((yr, i) => [yr, out.lo[i]] as const)].reverse();
  const bandPts = [...bandTop, ...bandBottom].map(([yr, v]) => `${x(yr)},${y(v)}`).join(" ");
  const steadyTop = y(clamp(out.latest + s.materialChange));
  const steadyBottom = y(clamp(out.latest - s.materialChange));

  const lastIdx = out.median.length - 1;
  const points = `${s.materialChange} ${s.materialChange === 1 ? "point" : "points"}`;
  const bandWord = mode === "calibrated" ? "calibrated band" : "band as the model gives it";
  const tableRows: Array<Array<string | number | null>> = [
    ...years.map((yr, i) => [yr, example.values[i], null, null, null]),
    ...futureYears.map((yr, i) => [yr, null, Number(one(out.median[i])), Number(one(out.lo[i])), Number(one(out.hi[i]))]),
  ];

  return (
    <div className="wiki-viz">
      <p className="wiki-viz-lead">{FORECAST_VISUAL_COPY.explainerLead}</p>
      <div className="wiki-curve-controls">
        <Segmented
          label="Example series"
          value={example.id}
          onChange={setExampleId}
          options={FORECAST_EXAMPLES.map((e) => ({ value: e.id, label: e.name }))}
        />
        <Segmented
          label="Band"
          value={mode}
          onChange={setMode}
          options={[
            { value: "model", label: "As the model gives it" },
            { value: "calibrated", label: "Calibrated" },
          ]}
        />
        <label className="field field--grow">
          <span className="small">
            Momentum: <b className="num">{momentum.toFixed(2)}</b>
          </span>
          <input
            type="range"
            aria-label="Momentum"
            min={MOMENTUM_RANGE.min}
            max={MOMENTUM_RANGE.max}
            step={MOMENTUM_RANGE.step}
            value={momentum}
            onChange={(e) => setMomentumById((m) => ({ ...m, [example.id]: Number(e.target.value) }))}
            aria-valuetext={`${momentum.toFixed(2)}, median ${one(out.median[lastIdx])} in ${s.outlookYear}`}
          />
        </label>
      </div>
      <figure className="wiki-chart">
        <div className="wiki-chart-scroll">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`${example.name}, illustrative series to ${s.lastObservedYear}, with the forecast median and the ${percent(s.bandLevel)} ${bandWord} to ${s.outlookYear}`}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className="wiki-chart-grid" />
                <text x={M.l - 6} y={y(t) + 4} textAnchor="end" className="wiki-chart-axis">
                  {Math.round(t)}
                </text>
              </g>
            ))}
            <rect
              x={x(s.lastObservedYear)}
              y={steadyTop}
              width={x(s.outlookYear) - x(s.lastObservedYear)}
              height={Math.max(0, steadyBottom - steadyTop)}
              className="wiki-fc-steady"
            />
            <polygon points={bandPts} className="wiki-fc-band" />
            <line x1={x(s.lastObservedYear)} x2={x(s.lastObservedYear)} y1={M.t} y2={H - M.b} className="wiki-chart-ref" />
            <polyline points={histPts} className="wiki-fc-history" />
            <polyline points={medPts} className="wiki-fc-median" />
            {[allYears[0], s.lastObservedYear, s.outlookYear].map((yr) => (
              <text key={yr} x={x(yr)} y={H - 8} textAnchor="middle" className="wiki-chart-axis">
                {yr}
              </text>
            ))}
          </svg>
        </div>
        <figcaption className="small">{FORECAST_VISUAL_COPY.illustrative}</figcaption>
      </figure>
      <div className="wiki-readline" aria-live="polite" data-testid="fc-readout" data-band-width={out.width}>
        <span>
          {s.outlookYear}: median <b className="num">{one(out.median[lastIdx])}</b>, {percent(s.bandLevel)} {bandWord}{" "}
          <b className="num">
            {one(out.lo[lastIdx])} to {one(out.hi[lastIdx])}
          </b>
        </span>
        <span className={`chip chip--${out.label}`}>
          {OUTLOOK_TEXT[out.label]}
        </span>
      </div>
      <div className="wiki-fc-pbar" role="img" aria-label={`Chance of a lower score ${percent(out.p.worse)}, little change ${percent(out.p.steady)}, a higher score ${percent(out.p.better)}`}>
        <span className="wiki-fc-pbar-worse" style={{ flexGrow: out.p.worse }} />
        <span className="wiki-fc-pbar-steady" style={{ flexGrow: out.p.steady }} />
        <span className="wiki-fc-pbar-better" style={{ flexGrow: out.p.better }} />
      </div>
      <p className="small num">
        Lower by {points} or more: {percent(out.p.worse)}. Within {points}: {percent(out.p.steady)}. Higher by {points} or more:{" "}
        {percent(out.p.better)}. A label needs a chance of {percent(s.likelyThreshold)}.
      </p>
      <ShowAsTable
        caption={`${example.name}, illustrative series and forecast`}
        columns={["Year", "Score", "Median", "Band low", "Band high"]}
        rows={tableRows}
      />
    </div>
  );
}

function LabelScale({ on }: { on: boolean }) {
  const { facts } = useWiki();
  return (
    <ul className="wiki-fc-scale" aria-label="Outlook labels">
      {LABEL_SCALE.map((r) => (
        <li key={r.id}>
          <span className={`chip chip--${r.outlook}`}>{r.chip}</span>
          <span>
            <Rich text={on ? r.rule : r.plain} facts={facts} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const FAILED: Record<NonNullable<IndicatorForecastStatus["failedTest"]>, string> = {
  hit_rate: "band test",
  error_vs_no_change: "error test",
  range_narrows: "range test",
  insufficient_checks: "too few checks",
};

function statusText(e: IndicatorForecastStatus): string {
  if (e.status === "forecast") return "Published";
  return e.failedTest ? `Held back: ${FAILED[e.failedTest]}` : "Held back";
}

function trackText(e: IndicatorForecastStatus): string {
  if (!e.trackRecord) return "From the next update";
  return `${percent(e.trackRecord.hitRate)} of ${e.trackRecord.checks.toLocaleString("en-CA")}`;
}

/** Indicator keys in display order, then any key meta.indicators does not list. */
function orderedKeys(meta: MetaPayload): string[] {
  const entries = meta.projections.indicators ?? {};
  const known = meta.indicators.map((i) => i.key).filter((k) => k in entries);
  return [...known, ...Object.keys(entries).filter((k) => !known.includes(k))];
}

function IndicatorTable({ meta }: { meta: MetaPayload }) {
  const { facts } = useWiki();
  const entries = meta.projections.indicators ?? {};
  const keys = orderedKeys(meta);
  return (
    <div className="wiki-viz">
      <p className="wiki-viz-lead">
        <Rich text={FORECAST_VISUAL_COPY.tableLead} facts={facts} />
      </p>
      <div className="wiki-tablewrap" tabIndex={0} role="region" aria-label="Forecast test results by indicator">
        <table className="wiki-table">
          <caption>Forecast test results by indicator</caption>
          <thead>
            <tr>
              <th scope="col">Indicator</th>
              <th scope="col">Status</th>
              <th scope="col">Hit rate</th>
              <th scope="col">Error compared with no change</th>
              <th scope="col">Checks</th>
              <th scope="col">Track record</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => {
              const e = entries[k];
              return (
                <tr key={k}>
                  <th scope="row">{shortLabel(indicatorLabel(meta, k), 72)}</th>
                  <td>{statusText(e)}</td>
                  <td className="num">{e.hitRate === null ? "No checks" : percent(e.hitRate)}</td>
                  <td className="num">{errorText(e.errorVsNoChange)}</td>
                  <td className="num">{e.checks.toLocaleString("en-CA")}</td>
                  <td className="num">{trackText(e)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Forecasting() {
  const { meta } = useDashboardData();
  const settings = forecastSettings(meta);
  if (!meta) return null;
  return (
    <div className="wiki-stack">
      {settings ? (
        <Explainer s={settings} />
      ) : (
        <p className="wiki-viz-lead">
          {DISABLED_COPY}. {FORECAST_VISUAL_COPY.off}
        </p>
      )}
      <LabelScale on={settings !== null} />
      {settings && meta.projections.confidence ? <ConfidenceRating meta={meta} rules={meta.projections.confidence} /> : null}
      {settings ? <IndicatorTable meta={meta} /> : null}
    </div>
  );
}
