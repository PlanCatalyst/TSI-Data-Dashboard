import { describe, expect, it } from "vitest";

import { makeCountries, makeMeta } from "../../../test/fixtures/outlooks";
import { pillarScoreContext } from "../score-context";
import type { MetaPayload, TimeseriesPayload } from "../types";

const none = [null, null, null, null, null];
const base = makeCountries()[0];
const blank = { ...base, scores: { ...base.scores, health: null } };
const series = (values: Record<string, Array<number | null>>): TimeseriesPayload => ({ [base.iso3]: values });

/** The macro index in small: u5mr stands for the index, uhc and mmr for its parts. */
function metaWithParts(): MetaPayload {
  const meta = makeMeta();
  return { ...meta, indicators: meta.indicators.map((i) => (i.key === "u5mr" ? i : { ...i, aggregate: false })) };
}

describe("pillarScoreContext with indicators that do not count toward the score", () => {
  it("gives no score when they are the only ones with data", () => {
    const parts = series({ uhc: [80, 81, 82, 83, 84], mmr: [70, 71, 72, 73, 74], u5mr: none });
    expect(pillarScoreContext(blank, "health", parts, metaWithParts())).toMatchObject({
      value: null,
      coverage: null,
      estimated: false,
    });
  });

  it("leaves them out of an estimate and of its coverage", () => {
    const all = series({ uhc: [80, 81, 82, 83, 84], mmr: none, u5mr: [40, null, null, null, null] });
    expect(pillarScoreContext(blank, "health", all, metaWithParts())).toMatchObject({
      value: 40,
      estimated: true,
      coverage: { indicatorsWithData: 1, indicatorsTotal: 1, subdomainsWithData: 1, subdomainsTotal: 1 },
    });
  });

  it("leaves them out of the coverage and the year of a published score", () => {
    const published = { ...base, scores: { ...base.scores, health: 40 } };
    const later = series({ uhc: [80, 81, 82, 83, 84], mmr: none, u5mr: [39, 40, null, null, null] });
    expect(pillarScoreContext(published, "health", later, metaWithParts())).toMatchObject({
      value: 40,
      coverage: { indicatorsWithData: 1, indicatorsTotal: 1, year: 2021 },
    });
  });
});

describe("pillarScoreContext with indicators that count", () => {
  it("still estimates a pillar whose values come from different years", () => {
    const spread = series({ uhc: [60, null, null, null, null], mmr: [null, null, 50, null, null], u5mr: none });
    expect(pillarScoreContext(blank, "health", spread, makeMeta())).toMatchObject({
      value: 55,
      source: "all-years",
      estimated: true,
      coverage: { indicatorsWithData: 2, indicatorsTotal: 3, year: null },
    });
  });
});
