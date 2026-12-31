import type { MetaConfidence, MetaPayload, OutlookConfidence } from "../../../data/contract/types";

/**
 * Live facts that content strings quote as {name} (see content/about/types.ts).
 * Every value is read from the loaded contract at render time, so no number
 * that the release sets is typed into a content file. check:about reads these
 * key lists to reject unknown {name} tokens.
 */

export const BASE_FACT_KEYS = ["countries", "indicators", "pillars", "subdomains", "firstYear", "lastYear"] as const;

/**
 * Forecast method settings and results, from meta.projections. Every key is ""
 * when the release has no forecasts, and a paragraph that quotes an empty
 * fact is not rendered, so no setting is shown as if it were published.
 */
export const FORECAST_FACT_KEYS = [
  "outlookYear",
  "lastObservedYear",
  "horizonYears",
  "maxHorizon",
  "bandLevel",
  "materialChange",
  "likelyThreshold",
  "hitRateLow",
  "hitRateHigh",
  "maxErrorVsNoChange",
  "modelName",
  "forecastPublished",
  "forecastIndicators",
  // Empty for a release before schemaVersion 1.3.0, which has no confidence levels.
  "confidenceMinChance",
  "confidenceSteadyChance",
  "confidenceMinGain",
  "confidenceMaxRange",
  "confidenceRecentYears",
  "confidenceYearsBefore",
  "confidenceHighShare",
  "confidenceMediumShare",
  "confidenceLowShare",
] as const;

export type ForecastFactKey = (typeof FORECAST_FACT_KEYS)[number];
export type Facts = Record<(typeof BASE_FACT_KEYS)[number] | ForecastFactKey, string>;

/** Every setting the forecasting section needs, or null when the release has no forecasts. */
export type ForecastSettings = {
  lastObservedYear: number;
  outlookYear: number;
  horizonYears: number;
  maxHorizon: number;
  bandLevel: number;
  materialChange: number;
  likelyThreshold: number;
  hitRateTolerance: number;
  maxErrorVsNoChange: number;
  model: string;
  calibratedRunId: string | null;
};

export function forecastSettings(meta: MetaPayload | null | undefined): ForecastSettings | null {
  const p = meta?.projections;
  if (!p?.enabled) return null;
  const {
    lastObservedYear,
    outlookYear,
    horizonYears,
    maxHorizon,
    bandLevel,
    materialChange,
    likelyThreshold,
    hitRateTolerance,
    maxErrorVsNoChange,
    model,
  } = p;
  if (
    lastObservedYear == null ||
    outlookYear == null ||
    horizonYears == null ||
    maxHorizon == null ||
    bandLevel == null ||
    materialChange == null ||
    likelyThreshold == null ||
    hitRateTolerance == null ||
    maxErrorVsNoChange == null ||
    model == null
  ) {
    return null;
  }
  return {
    lastObservedYear,
    outlookYear,
    horizonYears,
    maxHorizon,
    bandLevel,
    materialChange,
    likelyThreshold,
    hitRateTolerance,
    maxErrorVsNoChange,
    model,
    calibratedRunId: p.calibratedRunId ?? null,
  };
}

/** Whole percent: 0.66 to "66%". */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Display name for a model id: "arima_1_1_0" to "ARIMA(1,1,0)". Unknown ids are shown as they are. */
export function modelName(id: string): string {
  const m = /^arima_(\d+)_(\d+)_(\d+)$/.exec(id);
  return m ? `ARIMA(${m[1]},${m[2]},${m[3]})` : id;
}

/** [3, 6, 9] to "3, 6 and 9 years". */
function yearList(years: number[]): string {
  if (years.length === 0) return "";
  const rest = years.slice(0, -1).join(", ");
  return `${rest ? `${rest} and ` : ""}${count(years[years.length - 1], "year", "years")}`;
}

function confidenceFacts(c: MetaConfidence | null | undefined) {
  const share = (level: OutlookConfidence) => {
    const value = c?.cameTrue.all[level].share;
    return value == null ? "" : percent(value);
  };
  return {
    confidenceMinChance: c ? percent(c.minChance) : "",
    confidenceSteadyChance: c ? percent(c.steadyHighChance) : "",
    confidenceMinGain: c ? percent(c.minGainVsNoChange) : "",
    confidenceMaxRange: c ? count(c.maxRange, "point", "points") : "",
    confidenceRecentYears: c ? count(c.recentYears, "year", "years") : "",
    confidenceYearsBefore: c ? yearList(c.cameTrue.yearsBefore) : "",
    confidenceHighShare: share("high"),
    confidenceMediumShare: share("medium"),
    confidenceLowShare: share("low"),
  };
}

export function forecastFacts(meta: MetaPayload | null | undefined): Record<ForecastFactKey, string> {
  const s = forecastSettings(meta);
  if (!s) return Object.fromEntries(FORECAST_FACT_KEYS.map((k) => [k, ""])) as Record<ForecastFactKey, string>;
  const entries = Object.values(meta?.projections.indicators ?? {});
  return {
    outlookYear: String(s.outlookYear),
    lastObservedYear: String(s.lastObservedYear),
    horizonYears: count(s.horizonYears, "year", "years"),
    maxHorizon: count(s.maxHorizon, "year", "years"),
    bandLevel: percent(s.bandLevel),
    materialChange: count(s.materialChange, "point", "points"),
    likelyThreshold: percent(s.likelyThreshold),
    hitRateLow: percent(s.bandLevel - s.hitRateTolerance),
    hitRateHigh: percent(s.bandLevel + s.hitRateTolerance),
    maxErrorVsNoChange: percent(s.maxErrorVsNoChange),
    modelName: modelName(s.model),
    forecastPublished: String(entries.filter((e) => e.status === "forecast").length),
    forecastIndicators: String(entries.length),
    ...confidenceFacts(meta?.projections.confidence),
  };
}

const FACT_TOKEN = /\{([a-zA-Z]+)\}/g;

/** True when every {name} in the text has a value, so the sentence reads whole. */
export function factsPresent(text: string, facts: Partial<Facts> | undefined): boolean {
  for (const m of text.matchAll(FACT_TOKEN)) {
    if (!facts?.[m[1] as keyof Facts]) return false;
  }
  return true;
}
