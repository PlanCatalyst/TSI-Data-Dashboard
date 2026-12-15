import { describe, expect, it } from "vitest";

import {
  UX_UNAVAILABLE_COPY,
  compareExpectedChange,
  defaultOutlookIndicator,
  expectedChange,
  getOutlook,
  indicatorOutlookStatus,
  leadingChance,
  outlookClass,
  outlookLegendCounts,
  projectionsMatchMeta,
} from "../projections";
import { ISO3S, RUN_ID, makeDisabledMeta, makeMeta, makeProjections } from "../../../test/fixtures/outlooks";

const payload = makeProjections();

describe("getOutlook", () => {
  it("returns the record for a country and indicator", () => {
    expect(getOutlook(payload, "KEN", "u5mr")?.outlook).toBe("improving");
  });
  it("returns null for an unknown country, indicator or missing payload", () => {
    expect(getOutlook(payload, "XXX", "u5mr")).toBeNull();
    expect(getOutlook(payload, "KEN", "nope")).toBeNull();
    expect(getOutlook(null, "KEN", "u5mr")).toBeNull();
  });
});

describe("leadingChance", () => {
  it("uses the labelled outcome's chance for a labelled outlook", () => {
    expect(leadingChance(getOutlook(payload, "KEN", "u5mr"))).toEqual({ outcome: "better", chance: 0.7135 });
    expect(leadingChance(getOutlook(payload, "TZA", "u5mr"))).toEqual({ outcome: "steady", chance: 0.7 });
    expect(leadingChance(getOutlook(payload, "UGA", "u5mr"))).toEqual({ outcome: "worse", chance: 0.74 });
  });
  it("uses the largest chance for an Uncertain outlook", () => {
    expect(leadingChance(getOutlook(payload, "ETH", "u5mr"))).toEqual({ outcome: "better", chance: 0.48 });
  });
  it("is null when there is no forecast", () => {
    expect(leadingChance(getOutlook(payload, "SSD", "u5mr"))).toBeNull();
    expect(leadingChance(getOutlook(payload, "KEN", "mmr"))).toBeNull();
    expect(leadingChance(null)).toBeNull();
  });
});

describe("expectedChange", () => {
  it("is the outlook-year median minus the latest score, to 1 decimal", () => {
    expect(expectedChange(getOutlook(payload, "KEN", "u5mr"))).toBe(2.1);
    expect(expectedChange(getOutlook(payload, "UGA", "u5mr"))).toBe(-3.5);
    expect(expectedChange(getOutlook(payload, "NGA", "u5mr"))).toBe(-8);
  });
  it("is null when there is no forecast", () => {
    expect(expectedChange(getOutlook(payload, "SSD", "u5mr"))).toBeNull();
    expect(expectedChange(getOutlook(payload, "KEN", "mmr"))).toBeNull();
  });
});

describe("compareExpectedChange", () => {
  const rows = ISO3S.map((iso3) => ({ iso3, change: expectedChange(getOutlook(payload, iso3, "u5mr")) }));
  it("ascending lists the largest declines first and no-forecast rows last", () => {
    const sorted = [...rows].sort((a, b) => compareExpectedChange(a.change, b.change, "asc")).map((r) => r.iso3);
    expect(sorted).toEqual(["NGA", "UGA", "TZA", "ETH", "KEN", "SSD"]);
  });
  it("descending lists the largest gains first and no-forecast rows last", () => {
    const sorted = [...rows].sort((a, b) => compareExpectedChange(a.change, b.change, "desc")).map((r) => r.iso3);
    expect(sorted).toEqual(["KEN", "ETH", "TZA", "UGA", "NGA", "SSD"]);
  });
});

describe("outlookClass", () => {
  it("maps forecast records to their label and everything else to none", () => {
    expect(outlookClass(getOutlook(payload, "KEN", "u5mr"))).toBe("improving");
    expect(outlookClass(getOutlook(payload, "ETH", "u5mr"))).toBe("uncertain");
    expect(outlookClass(getOutlook(payload, "SSD", "u5mr"))).toBe("none");
    expect(outlookClass(getOutlook(payload, "KEN", "mmr"))).toBe("none");
    expect(outlookClass(null)).toBe("none");
  });
});

describe("outlookLegendCounts", () => {
  it("counts every drawn country once, so the counts add up to the countries drawn", () => {
    const drawn = [...ISO3S, "FRA"]; // FRA is drawn on the map but absent from the payload
    const counts = outlookLegendCounts(payload, "u5mr", drawn);
    expect(counts).toEqual({ improving: 1, steady: 1, worsening: 2, uncertain: 1, none: 2 });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(drawn.length);
  });
  it("puts every country in none for a held-back indicator", () => {
    expect(outlookLegendCounts(payload, "mmr", [...ISO3S]).none).toBe(ISO3S.length);
  });
});

describe("indicatorOutlookStatus", () => {
  it("reads forecast and held_back from meta", () => {
    const meta = makeMeta();
    expect(indicatorOutlookStatus(meta, "u5mr")).toBe("forecast");
    expect(indicatorOutlookStatus(meta, "mmr")).toBe("held_back");
  });
  it("is disabled when projections are off or the meta predates outlooks", () => {
    expect(indicatorOutlookStatus(makeDisabledMeta(), "u5mr")).toBe("disabled");
    const old = makeMeta();
    old.projections = { enabled: false, firstProjectedYear: null, note: "Projection band coming soon." };
    expect(indicatorOutlookStatus(old, "u5mr")).toBe("disabled");
  });
});

describe("defaultOutlookIndicator", () => {
  it("uses the session pick when it is a known indicator", () => {
    expect(defaultOutlookIndicator(makeMeta(), "u5mr")).toBe("u5mr");
  });
  it("falls back to the first indicator in display order", () => {
    expect(defaultOutlookIndicator(makeMeta(), null)).toBe("uhc");
    expect(defaultOutlookIndicator(makeMeta(), "gone")).toBe("uhc");
  });
});

describe("projectionsMatchMeta", () => {
  it("accepts a payload from the same run and rejects one from another run", () => {
    expect(projectionsMatchMeta(makeMeta(), payload)).toBe(true);
    expect(projectionsMatchMeta(makeMeta(), { ...payload, pipelineRunId: "other" })).toBe(false);
    expect(RUN_ID).toBe(payload.pipelineRunId);
  });
});

describe("copy", () => {
  it("keeps the one shared unavailable string from the contract", () => {
    expect(UX_UNAVAILABLE_COPY).toBe("Forecast unavailable due to insufficient information.");
  });
});
