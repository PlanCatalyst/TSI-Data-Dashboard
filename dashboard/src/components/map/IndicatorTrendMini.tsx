import type { Indicator, IndicatorStatus, MetaConfidence, OutlookRecord } from "../../data/contract/types";
import { describeIndicatorStatus } from "../../content/data-notes";
import { WHY_LINKS } from "../../content/about/links";
import { WhyLink } from "../scores/WhyLink";
import { ConfidenceTag } from "../scores/ConfidenceTag";
import { OutlookChip } from "../scores/OutlookChip";
import { InfoPopover } from "../controls/InfoPopover";
import { trendBucket, trendDelta } from "../../data/contract/selectors";
import { HELD_BACK_RECORD, outlookBandPoints } from "../../data/contract/projections";
import { forecastWindow, IndicatorChart } from "./IndicatorChart";
import { IndicatorDetails } from "./IndicatorDetails";

/** What the country panel knows about one indicator's outlook. */
export type MiniOutlook = {
  /** From meta.projections: published, or held back for every country. */
  status: "forecast" | "held_back";
  /** The country's record once projections.json has loaded; null before or after a failed load. */
  record: OutlookRecord | null;
  outlookYear: number | null;
  /** Nominal band coverage from meta, e.g. 0.8. */
  bandLevel: number | null;
  /** Points a score must move to count as higher or lower. */
  materialChange: number | null;
  /** Thresholds behind the confidence levels; null when the release has none. */
  confidence: MetaConfidence | null;
};

type Props = {
  indicator: Indicator;
  series: Array<number | null>;
  years: number[];
  color: string;
  /** Present only when meta.projections.enabled. */
  outlook?: MiniOutlook | null;
  /** Marks the card as the indicator picked on the outlook map. */
  picked?: boolean;
  /** Optional §3.1 status explaining a null series. */
  status?: IndicatorStatus | null;
};

const PAST_TREND = {
  up: { className: "chip-up", text: "▲ Improving" },
  flat: { className: "chip-fl", text: "→ Stable" },
  down: { className: "chip-em", text: "↓ Declining" },
};

// Indicator card inside an open sub-domain: the latest score, the outlook tag
// and a chart. A published forecast zooms the chart to the last years of
// history and the forecast (docs/data-contract.md section 8). Every other
// number and the wording sit behind the info button.
export function IndicatorTrendMini({ indicator, series, years, color, outlook = null, picked = false, status }: Props) {
  const statusNote = describeIndicatorStatus(status);
  const published = outlook?.status === "forecast";
  const record = outlook?.record ?? null;
  const band = published ? outlookBandPoints(record) : [];
  const hasForecast = band.length > 1;

  const latestIdx = series.reduce<number>((at, v, i) => (v != null ? i : at), -1);
  const latest = latestIdx >= 0 ? series[latestIdx] : null;
  const firstIdx = series.findIndex((v) => v != null);

  const chartYears = hasForecast
    ? forecastWindow(band[0].year, band[band.length - 1].year)
    : years.slice(Math.max(0, firstIdx));

  // A published indicator can still lack a forecast for one country. The card
  // says so and why, where the forecast would be.
  const noForecast = published && (latest == null || record?.status === "unavailable");

  // With outlooks on, the tag is about the forecast, never the past trend, so
  // "Improving" means one thing in the panel.
  const chipRecord = outlook?.status === "held_back" ? record ?? HELD_BACK_RECORD : record;
  const bucket = trendBucket(trendDelta(series));
  const past = outlook || bucket === "unknown" ? null : PAST_TREND[bucket];

  return (
    <div
      className="ind-row-dp"
      data-indicator={indicator.key}
      data-pop-anchor
      aria-current={picked || undefined}
      tabIndex={picked ? -1 : undefined}
      style={picked ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
    >
      <div className="ind-head">
        <div>
          <div className="ind-name">{indicator.label}</div>
          <div className="ind-src">{indicator.source}</div>
        </div>
        <InfoPopover label={`Details for ${indicator.label}`} title={indicator.label}>
          <IndicatorDetails indicator={indicator} series={series} years={years} color={color} outlook={outlook} />
        </InfoPopover>
      </div>

      <div className="ind-card">
        <div>
          <div className="ind-score" style={{ color }}>{latest ?? "–"}</div>
          <div className="ind-asof">
            {latest != null ? `as of ${years[latestIdx]}` : status?.status === "out_of_scope" ? "out of scope" : "no data"}
          </div>
          {outlook && latest != null && (
            <div className="ind-outlook">
              {hasForecast && <span>Forecast to {band[band.length - 1].year}</span>}
              {chipRecord && !noForecast && <OutlookChip record={chipRecord} showChance={false} />}
            </div>
          )}
          {past && <span className={`ind-chip ${past.className}`}>{past.text}</span>}
        </div>

        {latest == null ? (
          <p className="ind-empty">
            {noForecast && <strong>No forecast. </strong>}
            {statusNote ?? "This country has no data for this indicator."}{" "}
            <WhyLink to={statusNote ? WHY_LINKS.blankKinds : WHY_LINKS.noSourceValue} />
          </p>
        ) : (
          <IndicatorChart
            label={
              hasForecast
                ? `${indicator.label}: observed data and forecast to ${band[band.length - 1].year}`
                : `${indicator.label}: observed data`
            }
            color={color}
            years={years}
            series={series}
            band={band}
            chartYears={chartYears}
          />
        )}
        {published && outlook?.confidence && latest != null && !noForecast && (
          <div className="ind-conf">
            <ConfidenceTag record={record} rules={outlook.confidence} />
          </div>
        )}
        {noForecast && latest != null && (
          <p className="ind-empty ind-note">
            <strong>No forecast. </strong>There is not enough data to make one for this country.
          </p>
        )}
      </div>
    </div>
  );
}
