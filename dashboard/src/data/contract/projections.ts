// Indicator outlooks: pure helpers over projections.json and meta.projections
// (docs/data-contract.md section 8). Every outlook surface (map, country
// panel, Explore, Compare, About) reads outlooks through these functions.
import type { MetaPayload, OutlookLabel, OutlookRecord, ProjectionsPayload } from "./types";

/** The one shared string for an unavailable series (contract section 8). */
export const UX_UNAVAILABLE_COPY = "Forecast unavailable due to insufficient information." as const;
/** Shown for every country on an indicator that failed the publish test. */
export const HELD_BACK_COPY = "This indicator is not forecast" as const;
/** Shown on disabled outlook controls when the release has no outlooks to show. */
export const DISABLED_COPY = "Forecasts are not available in this release" as const;
/** Title and message of the error state where outlooks fail to load; history keeps working. */
export const OUTLOOK_LOAD_ERROR_TITLE = "Forecasts could not be loaded" as const;
export const OUTLOOK_LOAD_ERROR_COPY = "Scores are not affected." as const;
/** Anchor of the About section that explains the method. */
export const ABOUT_FORECASTING_ANCHOR = "forecasting" as const;

export type OutlookClass = OutlookLabel | "none";
export type Outcome = "better" | "steady" | "worse";

export const OUTLOOK_CLASSES: OutlookClass[] = ["improving", "steady", "worsening", "uncertain", "none"];

export const OUTLOOK_TEXT: Record<OutlookClass, string> = {
  improving: "Improving",
  steady: "Steady",
  worsening: "Worsening",
  uncertain: "Uncertain",
  none: "No forecast",
};

const OUTCOME_OF_LABEL: Record<Exclude<OutlookLabel, "uncertain">, Outcome> = {
  improving: "better",
  steady: "steady",
  worsening: "worse",
};

/** Words for an outcome in a sentence: "71% chance of a higher score". */
export const OUTCOME_SENTENCE: Record<Outcome, string> = {
  better: "chance of a higher score",
  steady: "chance of little change",
  worse: "chance of a lower score",
};

export function getOutlook(
  payload: ProjectionsPayload | null | undefined,
  iso3: string,
  indicatorKey: string,
): OutlookRecord | null {
  return payload?.series?.[iso3]?.[indicatorKey] ?? null;
}

function isForecast(record: OutlookRecord | null | undefined): record is OutlookRecord & {
  years: number[];
  value: number[];
  lo: number[];
  hi: number[];
  p: NonNullable<OutlookRecord["p"]>;
  outlook: OutlookLabel;
} {
  return (
    !!record &&
    record.status === "forecast" &&
    !!record.p &&
    !!record.outlook &&
    Array.isArray(record.value) &&
    record.value.length > 0
  );
}

/**
 * The outcome a chip shows next to its label: the labelled outcome for
 * Improving, Steady and Worsening; the most likely outcome for Uncertain.
 */
export function leadingChance(record: OutlookRecord | null | undefined): { outcome: Outcome; chance: number } | null {
  if (!isForecast(record)) return null;
  const { p, outlook } = record;
  if (outlook !== "uncertain") {
    const outcome = OUTCOME_OF_LABEL[outlook];
    return { outcome, chance: p[outcome] };
  }
  const order: Outcome[] = ["better", "steady", "worse"];
  const outcome = order.reduce((best, o) => (p[o] > p[best] ? o : best), order[0]);
  return { outcome, chance: p[outcome] };
}

/** Outlook-year median minus the latest score, to 1 decimal; null without a forecast. */
export function expectedChange(record: OutlookRecord | null | undefined): number | null {
  if (!isForecast(record) || record.lastValue === null) return null;
  const last = record.value[record.value.length - 1];
  return Math.round((last - record.lastValue) * 10) / 10;
}

/** Sort comparator for expected change. No-forecast rows sort last in both directions. */
export function compareExpectedChange(a: number | null, b: number | null, dir: "asc" | "desc"): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === "asc" ? a - b : b - a;
}

/** Fill class for the map and the chip. Held back and unavailable are "none". */
export function outlookClass(record: OutlookRecord | null | undefined): OutlookClass {
  return isForecast(record) ? record.outlook : "none";
}

