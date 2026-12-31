// The numbers and method behind one indicator card, shown in its info pop-over.
import type { ReactNode } from "react";

import { WHY_LINKS } from "../../content/about/links";
import { topScoreNote } from "../../content/data-notes";
import {
  CONFIDENCE_TEXT,
  HELD_BACK_COPY,
  UX_UNAVAILABLE_COPY,
  bandPercent,
  confidenceReasons,
  formatChance,
  outlookBandPoints,
  outlookConfidence,
  outlookSentence,
} from "../../data/contract/projections";
import { trendDelta } from "../../data/contract/selectors";
import type { Indicator } from "../../data/contract/types";
import { WhyLink } from "../scores/WhyLink";
import { IndicatorChart } from "./IndicatorChart";
import type { MiniOutlook } from "./IndicatorTrendMini";

type Props = {
  indicator: Indicator;
  series: Array<number | null>;
  years: number[];
  color: string;
  outlook: MiniOutlook | null;
};

/** Change from the first to the latest score, in whole points with a sign. */
function changeText(delta: number): string {
  const whole = Math.round(delta);
  return whole === 0 ? "No change" : `${whole > 0 ? "+" : ""}${whole}`;
}

export function IndicatorDetails({ indicator, series, years, color, outlook }: Props) {
  const record = outlook?.record ?? null;
  const band = outlook?.status === "forecast" ? outlookBandPoints(record) : [];
  const end = band[band.length - 1];
  const sentence = outlookSentence(record, outlook?.materialChange ?? null);
  const pct = bandPercent(outlook?.bandLevel);
  const level = outlook?.confidence ? outlookConfidence(record) : null;
  const reasons = confidenceReasons(record, outlook?.confidence);

  const firstIdx = series.findIndex((v) => v != null);
  const latestIdx = series.reduce<number>((at, v, i) => (v != null ? i : at), -1);
  const delta = trendDelta(series);
  const reachesTop = series.some((v) => v === 100) || band.some((p) => p.value === 100);
  const topNote = reachesTop ? topScoreNote(indicator.key) : null;

  const rows: Array<[string, ReactNode]> = [];
  if (latestIdx >= 0) rows.push([`Score in ${years[latestIdx]}`, series[latestIdx]]);
  if (delta != null && firstIdx >= 0) rows.push([`Change since ${years[firstIdx]}`, changeText(delta)]);
  if (end && record?.p) {
    rows.push(
      [`Forecast for ${end.year}`, end.value],
      [`${pct != null ? `${pct}% range` : "Range"} in ${end.year}`, `${end.lo} to ${end.hi}`],
      ["Chance of a higher score", formatChance(record.p.better)],
      ["Chance of little change", formatChance(record.p.steady)],
      ["Chance of a lower score", formatChance(record.p.worse)],
    );
  }

  if (level) rows.push(["Confidence", CONFIDENCE_TEXT[level]]);

  const lastYear = years[years.length - 1];
  const allYears = years.slice(Math.max(0, firstIdx));
  for (let y = lastYear + 1; end && y <= end.year; y++) allYears.push(y);

  return (
    <>
      {sentence && <p>{sentence}</p>}
      {outlook?.status === "held_back" && (
        <p>
          {HELD_BACK_COPY}. <WhyLink to={WHY_LINKS.forecastTest} label="How we test forecasts" />
        </p>
      )}
      {outlook?.status === "forecast" && record?.status === "unavailable" && <p>{UX_UNAVAILABLE_COPY}</p>}
      {rows.length > 0 && (
        <dl className="info-pop-rows">
          {rows.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {reasons.length > 0 && (
        <ul className="info-pop-reasons">
          {reasons.map((r) => (
            <li key={r.id}>{r.sentence}</li>
          ))}
        </ul>
      )}
      {level && <WhyLink to={WHY_LINKS.forecastConfidence} label="How we rate confidence" />}
      {end && (
        <IndicatorChart
          label={`${indicator.label}: all years`}
          color={color}
          years={years}
          series={series}
          band={band}
          chartYears={allYears}
        />
      )}
      <p className="info-pop-meta">
        Measured as: {indicator.unit}. Source: {indicator.source}
        {indicator.sdg != null && `, SDG ${indicator.sdg}`}.
      </p>
      {topNote && (
        <p className="info-pop-meta">
          {topNote.text} <WhyLink to={topNote.to} />
        </p>
      )}
      {end && <WhyLink to={WHY_LINKS.forecastMethod} label="How we forecast" />}
    </>
  );
}
