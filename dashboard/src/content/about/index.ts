import type { SectionContent } from "./types";
import { visibleDecisions } from "./decisions";
import { ODDITIES } from "./oddities";
import { section as s01 } from "./s01-what-this-is";
import { section as s02 } from "./s02-reading-a-score";
import { section as s03 } from "./s03-source-to-screen";
import { section as s04 } from "./s04-scoring";
import { section as s05 } from "./s05-flat-at-100";
import { section as s06 } from "./s06-choosing-the-number";
import { section as s07 } from "./s07-pillars";
import { section as s08 } from "./s08-odd-charts";
import { section as s09 } from "./s09-missing-data";
import { section as s10 } from "./s10-forecasting";
import { section as s11 } from "./s11-sources";
import { section as s12 } from "./s12-checks";
import { section as s13 } from "./s13-decisions";
import { section as s14 } from "./s14-glossary";
import { section as s15 } from "./s15-release";

/** Reading order. The rail, the page and the deep links all follow this list. */
export const SECTIONS: SectionContent[] = [s01, s02, s03, s04, s05, s06, s07, s08, s09, s10, s11, s12, s13, s14, s15];

export function sectionById(id: string): SectionContent | undefined {
  return SECTIONS.find((s) => s.id === id);
}

export type AnchorTarget = {
  /** The section that holds the target. */
  section: SectionContent;
  /** Element id to scroll to. */
  targetId: string;
  /** True when the target is a section or a block of its detail, so "The detail" opens. */
  opensDetail: boolean;
  /** Set when the target is a row of the decision log, which opens too. */
  decisionId: string | null;
};

/**
 * Finds what an About id points to: a section, one of its detail blocks, a card
 * in the gallery (`oddity-<id>`) or a row of the decision log (`decision-<id>`).
 */
export function resolveAnchor(id: string): AnchorTarget | null {
  const inDetail = sectionById(id) ?? SECTIONS.find((s) => s.detail.some((b) => b.id === id));
  if (inDetail) return { section: inDetail, targetId: id, opensDetail: true, decisionId: null };
  if (ODDITIES.some((o) => id === `oddity-${o.id}`)) return { section: s08, targetId: id, opensDetail: false, decisionId: null };
  const decision = visibleDecisions().find((d) => id === `decision-${d.id}`);
  if (decision) return { section: s13, targetId: id, opensDetail: false, decisionId: decision.id };
  return null;
}

export { CANDOUR, DECISIONS, STATUS_LABEL, decisionById, sectionStatus, visibleDecisions, visibleIssues } from "./decisions";
export { GLOSSARY, glossaryById } from "./glossary";
export type { SectionContent, DetailBlock, Decision, DecisionStatus, GlossaryEntry } from "./types";