/** Legend counts over the countries drawn. Every drawn country is counted once. */
export function outlookLegendCounts(
  payload: ProjectionsPayload | null | undefined,
  indicatorKey: string,
  drawnIso3: Iterable<string>,
): Record<OutlookClass, number> {
  const counts: Record<OutlookClass, number> = { improving: 0, steady: 0, worsening: 0, uncertain: 0, none: 0 };
  for (const iso3 of drawnIso3) {
    counts[outlookClass(getOutlook(payload, iso3, indicatorKey))] += 1;
  }
  return counts;
}

/** Whether an indicator has outlooks in this release. */
export function indicatorOutlookStatus(meta: MetaPayload, indicatorKey: string): "forecast" | "held_back" | "disabled" {
  if (!meta.projections?.enabled) return "disabled";
  const entry = meta.projections.indicators?.[indicatorKey];
  if (!entry) return "disabled";
  return entry.status;
}

/**
 * Indicators with a published forecast, in picker order: grouped by pillar,
 * then any indicator outside the pillars. Empty when the release has no outlooks.
 * Outlook pickers list only these, so they never offer an empty map.
 */
export function forecastIndicators(meta: MetaPayload): MetaPayload["indicators"] {
  const forecast = meta.indicators.filter((i) => indicatorOutlookStatus(meta, i.key) === "forecast");
  const pillarKeys = meta.pillars.map((p) => p.key);
  return [
    ...pillarKeys.flatMap((key) => forecast.filter((i) => i.pillar === key)),
    ...forecast.filter((i) => !pillarKeys.includes(i.pillar)),
  ];
}

/** Whether any outlook can be shown: forecasts are on and at least one indicator passed the publish test. */
export function outlooksAvailable(meta: MetaPayload): boolean {
  return forecastIndicators(meta).length > 0;
}

/** The pick when it has a published forecast, else the first indicator that does; null when none does. */
export function defaultOutlookIndicator(meta: MetaPayload, pick: string | null): string | null {
  const options = forecastIndicators(meta);
  if (pick && options.some((i) => i.key === pick)) return pick;
  return options[0]?.key ?? null;
}

/** A projections file is usable only when it comes from the same run as meta.json. */
export function projectionsMatchMeta(meta: MetaPayload, payload: ProjectionsPayload): boolean {
  return payload.pipelineRunId === meta.pipelineRunId;
}

/** Record for an indicator held back for every country, for use before projections.json loads. */
export const HELD_BACK_RECORD: OutlookRecord = {
  status: "held_back",
  lastYear: null,
  lastValue: null,
  years: null,
  value: null,
  lo: null,
  hi: null,
  p: null,
  outlook: null,
};

/** One sentence saying what the outlook label means for this country; null without a forecast. */
export function outlookSentence(record: OutlookRecord | null | undefined, materialChange: number | null): string | null {
  if (!isForecast(record) || record.lastYear === null) return null;
  const year = record.years[record.years.length - 1];
  const points = materialChange ?? 2;
  switch (record.outlook) {
    case "improving":
      return `The ${year} score is likely to be at least ${points} points higher than in ${record.lastYear}.`;
    case "worsening":
      return `The ${year} score is likely to be at least ${points} points lower than in ${record.lastYear}.`;
    case "steady":
      return `The ${year} score is likely to be within ${points} points of the ${record.lastYear} score.`;
    case "uncertain":
      return `No outcome is likely enough to give the ${year} score a direction.`;
  }
}

/** Whole-percent band level for text, or null when meta does not give one. */
export function bandPercent(bandLevel: number | null | undefined): number | null {
  return bandLevel == null ? null : Math.round(bandLevel * 100);
}

/** Whole percent for display: 0.7135 to "71%". */
export function formatChance(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

export type OutlookPoint = { year: number; value: number; lo: number; hi: number };

/**
 * Points for drawing the band and dashed median, starting at the latest
 * observed score (a zero-width band) so the band joins the history line.
 * Empty without a forecast.
 */
export function outlookBandPoints(record: OutlookRecord | null | undefined): OutlookPoint[] {
  if (!isForecast(record)) return [];
  const points: OutlookPoint[] = [];
  if (record.lastYear !== null && record.lastValue !== null) {
    points.push({ year: record.lastYear, value: record.lastValue, lo: record.lastValue, hi: record.lastValue });
  }
  record.years.forEach((year, i) => {
    points.push({ year, value: record.value[i], lo: record.lo[i], hi: record.hi[i] });
  });
  return points;
}
