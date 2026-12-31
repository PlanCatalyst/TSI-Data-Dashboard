import { ABOUT_FORECASTING_ANCHOR } from "../../data/contract/projections";

/**
 * Every link from the dashboard into the About page, by the question the
 * reader has at that point. A value is an id that resolveAnchor accepts: a
 * section, a detail block, `oddity-<id>` or `decision-<id>`. WhyLink takes only
 * these values, and links.test.ts and `npm run check:about` fail on one that
 * does not exist.
 */
export const WHY_LINKS = {
  /** Why does the source have no value here? */
  noSourceValue: "no-source-value",
  /** Why is this index out of scope or incomplete for this country? */
  blankKinds: "blank-kinds",
  /** Why does the score rest on only some of the indicators? */
  indicatorCount: "n-of-m",
  /** What do "all years" and the ~ sign mean? */
  estimatedScore: "estimated-score",
  /** Why can the latest year look better or worse than the full picture? */
  latestYear: "latest",
  /** Why does this indicator reach 100? One target per kind of scoring rule. */
  topScoreBenchmark: "the-soft-floor",
  topScoreFloor: "family-relative",
  topScoreBands: "family-bands",
  topScoreIndex: "family-index",
  /** How was this forecast made? */
  forecastMethod: ABOUT_FORECASTING_ANCHOR,
  /** Why is this forecast High, Medium or Low confidence? */
  forecastConfidence: "forecast-confidence",
  /** Which test did this indicator fail? */
  forecastTest: "forecast-test",
  /** Why is there no overall score? */
  overallBlank: "overall-blank",
  /** Why are some years of a regional line not drawn? */
  regionalGaps: "oddity-regional-gaps",
} as const;

export type WhyTarget = (typeof WHY_LINKS)[keyof typeof WHY_LINKS];
