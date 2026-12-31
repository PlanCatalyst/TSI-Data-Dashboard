import { describe, expect, it } from "vitest";

import {
  CONFIDENCE,
  ISO3S,
  emptyRecord,
  forecastRecord,
  makeConfidenceMeta,
  makeConfidenceProjections,
  makeCountries,
  makeMeta,
  makeProjections,
} from "../../../test/fixtures/outlooks";
import {
  confidenceExample,
  confidenceReasons,
  largestRecentChange,
  legendConfidenceCounts,
  outlookConfidence,
  outlookLegendCounts,
} from "../projections";
import type { OutlookRecord } from "../types";

const p = makeConfidenceProjections().series;
const steady = (chance: number, extra: Partial<OutlookRecord> = {}): OutlookRecord => ({
  ...forecastRecord(50, [50, 50, 50], { better: 1 - chance, steady: chance, worse: 0 }, "steady"),
  confidence: "medium",
  confidenceReasons: ["low_chance"],
  ...extra,
});

describe("outlookConfidence", () => {
  it("reads the published level", () => {
    expect(outlookConfidence(p.KEN.u5mr)).toBe("medium");
    expect(outlookConfidence(p.UGA.u5mr)).toBe("low");
    expect(outlookConfidence(p.NGA.u5mr)).toBe("high");
  });

  it("is null for Uncertain, no forecast, no record and a payload without levels", () => {
    expect(outlookConfidence(p.ETH.u5mr)).toBeNull();
    expect(outlookConfidence(p.SSD.u5mr)).toBeNull();
    expect(outlookConfidence(emptyRecord("held_back"))).toBeNull();
    expect(outlookConfidence(null)).toBeNull();
    expect(outlookConfidence(makeProjections().series.KEN.u5mr)).toBeNull();
  });
});

describe("confidenceReasons", () => {
  const short = (r: OutlookRecord, rules = CONFIDENCE) => confidenceReasons(r, rules).map((x) => x.short);

  it("states each missed check in the published order, with numbers from meta", () => {
    expect(short(p.UGA.u5mr)).toEqual(["chance below 80%", "range over 10 points"]);
    expect(short(p.UGA.u5mr, { ...CONFIDENCE, minChance: 0.75, maxRange: 12 })).toEqual([
      "chance below 75%",
      "range over 12 points",
    ]);
    const all: OutlookRecord = {
      ...p.UGA.u5mr,
      confidenceReasons: ["low_chance", "small_gain", "wide_range", "recent_jump"],
    };
    expect(short(all)).toEqual([
      "chance below 80%",
      "under 5% better than no change",
      "range over 10 points",
      "recent jump larger than forecast",
    ]);
    expect(confidenceReasons(all, CONFIDENCE)[3].sentence).toBe(
      "In the last 10 years, the score moved more between two published years than it is forecast to move by 2027.",
    );
  });

  it("is empty for High and without a level or thresholds", () => {
    expect(short(p.NGA.u5mr)).toEqual([]);
    expect(short(p.ETH.u5mr)).toEqual([]);
    expect(confidenceReasons(p.UGA.u5mr, null)).toEqual([]);
    expect(confidenceReasons(null, CONFIDENCE)).toEqual([]);
  });

  it("names the threshold a Steady forecast is closest to: High from the Medium threshold up, else Medium", () => {
    expect(short(steady(0.85))).toEqual(["chance below 90%"]);
    expect(short(steady(0.8))).toEqual(["chance below 90%"]);
    expect(short(steady(0.7))).toEqual(["chance below 80%"]);
  });

  it("gives the chance to one decimal when the whole percent beside it equals the threshold", () => {
    expect(short(steady(0.8965))).toEqual(["chance 89.6%, below 90%"]);
    expect(short(steady(0.89996))).toEqual(["chance 89.9%, below 90%"]);
    expect(confidenceReasons(steady(0.8965), CONFIDENCE)[0].sentence).toBe("The chance of this label is 89.6%, below 90%.");
  });
});

describe("legendConfidenceCounts", () => {
  it("counts each level per direction, and adds up to the class counts", () => {
    const payload = makeConfidenceProjections();
    const levels = legendConfidenceCounts(payload, "u5mr", ISO3S);
    expect(levels).toEqual({
      improving: { high: 0, medium: 1, low: 0 },
      steady: { high: 0, medium: 0, low: 1 },
      worsening: { high: 1, medium: 0, low: 1 },
    });
    const classes = outlookLegendCounts(payload, "u5mr", ISO3S);
    for (const d of ["improving", "steady", "worsening"] as const) {
      expect(levels[d].high + levels[d].medium + levels[d].low).toBe(classes[d]);
    }
  });
});

describe("largestRecentChange", () => {
  const years = [2010, 2011, 2012, 2013, 2014, 2015];

  it("compares consecutive published scores and skips years without one", () => {
    expect(largestRecentChange([10, null, 14.26, 15, 13, null], years, 2014, 10)).toBe(4.3);
  });

  it("leaves out scores from before the period", () => {
    expect(largestRecentChange([0, 50, 51, 53, 53, 53], years, 2015, 4)).toBe(2);
    expect(largestRecentChange([0, 50, 51, 53, 53, 53], years, 2015, 5)).toBe(50);
  });

  it("is 0 with fewer than two scores", () => {
    expect(largestRecentChange([null, null, 5, null, null, null], years, 2012, 10)).toBe(0);
  });
});

describe("confidenceExample", () => {
  it("picks the Improving or Worsening forecast that misses the most checks", () => {
    const ex = confidenceExample(makeConfidenceProjections(), makeConfidenceMeta(), makeCountries());
    expect(ex?.country.iso3).toBe("UGA");
    expect(ex?.indicator.key).toBe("u5mr");
  });

  it("takes the first country by name when two miss the same number", () => {
    const payload = makeConfidenceProjections();
    Object.assign(payload.series.KEN.u5mr, { confidence: "low", confidenceReasons: ["low_chance", "wide_range"] });
    expect(confidenceExample(payload, makeConfidenceMeta(), makeCountries())?.country.iso3).toBe("KEN");
  });

  it("is null for a payload without confidence levels", () => {
    expect(confidenceExample(makeProjections(), makeMeta(), makeCountries())).toBeNull();
  });
});
