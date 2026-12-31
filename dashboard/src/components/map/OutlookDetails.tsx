// What one country's outlook says, as tooltip rows on the map and as a table
// (the map's text alternative). Both read the same record and the same words.
import {
  CONFIDENCE_TEXT,
  OUTLOOK_TEXT,
  UX_UNAVAILABLE_COPY,
  bandPercent,
  confidenceReasons,
  formatChance,
  outlookClass,
  outlookConfidence,
} from "../../data/contract/projections";
import type { CountryPayload, MetaConfidence, MetaPayload, OutlookRecord } from "../../data/contract/types";
import { ShowAsTable } from "../../app/routes/about/ShowAsTable";

/** The outlook-year median and band of a forecast record, or null without one. */
function outlookEnd(record: OutlookRecord | null): { year: number; value: number; lo: number; hi: number } | null {
  if (outlookClass(record) === "none" || !record?.years || !record.value || !record.lo || !record.hi) return null;
  const i = record.years.length - 1;
  return { year: record.years[i], value: record.value[i], lo: record.lo[i], hi: record.hi[i] };
}

function statusText(record: OutlookRecord | null): string {
  if (record?.status === "held_back") return "Not forecast";
  const cls = outlookClass(record);
  return cls === "none" ? "Unavailable" : OUTLOOK_TEXT[cls];
}

/** The Confidence and Reason cells of one country in the map table. */
function confidenceCells(record: OutlookRecord | null, rules: MetaConfidence): [string | null, string | null] {
  const cls = outlookClass(record);
  if (cls === "none") return [null, null];
  if (cls === "uncertain") return ["Not rated", "no likely direction"];
  const level = outlookConfidence(record);
  if (!level) return [null, null];
  const reasons = confidenceReasons(record, rules).map((r) => r.short);
  return [CONFIDENCE_TEXT[level], reasons.length > 0 ? reasons.join(", ") : "all checks passed"];
}

type TooltipProps = {
  record: OutlookRecord | null;
  /** False while projections.json loads or after it failed. */
  loaded: boolean;
  bandLevel: number | null;
  /** meta.projections.confidence, absent before schemaVersion 1.3.0. */
  rules?: MetaConfidence | null;
};

/** Tooltip rows under the country name (design system: Tooltip). */
export function OutlookTooltipRows({ record, loaded, bandLevel, rules }: TooltipProps) {
  if (!loaded) return <span>Forecasts are not loaded.</span>;
  const end = outlookEnd(record);
  if (!end || !record?.p) return <span>{UX_UNAVAILABLE_COPY}</span>;
  const pct = bandPercent(bandLevel);
  const level = outlookConfidence(record);
  const reason = confidenceReasons(record, rules)[0];
  return (
    <>
      <div className="row">
        <span>Outlook</span>
        <span className="v">{statusText(record)}</span>
      </div>
      {level && (
        <div className="row">
          <span>Confidence</span>
          <span className="v">{CONFIDENCE_TEXT[level]}</span>
        </div>
      )}
      {reason && (
        <div className="row">
          <span>Reason</span>
          <span className="v">{reason.short}</span>
        </div>
      )}
      <div className="row">
        <span>Chance higher</span>
        <span className="v">{formatChance(record.p.better)}</span>
      </div>
      <div className="row">
        <span>Chance little change</span>
        <span className="v">{formatChance(record.p.steady)}</span>
      </div>
      <div className="row">
        <span>Chance lower</span>
        <span className="v">{formatChance(record.p.worse)}</span>
      </div>
      <div className="row">
        <span>Score {record.lastYear}</span>
        <span className="v">{record.lastValue}</span>
      </div>
      <div className="row">
        <span>Median {end.year}</span>
        <span className="v">{end.value}</span>
      </div>
      <div className="row">
        <span>{pct != null ? `${pct}% range` : "Range"}</span>
        <span className="v">
          {end.lo} to {end.hi}
        </span>
      </div>
    </>
  );
}

type TableProps = {
  meta: MetaPayload;
  indicatorLabel: string;
  countries: CountryPayload[];
  recordFor: (iso3: string) => OutlookRecord | null;
};

/** The outlook map as a table, one press away (accessibility: text alternative). */
export function OutlookMapTable({ meta, indicatorLabel, countries, recordFor }: TableProps) {
  const outlookYear = meta.projections.outlookYear;
  const lastObserved = meta.projections.lastObservedYear;
  const pct = bandPercent(meta.projections.bandLevel);
  const rules = meta.projections.confidence;
  const columns = [
    "Country",
    "Outlook",
    ...(rules ? ["Confidence", "Reason"] : []),
    "Chance higher",
    "Chance little change",
    "Chance lower",
    "Latest score",
    `Median ${outlookYear}`,
    `${pct != null ? `${pct}% range` : "Range"} ${outlookYear}`,
  ];
  const rows = [...countries]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const record = recordFor(c.iso3);
      const end = outlookEnd(record);
      const p = end ? record?.p ?? null : null;
      const latest =
        record?.lastValue == null
          ? null
          : record.lastYear !== lastObserved
            ? `${record.lastValue} (${record.lastYear})`
            : record.lastValue;
      return [
        c.name,
        statusText(record),
        ...(rules ? confidenceCells(record, rules) : []),
        p ? formatChance(p.better) : null,
        p ? formatChance(p.steady) : null,
        p ? formatChance(p.worse) : null,
        latest,
        end ? end.value : null,
        end ? `${end.lo} to ${end.hi}` : null,
      ];
    });
  return (
    <ShowAsTable
      caption={`Outlook for ${indicatorLabel}, ${lastObserved} to ${outlookYear}`}
      columns={columns}
      rows={rows}
    />
  );
}
