import { describe, expect, it } from "vitest";

import { displayedScore, methodologyFor } from "../methodology";
import { BRAZIL_ABR } from "../snapshot";

/** Births per 1,000 in the source file, ages 10 to 14 and 15 to 19. */
const SOURCE: Array<[year: number, younger: number, older: number]> = [
  [2000, 3.331563, 81.6259],
  [2001, 3.243692, 78.529457],
  [2012, 3.439131, 63.956131],
  [2013, 3.469155, 63.780449],
  [2021, 2.431262, 45.594105],
  [2022, 2.008116, 40.172913],
];

describe("Brazil adolescent births before and after the one-row rule", () => {
  const { years, before, after, bandBefore } = BRAZIL_ABR;
  const score = (value: number) => Math.round(displayedScore(methodologyFor("abr")!, value) * 10) / 10;

  it.each(SOURCE)("%i: both lines follow the scoring rule now in effect", (year, younger, older) => {
    const i = years.findIndex((y) => y === year);
    expect(after[i]).toBeCloseTo(score(older), 1);
    expect(before[i]).toBeCloseTo(score(bandBefore[i] === "15-19" ? older : younger), 1);
  });

  it("the lines agree in every year where the row was the same", () => {
    years.forEach((y, i) => {
      if (bandBefore[i] === "15-19") expect(before[i], String(y)).toBe(after[i]);
    });
  });
});
