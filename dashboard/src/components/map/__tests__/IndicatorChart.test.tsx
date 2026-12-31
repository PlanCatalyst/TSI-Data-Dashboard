import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { forecastWindow, scoreDomain } from "../IndicatorChart";
import { IndicatorChart } from "../IndicatorChart";

describe("forecastWindow", () => {
  it("runs from 2 years before the latest score to the outlook year", () => {
    expect(forecastWindow(2024, 2027)).toEqual([2022, 2023, 2024, 2025, 2026, 2027]);
    expect(forecastWindow(2023, 2027)[0]).toBe(2021);
  });
});

describe("scoreDomain", () => {
  it("spans at least 10 points so a small change does not look large", () => {
    const [lo, hi] = scoreDomain([91.8, 92.1]);
    expect(hi - lo).toBeGreaterThanOrEqual(10);
    expect(lo).toBeLessThan(91.8);
    expect(hi).toBeGreaterThan(92.1);
  });

  it("stays inside 0 to 100 at both ends of the scale", () => {
    expect(scoreDomain([100, 100])).toEqual([90, 100]);
    expect(scoreDomain([0, 0.5])).toEqual([0, 10]);
    expect(scoreDomain([1, 99])).toEqual([0, 100]);
  });
});

describe("IndicatorChart", () => {
  const years = [2020, 2021, 2022, 2023, 2024];
  const band = [
    { year: 2024, value: 60, lo: 60, hi: 60 },
    { year: 2025, value: 61, lo: 59, hi: 63 },
    { year: 2026, value: 62, lo: 59, hi: 65 },
    { year: 2027, value: 63, lo: 59, hi: 67 },
  ];

  it("names the observed and forecast parts and labels the forecast score", () => {
    const { container, getByText } = render(
      <IndicatorChart label="x" color="red" years={years} series={[56, 57, 58, 59, 60]} band={band} chartYears={forecastWindow(2024, 2027)} />,
    );
    expect(getByText("Observed")).toBeInTheDocument();
    expect(getByText("Forecast")).toBeInTheDocument();
    expect(container.querySelector(".outlook-end-label")?.textContent).toBe("63");
    // 2022, 2023 and 2024 only: 2020 and 2021 are outside the window.
    expect(container.querySelectorAll("circle.observed")).toHaveLength(3);
  });

  it("draws history alone without a band", () => {
    const { container, queryByText } = render(
      <IndicatorChart label="x" color="red" years={years} series={[56, null, 58, 59, 60]} band={[]} chartYears={years} />,
    );
    expect(container.querySelector(".outlook-band")).toBeNull();
    expect(queryByText("Forecast")).toBeNull();
    expect(container.querySelectorAll("circle.observed")).toHaveLength(4);
  });
});
