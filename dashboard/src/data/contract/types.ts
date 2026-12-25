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
  failedTest: "hit_rate" | "error_vs_no_change" | "insufficient_checks" | null;
  trackRecord: { hitRate: number; checks: number; previousRunId: string } | null;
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
  indicators?: Record<string, IndicatorForecastStatus>;
};

export type DashboardContract = {
  meta: MetaPayload;
  countries: CountriesPayload;
  timeseries: TimeseriesPayload;
  /** Base URL the payload was read from; projections.json is fetched lazily from it. */
  baseUrl: string;
};
