// What one country's outlook says, as tooltip rows on the map and as a table
// (the map's text alternative). Both read the same record and the same words.
import {
  HELD_BACK_COPY,
  OUTLOOK_TEXT,
  UX_UNAVAILABLE_COPY,
  formatChance,
  outlookClass,
} from "../../data/contract/projections";
import type { CountryPayload, MetaPayload, OutlookRecord } from "../../data/contract/types";
import { ShowAsTable } from "../../app/routes/about/ShowAsTable";
import { bandPercent } from "./IndicatorTrendMini";

/** The outlook-year median and band of a forecast record, or null without one. */
function outlookEnd(record: OutlookRecord | null): { year: number; value: number; lo: number; hi: number } | null {
  if (outlookClass(record) === "none" || !record?.years || !record.value || !record.lo || !record.hi) return null;
  const i = record.years.length - 1;
  return { year: record.years[i], value: record.value[i], lo: record.lo[i], hi: record.hi[i] };
}

function statusText(record: OutlookRecord | null, heldBack: boolean): string {
  if (heldBack || record?.status === "held_back") return "Not forecast";
  const cls = outlookClass(record);
  return cls === "none" ? "Unavailable" : OUTLOOK_TEXT[cls];
}

type TooltipProps = {
  record: OutlookRecord | null;
  heldBack: boolean;
  /** False while projections.json loads or after it failed. */
  loaded: boolean;
  bandLevel: number | null;
};

/** Tooltip rows under the country name (design system: Tooltip). */
export function OutlookTooltipRows({ record, heldBack, loaded, bandLevel }: TooltipProps) {
  if (heldBack) return <span>{HELD_BACK_COPY}.</span>;
  if (!loaded) return <span>Forecasts are not loaded.</span>;
  const end = outlookEnd(record);
  if (!end || !record?.p) return <span>{UX_UNAVAILABLE_COPY}</span>;
  const pct = bandPercent(bandLevel);
  return (
    <>
      <div className="row">
        <span>Outlook</span>
        <span className="v">{statusText(record, false)}</span>
      </div>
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
  heldBack: boolean;
};

/** The outlook map as a table, one press away (accessibility: text alternative). */
export function OutlookMapTable({ meta, indicatorLabel, countries, recordFor, heldBack }: TableProps) {
  const outlookYear = meta.projections.outlookYear;
  const lastObserved = meta.projections.lastObservedYear;
  const pct = bandPercent(meta.projections.bandLevel);
  const columns = [
    "Country",
    "Outlook",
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
      const record = heldBack ? null : recordFor(c.iso3);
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
        statusText(record, heldBack),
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
