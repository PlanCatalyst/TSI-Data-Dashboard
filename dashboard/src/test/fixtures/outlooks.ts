// Shared test fixture for indicator outlooks (docs/data-contract.md section 8).
// Five countries, three indicators. u5mr and uhc are published; mmr is held
// back. Seed values:
//   KEN u5mr improving  (61.2 -> 63.3, +2.1)
//   TZA u5mr steady     (50.0 -> 50.4, +0.4)
//   UGA u5mr worsening  (44.0 -> 40.5, -3.5)
//   ETH u5mr uncertain  (38.0 -> 39.1, +1.1, leading outcome better at 48%)
//   SSD u5mr unavailable
//   NGA u5mr worsening  (70.0 -> 62.0, -8.0), last observed 2023 (horizon 4)
import type {
  CountriesPayload,
  MetaConfidence,
  MetaPayload,
  OutlookRecord,
  ProjectionsPayload,
  TimeseriesPayload,
} from "../../data/contract/types";

export const RUN_ID = "2026H2-test0001";
export const OUTLOOK_YEAR = 2027;

const ind = (key: string, label: string, pillar: string, subdomain: string) => ({
  key,
  label,
  sdg: null,
  source: "Test",
  unit: "Test unit",
  pillar,
  subdomain,
  rawDirection: "lower_is_better",
  scoredDirection: "higher_is_better",
  aggregate: true,
});

export function makeMeta(overrides: Partial<MetaPayload["projections"]> = {}): MetaPayload {
  return {
    schemaVersion: "1.2.0",
    generatedAt: "2026-12-14T00:00:00Z",
    pipelineRunId: RUN_ID,
    scoringDirection: "higher_is_better",
    years: [2020, 2021, 2022, 2023, 2024],
    projections: {
      enabled: true,
      firstProjectedYear: 2025,
      note: "",
      lastObservedYear: 2024,
      outlookYear: OUTLOOK_YEAR,
      horizonYears: 3,
      maxHorizon: 4,
      bandLevel: 0.8,
      materialChange: 2,
      likelyThreshold: 0.66,
      hitRateTolerance: 0.05,
      maxErrorVsNoChange: 0.1,
      model: "arima_1_1_0",
      calibratedRunId: RUN_ID,
      indicators: {
        uhc: { status: "forecast", hitRate: 0.78, errorVsNoChange: -0.04, checks: 900, failedTest: null, trackRecord: null },
        mmr: { status: "held_back", hitRate: 0.61, errorVsNoChange: 0.02, checks: 800, failedTest: "hit_rate", trackRecord: null },
        u5mr: { status: "forecast", hitRate: 0.79, errorVsNoChange: -0.06, checks: 1840, failedTest: null, trackRecord: null },
      },
      ...overrides,
    },
    regions: [{ code: "afe", label: "Africa Eastern & Southern" }],
    pillars: [{ key: "health", label: "Healthcare", color: "", repIndicator: "uhc" }],
    subdomains: [
      { key: "phc", label: "Resilient primary healthcare systems", pillar: "health" },
      { key: "mnch", label: "Maternal, newborn & child health", pillar: "health" },
    ],
    indicators: [
      ind("uhc", "Coverage of essential health services", "health", "phc"),
      ind("mmr", "Maternal mortality ratio", "health", "mnch"),
      ind("u5mr", "Under-five mortality rate", "health", "mnch"),
    ],
  };
}

/** Confidence thresholds and results as in schemaVersion 1.3.0. */
export const CONFIDENCE: MetaConfidence = {
  minChance: 0.8,
  steadyHighChance: 0.9,
  minGainVsNoChange: 0.05,
  maxRange: 10,
  recentYears: 10,
  cameTrue: {
    yearsBefore: [3, 6, 9],
    all: { high: { share: 0.96, checks: 4700 }, medium: { share: 0.82, checks: 950 }, low: { share: 0.68, checks: 1100 } },
    direction: { high: { share: 0.92, checks: 500 }, medium: { share: 0.81, checks: 280 }, low: { share: 0.63, checks: 170 } },
    steady: { high: { share: 0.97, checks: 4200 }, medium: { share: 0.83, checks: 670 }, low: { share: 0.69, checks: 930 } },
  },
};

/** makeMeta with confidence levels. */
export function makeConfidenceMeta(overrides: Partial<MetaPayload["projections"]> = {}): MetaPayload {
  return { ...makeMeta({ confidence: CONFIDENCE, ...overrides }), schemaVersion: "1.3.0" };
}

