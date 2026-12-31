import { describe, expect, it } from "vitest";

import { METHODOLOGY, displayedScore, methodologyFor, needScore } from "../methodology";
import { TB_RECORD } from "../snapshot";
import { STAGES } from "../s03-source-to-screen";

/** Source values and the score published for them in the 2026-11-03 release. Aid is a % of national income. */
const PUBLISHED: Array<[key: string, what: string, value: number, score: number]> = [
  ["tb", "Brazil 2024, worse than the benchmark", 49.0, 61.2],
  ["tb", "Yemen 2023, better than the benchmark", 38.0, 76.2],
  ["u5mr", "India 2024", 26.5799003, 70.5],
  ["u5mr", "Viet Nam 2024", 17.27296999, 83.1],
  ["maln", "Brazil 2024", 10.9, 17.2],
  ["ndgain", "Nigeria 2024", 0.489551018255141, 70.5],
  ["ndgain", "South Africa 2024", 0.436239815065598, 78.0],
  ["water", "Nigeria 2024", 29.90459824, 29.0],
  ["water", "Uzbekistan 2024", 81.92950439, 83.3],
  ["elec", "Nigeria 2023", 61.2, 18.9],
  ["agoda", "Kenya 2023", 0.4390671240340332, 16.5],
  ["agoda", "Vanuatu 2020", 2.674939489, 76.2],
  ["renew", "Kenya 2020", 69.32, 89.3],
  ["popdens", "Brazil 2024", 25.3643242396035, 75.0],
  ["popdens", "Bangladesh 2024", 1333.35149419989, 0.0],
];

describe("displayedScore", () => {
  it.each(PUBLISHED)("%s, %s: matches the published score", (key, _what, value, score) => {
    expect(Math.abs(displayedScore(methodologyFor(key)!, value) - score)).toBeLessThanOrEqual(0.051);
  });

  const benchmarked = METHODOLOGY.filter((m) => ["ratio", "gap", "goal"].includes(m.family));

  it.each(benchmarked.map((m) => [m.key, m] as const))("%s: 75 at the benchmark, 100 at the best value on record", (_k, m) => {
    expect(displayedScore(m, m.benchmark!)).toBeCloseTo(75, 5);
    expect(m.best).toBeDefined();
    expect(displayedScore(m, m.best!)).toBeCloseTo(100, 5);
  });
});

describe("The worked example record", () => {
  it("carries the need and the score the live rule gives", () => {
    const row = methodologyFor(TB_RECORD.indicator)!;
    expect(TB_RECORD.need).toBe(needScore(row, TB_RECORD.value));
    expect(TB_RECORD.published).toBe(61.2);
    const text = STAGES.map((s) => s.record).join(" ");
    expect(text).toContain(String(TB_RECORD.need));
    expect(text).toContain(String(TB_RECORD.published));
    expect(text).not.toMatch(/18\.4|81\.6/);
  });
});
