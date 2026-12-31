import { describe, expect, it } from "vitest";

import { DECISIONS, GLOSSARY, SECTIONS, resolveAnchor } from "..";
import { WHY_LINKS } from "../links";
import { METHODOLOGY } from "../methodology";
import { ODDITIES } from "../oddities";
import { topScoreNote } from "../../data-notes";

/** Everything the About page can open: sections, detail blocks, oddity cards and decisions. */
const resolves = (id: string) => resolveAnchor(id) !== null;

describe("About link targets", () => {
  it.each(Object.entries(WHY_LINKS))("dashboard link %s points to %s, which exists", (_name, id) => {
    expect(resolves(id)).toBe(true);
  });

  it("every glossary term, decision and oddity card links to something that exists", () => {
    for (const g of GLOSSARY) if (g.section) expect(resolves(g.section), `glossary ${g.id}`).toBe(true);
    for (const d of DECISIONS) expect(resolves(d.section), `decision ${d.id}`).toBe(true);
    for (const o of ODDITIES) expect(resolves(o.section), `oddity ${o.id}`).toBe(true);
  });

  it("every cross reference in the prose links to something that exists", () => {
    for (const s of SECTIONS) {
      const text = [...s.answer, ...(s.answerWhenOff ?? []), ...s.detail.flatMap((b) => b.body)].join(" ");
      for (const m of text.matchAll(/\(\(([a-z0-9-]+)\|/g)) expect(resolves(m[1]), `${s.id}: ${m[1]}`).toBe(true);
    }
  });

  it("no oddity card links back to the top of its own gallery", () => {
    for (const o of ODDITIES) expect(o.section, o.id).not.toBe("odd-charts");
  });

  it("no decision links to itself", () => {
    for (const d of DECISIONS) expect(d.section).not.toBe(`decision-${d.id}`);
  });

  it("names the section that holds a card or a decision", () => {
    expect(resolveAnchor("oddity-regional-gaps")).toMatchObject({ section: { id: "odd-charts" }, targetId: "oddity-regional-gaps" });
    expect(resolveAnchor("decision-regional-gaps")).toMatchObject({ section: { id: "decisions" }, targetId: "decision-regional-gaps" });
    expect(resolveAnchor("oddity-nothing")).toBeNull();
    expect(resolveAnchor("decision-nothing")).toBeNull();
  });

  it("the note on a score of 100 links to text about that indicator's own scoring rule", () => {
    const targets = Object.fromEntries(METHODOLOGY.map((m) => [m.key, topScoreNote(m.key)?.to]));
    expect(targets).toMatchObject({
      tb: "the-soft-floor",
      water: "the-soft-floor",
      agoda: "the-soft-floor",
      renew: "family-relative",
      popdens: "family-bands",
      mspi_debt: "family-index",
    });
    for (const [key, to] of Object.entries(targets)) expect(resolves(to!), key).toBe(true);
    expect(topScoreNote("not-an-indicator")).toBeNull();
  });
});

describe("Texts about the scoring rule", () => {
  const all = [
    ...SECTIONS.flatMap((s) => [...s.answer, ...s.detail.flatMap((b) => b.body)]),
    ...GLOSSARY.map((g) => g.definition),
    ...ODDITIES.flatMap((o) => [o.symptom, o.cause]),
  ];

  it("no longer say that every country past the benchmark scores 100", () => {
    for (const t of all) {
      expect(t).not.toMatch(/capped at 100|at or better than the benchmark scores 100|A country at the benchmark scores 100/);
      expect(t).not.toMatch(/score is 100 in every year|gets the same top score|is clamped to the same top score|we are considering/);
    }
  });

  it("keep the number of formulas and indicators in step with the methodology", () => {
    for (const t of all) expect(t).not.toMatch(/five formulas|dashboard has 28/);
  });
});
