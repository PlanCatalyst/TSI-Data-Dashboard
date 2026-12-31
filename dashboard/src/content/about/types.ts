/**
 * Shapes for the About wiki content (requirements v2, section 9).
 *
 * Copy lives in this folder, one module per section, so text changes never
 * touch components (REQ9.10). Strings may carry three kinds of markup, all
 * resolved by app/routes/about/rich.tsx:
 *
 *   [[basket]] or [[basket|basket rule]]   glossary term with a hover definition
 *   ((scoring|how scores work))            link to another About section or detail block
 *   {countries}                            live fact from the loaded contract
 *
 * The fact names are listed in app/routes/about/facts.ts. Forecast method
 * numbers (band level, thresholds, outlook year) are always facts, never
 * typed here. Decisions and glossary entries render as plain text, so they
 * carry no markup.
 */

/** Locked: decided and shipped. Pending: decision not made yet. Open: known, not decided. */
export type DecisionStatus = "locked" | "pending" | "open";

export type DetailBlock = {
  /** Stable id, also the deep link target: #/about/<id>. */
  id: string;
  heading: string;
  body: string[];
};

export type DashboardLink = {
  label: string;
  /** In-app route, e.g. "/explore". */
  to: string;
};

export type SectionContent = {
  /** Stable id, also the deep link target: #/about/<id>. */
  id: string;
  number: number;
  title: string;
  /** Extra words the rail filter matches besides the title. */
  keywords: string[];
  /** Two or three sentences, always visible. */
  answer: string[];
  /**
   * Shown in place of `answer` when the release has no forecasts
   * (meta.projections.enabled is false). Needed by a section whose answer
   * quotes a forecast fact; it must quote none itself. In the detail, a
   * paragraph that quotes an empty fact is left out, so each block keeps at
   * least one paragraph that quotes no forecast fact.
   */
  answerWhenOff?: string[];
  /** Behind "The detail". Each block is a subsection in the rail. */
  detail: DetailBlock[];
  dashboardLink?: DashboardLink;
  provenance: {
    /** Last time the section text was checked against the pipeline. */
    updated: string;
    /** Decisions this section rests on; its status chip comes from them. */
    decisionIds: string[];
  };
};

export type Decision = {
  id: string;
  title: string;
  /** What had to be settled. */
  consideration: string;
  /** What the dashboard does. */
  decision: string;
  why: string;
  date: string;
  status: DecisionStatus;
  /** Internal issue ids. Shown only when CANDOUR is "full". */
  issues: string[];
  /** Id of the text that explains it: a section, a detail block or `oddity-<id>`. */
  section: string;
};

export type GlossaryEntry = {
  id: string;
  term: string;
  definition: string;
  /** Id of the section or detail block that explains it in full. */
  section?: string;
};
