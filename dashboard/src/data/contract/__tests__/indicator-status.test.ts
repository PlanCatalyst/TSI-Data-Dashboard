import { describe, expect, it } from "vitest";

import { makeCountries, makeMeta } from "../../../test/fixtures/outlooks";
import { pillarScoreContext } from "../score-context";
import { indicatorStatusOf } from "../selectors";
import type { CountryPayload, IndicatorStatus } from "../types";

const outOfScope: IndicatorStatus = { status: "out_of_scope", missingComponents: [] };

describe("indicatorStatusOf", () => {
  const country = { indicatorStatus: { mspi: outOfScope } } as Pick<CountryPayload, "indicatorStatus">;

  it("gives the two debt parts of the macro index the status of the index", () => {
    expect(indicatorStatusOf(country, "mspi")).toBe(outOfScope);
    expect(indicatorStatusOf(country, "mspi_debt")).toBe(outOfScope);
    expect(indicatorStatusOf(country, "mspi_conc")).toBe(outOfScope);
  });

  it("gives no status to parts that do not need debt data, or to other indicators", () => {
    expect(indicatorStatusOf(country, "mspi_inc")).toBeNull();
    expect(indicatorStatusOf(country, "mspi_frag")).toBeNull();
    expect(indicatorStatusOf(country, "tb")).toBeNull();
    expect(indicatorStatusOf({}, "mspi_debt")).toBeNull();
  });
});

describe("pillarScoreContext", () => {
  const meta = makeMeta();
  const [country] = makeCountries();
  const indicator = meta.indicators[0];
  const blank = { ...country, scores: { ...country.scores, [indicator.pillar]: null } };

  it("says when a blank pillar holds an indicator with a status", () => {
    const status = { ...blank, indicatorStatus: { [indicator.key]: outOfScope } };
    expect(pillarScoreContext(status, indicator.pillar, {}, meta)).toMatchObject({ value: null, hasStatus: true });
    expect(pillarScoreContext(blank, indicator.pillar, {}, meta)).toMatchObject({ value: null, hasStatus: false });
  });
});
