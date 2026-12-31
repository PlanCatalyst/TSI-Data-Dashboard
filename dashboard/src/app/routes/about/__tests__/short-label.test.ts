import { describe, expect, it } from "vitest";

import { shortLabel } from "../visuals/data";

describe("shortLabel", () => {
  it("keeps a comma inside a number", () => {
    expect(shortLabel("Tuberculosis incidence per 100,000 population", 72)).toBe(
      "Tuberculosis incidence per 100,000 population",
    );
  });

  it("cuts at the first comma or bracket between words", () => {
    expect(shortLabel("Mortality rate, under five")).toBe("Mortality rate");
    expect(shortLabel("Renewable share (percent)")).toBe("Renewable share");
  });
});
