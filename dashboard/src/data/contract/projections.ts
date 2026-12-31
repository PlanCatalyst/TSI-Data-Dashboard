// Indicator outlooks: pure helpers over projections.json and meta.projections
// (docs/data-contract.md section 8). Every outlook surface (map, country
// panel, Explore, Compare, About) reads outlooks through these functions.
import type {
  ConfidenceReason,
  CountryPayload,
  Indicator,
  MetaConfidence,
  MetaPayload,
  OutlookConfidence,
  OutlookLabel,
  OutlookRecord,
  ProjectionsPayload,
} from "./types";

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

/** Labels that carry a confidence level. */
export type RatedOutlook = Exclude<OutlookLabel, "uncertain">;
export const RATED_OUTLOOKS: RatedOutlook[] = ["improving", "steady", "worsening"];
export const CONFIDENCE_LEVELS: OutlookConfidence[] = ["high", "medium", "low"];
export const CONFIDENCE_TEXT: Record<OutlookConfidence, string> = { high: "High", medium: "Medium", low: "Low" };

/** The published confidence level; null for Uncertain, without a forecast and before schemaVersion 1.3.0. */
export function outlookConfidence(record: OutlookRecord | null | undefined): OutlookConfidence | null {
  return isForecast(record) && record.outlook !== "uncertain" ? record.confidence ?? null : null;
}

type ReasonText = {
  id: ConfidenceReason;
  /** For a tag, a tooltip row or a table cell. */
  short: string;
  /** For the indicator details. */
  sentence: string;
};

/** Why a forecast is not High: the checks it missed, with thresholds from meta. Empty for High. */
export function confidenceReasons(
  record: OutlookRecord | null | undefined,
  rules: MetaConfidence | null | undefined,
): ReasonText[] {
  if (!rules || !isForecast(record) || outlookConfidence(record) === null) return [];
  const year = record.years[record.years.length - 1];
  const text: Record<ConfidenceReason, () => Omit<ReasonText, "id">> = {
    low_chance: () => {
      const { chance } = leadingChance(record)!;
      // Steady needs more for High than for Medium: name the next threshold up.
      const needed = record.outlook === "steady" && chance >= rules.minChance ? rules.steadyHighChance : rules.minChance;
      const limit = formatChance(needed);
      // 0.8965 shows as 90% beside "below 90%", so give one decimal, rounded down.
      if (formatChance(chance) === limit) {
        const exact = `${(Math.floor(chance * 1000) / 10).toFixed(1)}%`;
        return { short: `chance ${exact}, below ${limit}`, sentence: `The chance of this label is ${exact}, below ${limit}.` };
      }
      return { short: `chance below ${limit}`, sentence: `The chance of this label is below ${limit}.` };
    },
    small_gain: () => {
      const gain = formatChance(rules.minGainVsNoChange);
      return {
        short: `under ${gain} better than no change`,
        sentence: `In tests on past years, the average error for this indicator was not at least ${gain} smaller than that of a forecast of no change.`,
      };
    },
    wide_range: () => ({
      short: `range over ${rules.maxRange} points`,
      sentence: `The range in ${year} covers more than ${rules.maxRange} points.`,
    }),
    recent_jump: () => ({
      short: "recent jump larger than forecast",
      sentence: `In the last ${rules.recentYears} years, the score moved more between two published years than it is forecast to move by ${year}.`,
    }),
  };
  return (record.confidenceReasons ?? []).map((id) => ({ id, ...text[id]() }));
}

/** Legend counts per label and confidence level over the countries drawn. */
export function legendConfidenceCounts(
  payload: ProjectionsPayload | null | undefined,
  indicatorKey: string,
  drawnIso3: Iterable<string>,
): Record<RatedOutlook, Record<OutlookConfidence, number>> {
  const none = () => ({ high: 0, medium: 0, low: 0 });
  const counts = { improving: none(), steady: none(), worsening: none() };
  for (const iso3 of drawnIso3) {
    const record = getOutlook(payload, iso3, indicatorKey);
    const level = outlookConfidence(record);
    if (level) counts[record!.outlook as RatedOutlook][level] += 1;
  }
  return counts;
}

/**
 * Largest change between two consecutive published scores in the
 * `recentYears` years before `lastYear`, to 1 decimal: the contract's
 * recent_jump check.
 */
export function largestRecentChange(
  series: Array<number | null>,
  years: number[],
  lastYear: number,
  recentYears: number,
): number {
  const scores = series.filter(
    (v, i): v is number => v !== null && years[i] >= lastYear - recentYears && years[i] <= lastYear,
  );
  const changes = scores.slice(1).map((v, i) => Math.abs(v - scores[i]));
  return Math.round(Math.max(0, ...changes) * 10) / 10;
}

export type ConfidenceExample = { country: CountryPayload; indicator: Indicator; record: OutlookRecord };

/**
 * The forecast About works through: the Improving or Worsening one that misses
 * the most checks, then the first by country name and indicator order.
 */
export function confidenceExample(
  payload: ProjectionsPayload | null | undefined,
  meta: MetaPayload,
  countries: CountryPayload[],
): ConfidenceExample | null {
  let best: ConfidenceExample | null = null;
  for (const country of [...countries].sort((a, b) => a.name.localeCompare(b.name))) {
    for (const indicator of meta.indicators) {
      const record = getOutlook(payload, country.iso3, indicator.key);
      if (!record || record.outlook === "steady" || outlookConfidence(record) === null) continue;
      const missed = record.confidenceReasons?.length ?? 0;
      if (!best || missed > (best.record.confidenceReasons?.length ?? 0)) best = { country, indicator, record };
    }
  }
  return best;
}