export function makeDisabledMeta(): MetaPayload {
  return makeMeta({
    enabled: false,
    firstProjectedYear: null,
    note: "Forecasts are not available in this release.",
    lastObservedYear: null,
    outlookYear: null,
    horizonYears: null,
    maxHorizon: null,
    bandLevel: null,
    materialChange: null,
    likelyThreshold: null,
    hitRateTolerance: null,
    maxErrorVsNoChange: null,
    model: null,
    calibratedRunId: null,
    indicators: {},
  });
}

export const ISO3S = ["KEN", "TZA", "UGA", "ETH", "SSD", "NGA"] as const;

export function forecastRecord(
  lastValue: number,
  value: number[],
  p: { better: number; steady: number; worse: number },
  outlook: OutlookRecord["outlook"],
  lastYear = 2024,
): OutlookRecord {
  const years = value.map((_, i) => lastYear + 1 + i);
  return {
    status: "forecast",
    lastYear,
    lastValue,
    years,
    value,
    lo: value.map((v) => Math.max(0, +(v - 2).toFixed(1))),
    hi: value.map((v) => Math.min(100, +(v + 2).toFixed(1))),
    p,
    outlook,
  };
}

export function emptyRecord(status: "unavailable" | "held_back", lastValue: number | null = 50): OutlookRecord {
  return {
    status,
    lastYear: lastValue === null ? null : 2024,
    lastValue,
    years: null,
    value: null,
    lo: null,
    hi: null,
    p: null,
    outlook: null,
  };
}

export function makeProjections(): ProjectionsPayload {
  const u5mr: Record<string, OutlookRecord> = {
    KEN: forecastRecord(61.2, [62.0, 62.7, 63.3], { better: 0.7135, steady: 0.241, worse: 0.0455 }, "improving"),
    TZA: forecastRecord(50.0, [50.1, 50.3, 50.4], { better: 0.15, steady: 0.7, worse: 0.15 }, "steady"),
    UGA: forecastRecord(44.0, [43.0, 41.8, 40.5], { better: 0.05, steady: 0.21, worse: 0.74 }, "worsening"),
    ETH: forecastRecord(38.0, [38.4, 38.8, 39.1], { better: 0.48, steady: 0.32, worse: 0.2 }, "uncertain"),
    SSD: emptyRecord("unavailable", null),
    NGA: forecastRecord(70.0, [68.0, 66.0, 64.0, 62.0], { better: 0.01, steady: 0.04, worse: 0.95 }, "worsening", 2023),
  };
  const series: ProjectionsPayload["series"] = {};
  for (const iso3 of ISO3S) {
    series[iso3] = {
      u5mr: u5mr[iso3],
      mmr: emptyRecord("held_back"),
      uhc: emptyRecord("unavailable"),
    };
  }
  return { pipelineRunId: RUN_ID, outlookYear: OUTLOOK_YEAR, series };
}

/**
 * makeProjections with confidence levels, following the contract's rule:
 *   KEN improving, medium (chance 71%)
 *   TZA steady, low (chance 70%, under the threshold for Medium)
 *   UGA worsening, low (chance 74%, range of 14 points)
 *   NGA worsening, high
 *   ETH uncertain, no level
 */
export function makeConfidenceProjections(): ProjectionsPayload {
  const payload = makeProjections();
  for (const record of Object.values(payload.series).flatMap((s) => Object.values(s))) {
    record.confidence = null;
    record.confidenceReasons = null;
  }
  const rate = (iso3: string, extra: Partial<OutlookRecord>) => Object.assign(payload.series[iso3].u5mr, extra);
  rate("KEN", { confidence: "medium", confidenceReasons: ["low_chance"] });
  rate("TZA", { confidence: "low", confidenceReasons: ["low_chance"] });
  rate("UGA", {
    lo: [40.0, 37.0, 33.5],
    hi: [46.0, 46.8, 47.5],
    confidence: "low",
    confidenceReasons: ["low_chance", "wide_range"],
  });
  rate("NGA", { confidence: "high", confidenceReasons: [] });
  return payload;
}

export function makeCountries(): CountriesPayload {
  return ISO3S.map((iso3, i) => ({
    id: 100 + i,
    iso3,
    name: iso3,
    region: "afe",
    scores: {},
    overall: null,
    trend: [],
  }));
}

export function makeTimeseries(): TimeseriesPayload {
  const ts: TimeseriesPayload = {};
  for (const iso3 of ISO3S) {
    ts[iso3] = { uhc: [50, 50, 50, 50, 50], mmr: [50, 50, 50, 50, 50], u5mr: [55, 56, 57, 58, 59] };
  }
  return ts;
}
