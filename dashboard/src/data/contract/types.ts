export type Region = {
  code: string;
  label: string;
};

export type Pillar = {
  key: string;
  label: string;
  color: string;
  repIndicator: string;
};

export type Subdomain = {
  key: string;
  label: string;
  pillar: string;
};

export type Indicator = {
  key: string;
  label: string;
  sdg: string | null;
  source: string;
  unit: string;
  pillar: string;
  subdomain: string;
  rawDirection: string;
  scoredDirection: string;
  /**
   * Optional, added schemaVersion 1.1.0 (2026-11-03). false means the
   * indicator has its own card and timeseries row but is excluded from its
   * subdomain/pillar basket average (the mspi_* components). Absent, or
   * true, means it is a basket member; treat a missing key as true for
   * payloads published before this field existed.
   */
  aggregate?: boolean;
};

export type MetaPayload = {
  schemaVersion: string;
  generatedAt: string;
  pipelineRunId: string;
  scoringDirection: "higher_is_better";
  years: number[];
  projections: MetaProjections;
  regions: Region[];
  pillars: Pillar[];
  subdomains: Subdomain[];
  indicators: Indicator[];
};

export type CountryScores = Record<string, number | null>;

/** docs/data-contract.md §3.1: why an indicator is null, not just that it is. */
export type IndicatorStatusValue = "scored" | "out_of_scope" | "incomplete_data";

export type IndicatorStatus = {
  status: IndicatorStatusValue;
  /** Non-empty exactly when status is "incomplete_data". */
  missingComponents: string[];
};

export type CountryPayload = {
  id: number;
  iso3: string;
  name: string;
  region: string;
  scores: CountryScores;
  overall: number | null;
  trend: Array<number | null>;
  /** Optional, keyed by indicator.key. Present only for indicators with a status model. */
  indicatorStatus?: Record<string, IndicatorStatus>;
};

export type CountriesPayload = CountryPayload[];

export type TimeseriesPayload = Record<string, Record<string, Array<number | null>>>;

/** docs/data-contract.md section 8: one outlook record per iso3 x indicator. */
export type OutlookStatus = "forecast" | "unavailable" | "held_back";
export type OutlookLabel = "improving" | "steady" | "worsening" | "uncertain";
/** How much an Improving, Steady or Worsening label can be relied on. */
export type OutlookConfidence = "high" | "medium" | "low";
/** A check that keeps a forecast from "high". */
export type ConfidenceReason = "low_chance" | "small_gain" | "wide_range" | "recent_jump";
export type OutlookChances = { better: number; steady: number; worse: number };

export type OutlookRecord = {
  status: OutlookStatus;
  lastYear: number | null;
  lastValue: number | null;
  /** lastYear + 1 to outlookYear; null unless status is "forecast". */
  years: number[] | null;
  /** Median, band low and band high as scores, aligned with years. */
  value: number[] | null;
  lo: number[] | null;
  hi: number[] | null;
  p: OutlookChances | null;
  outlook: OutlookLabel | null;
  /** Added in schemaVersion 1.3.0. null without a forecast and for "uncertain". */
  confidence?: OutlookConfidence | null;
  /** Checks missed, in the contract's order; [] when confidence is "high". */
  confidenceReasons?: ConfidenceReason[] | null;
};

export type ProjectionsPayload = {
  pipelineRunId: string;
  outlookYear: number;
  series: Record<string, Record<string, OutlookRecord>>;
};

export type IndicatorForecastStatus = {
  status: "forecast" | "held_back";
  hitRate: number | null;
  errorVsNoChange: number | null;
  checks: number;
  failedTest: "hit_rate" | "error_vs_no_change" | "range_narrows" | "insufficient_checks" | null;
  trackRecord: { hitRate: number; checks: number; previousRunId: string } | null;
};

/** How often the labels of each level were right in tests on past years. */
export type ConfidenceResults = Record<OutlookConfidence, { share: number | null; checks: number }>;

/** meta.projections.confidence, added in schemaVersion 1.3.0. */
export type MetaConfidence = {
  minChance: number;
  steadyHighChance: number;
  minGainVsNoChange: number;
  /** Score points. */
  maxRange: number;
  recentYears: number;
  cameTrue: {
    yearsBefore: number[];
    all: ConfidenceResults;
    /** Improving and Worsening. */
    direction: ConfidenceResults;
    steady: ConfidenceResults;
  };
};

/**
 * meta.projections. The outlook fields were added in schemaVersion 1.2.0, so
 * they are optional for older payloads; all are null when enabled is false.
 */
export type MetaProjections = {
  enabled: boolean;
  firstProjectedYear: number | null;
  note: string;
  lastObservedYear?: number | null;
  outlookYear?: number | null;
  horizonYears?: number | null;
  maxHorizon?: number | null;
  bandLevel?: number | null;
  materialChange?: number | null;
  likelyThreshold?: number | null;
  hitRateTolerance?: number | null;
  maxErrorVsNoChange?: number | null;
  model?: string | null;
  calibratedRunId?: string | null;
  confidence?: MetaConfidence | null;
  indicators?: Record<string, IndicatorForecastStatus>;
};

export type DashboardContract = {
  meta: MetaPayload;
  countries: CountriesPayload;
  timeseries: TimeseriesPayload;
  /** Base URL the payload was read from; projections.json is fetched lazily from it. */
  baseUrl: string;
};
