import { WHY_LINKS, type WhyTarget } from "./about/links";
import { methodologyFor, type FamilyId } from "./about/methodology";
import type { IndicatorStatus, IndicatorStatusValue } from "../data/contract/types";

/**
 * Data-honesty copy for missing / deferred indicators.
 *
 * The dashboard must never coerce a missing observation to 0 and must explain
 * *why* a score is blank. There are two distinct kinds of "blank":
 *
 *  1. Deferred / excluded BY DESIGN — the indicator will not appear regardless
 *     of how fresh the published snapshot is, because its methodology is open
 *     (`conces`) or its scorer is unresolved (`popdens`). These have a fixed,
 *     authoritative explanation sourced from `indicators/SCORING_AUDIT.md` and
 *     `docs/source-candidates.md`.
 *
 *  2. Absent from THIS snapshot — the indicator is wired in the pipeline but the
 *     contract JSON currently loaded has no value for the selected countries
 *     (e.g. a dry-run payload that predates a source going live). This is a
 *     generic, snapshot-relative message, computed from the data rather than
 *     hard-coded per indicator.
 *
 * Keep these keyed by the contract `indicator.key` / `pillar.key` so they stay
 * correct as the published snapshot updates.
 */

/** Indicators that are intentionally absent and will stay absent until upstream methodology work lands. */
export const DEFERRED_INDICATORS: Record<string, string> = {
  // pri / macrosec — was the only indicator in "Socio-economic performance" pillar.
  // NOTE: As of 2026-06-01 the pipeline replaced `conces` with `hdi` (UNDP Human Development Index).
  // Keep this entry until meta.json is republished and `conces` no longer appears in contract indicators.
  conces:
    "The Concessionality Index is a PlanCatalyst-defined composite with no finalized methodology yet, so it is intentionally left blank rather than estimated. (Deferred by design — see scoring audit.)",
  // ctx / ctxmisc: banded scorer is live; semantic direction not yet decided.
  popdens:
    "Population density uses a banded scoring formula. Whether it contributes to the context pillar score or is display-only is pending a scoring decision; see the scoring audit.",
};

/**
 * Copy for contract §3.1 `indicatorStatus`. A null with a status is not a
 * generic gap: `out_of_scope` is a correct, permanent absence and
 * `incomplete_data` is a gap someone may need to chase. Keyed by status value,
 * not indicator, so any indicator that gains a status model reuses it.
 */
export const INDICATOR_STATUS_COPY: Record<IndicatorStatusValue, string> = {
  scored: "",
  out_of_scope:
    "Not in scope for this index. The country is not an IBRD, IDA or blend borrower, so it does not report the debt data the index is built from. This is not a data gap.",
  incomplete_data:
    "In scope, but one or more components have no data in any published year. No partial score is computed.",
};

/** Human labels for `missingComponents` identifiers (mspi). Unknown identifiers fall back to the raw key. */
export const MSPI_COMPONENT_LABELS: Record<string, string> = {
  income: "income",
  fragility: "governance and fragility",
  debt_risk: "debt risk",
  concessionality: "debt concessionality",
};

export function describeIndicatorStatus(status: IndicatorStatus | null | undefined): string | null {
  if (!status || status.status === "scored") return null;
  const base = INDICATOR_STATUS_COPY[status.status] ?? NO_DATA_IN_SNAPSHOT;
  if (status.status !== "incomplete_data" || status.missingComponents.length === 0) return base;
  const parts = status.missingComponents.map((c) => MSPI_COMPONENT_LABELS[c] ?? c);
  return `${base} Missing: ${parts.join(", ")}.`;
}

/**
 * Short footnote for the Explore table explaining what — means and why many pillar columns
 * are sparse in the current snapshot.
 */
export const EXPLORE_TABLE_FOOTNOTE =
  "A dash means missing data, not zero. Pillar scores reflect the published contract; some pillars are sparse or empty in the current snapshot. Ranking on a sparse column only reflects countries that have data.";

/** Generic, snapshot-relative message for a pillar that has no data for the current selection. */
export const NO_DATA_FOR_SELECTION =
  "Not available for the selected countries in this data snapshot.";

/** Generic message for a pillar with no data anywhere in the loaded snapshot. */
export const NO_DATA_IN_SNAPSHOT =
  "Not available in the current data snapshot.";

/** One sentence on how a benchmark becomes a score (soft floor, `scoring.below_benchmark`). */
const BENCHMARK_RULE_NOTE =
  "For most indicators, a country at the PlanCatalyst benchmark scores 75 and the best value on record scores 100.";

const SPARSE_YEAR_NOTE =
  "When the latest year rests on few indicators, a score can look better or worse than the full picture.";

/**
 * Shared score-interpretation footnote shown on Map, Explore, and Compare so the
 * reading of every score is consistent across the product. Higher = more
 * favourable (lower need); a sparse latest year can move a score either way;
 * the index is a need signal, not a conflict measure.
 */
export const SCORE_INTERPRETATION_NOTE =
  "Scores run 0 to 100; higher means more favourable (lower development need). Need bands: 75 to 100 low, 50 to 74 moderate, 25 to 49 high, 0 to 24 severe. " +
  BENCHMARK_RULE_NOTE +
  " Latest means the published value for the most recent year with data; All years means an estimate shown when no published value exists. " +
  SPARSE_YEAR_NOTE +
  " This index measures development need, not conflict.";

/** Compact one-liner for tight spaces (map legend, card footers). */
export const SCORE_INTERPRETATION_NOTE_SHORT =
  "Higher means more favourable (lower need). " + BENCHMARK_RULE_NOTE + " " + SPARSE_YEAR_NOTE;

/** Why a score can reach 100, and where the About page explains it, by kind of scoring rule. */
const TOP_SCORE_NOTE: Record<FamilyId, { text: string; to: WhyTarget }> = {
  ratio: { text: BENCHMARK_RULE_NOTE, to: WHY_LINKS.topScoreBenchmark },
  gap: { text: BENCHMARK_RULE_NOTE, to: WHY_LINKS.topScoreBenchmark },
  goal: { text: BENCHMARK_RULE_NOTE, to: WHY_LINKS.topScoreBenchmark },
  relative: {
    text: "This indicator scores 0 at or below its benchmark, and the best value on record scores 100.",
    to: WHY_LINKS.topScoreFloor,
  },
  bands: { text: "Every country in the lowest density band scores 100.", to: WHY_LINKS.topScoreBands },
  index: { text: "The score is the index's own value, and 100 is the top of its scale.", to: WHY_LINKS.topScoreIndex },
};

/** The note shown with an indicator that reaches 100, or null for one with no methodology row. */
export function topScoreNote(indicatorKey: string): { text: string; to: WhyTarget } | null {
  const row = methodologyFor(indicatorKey);
  return row ? TOP_SCORE_NOTE[row.family] : null;
}

/**
 * If every indicator under a pillar/subdomain is deferred-by-design, return the
 * authoritative explanation; otherwise null (caller falls back to a generic
 * snapshot-relative note). `indicatorKeys` are the contract indicator keys that
 * roll up into the pillar/subdomain being rendered.
 */
export function deferredNoteForIndicators(indicatorKeys: string[]): string | null {
  if (indicatorKeys.length === 0) return null;
  const deferred = indicatorKeys.filter((k) => k in DEFERRED_INDICATORS);
  if (deferred.length === 0) return null;
  if (deferred.length !== indicatorKeys.length) return null;
  // All indicators are deferred-by-design: surface the (deduped) explanations.
  return deferred.map((k) => DEFERRED_INDICATORS[k]).join(" ");
}
