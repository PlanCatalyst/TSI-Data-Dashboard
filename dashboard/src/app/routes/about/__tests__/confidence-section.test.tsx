import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MetaPayload } from "../../../../data/contract/types";
import { section as forecasting } from "../../../../content/about/s10-forecasting";
import { CONFIDENCE, makeConfidenceMeta, makeConfidenceProjections, makeMeta } from "../../../../test/fixtures/outlooks";
import { renderWithOutlooks, resetHarness, stubFetch } from "../../__tests__/MapHarness";
import { AboutSection } from "../AboutSection";
import { WikiProvider } from "../WikiContext";
import { forecastFacts } from "../facts";
import { indicatorLabel } from "../visuals/data";

vi.mock("../../../../state/dashboard-context", async () => {
  const h = await import("../../__tests__/MapHarness");
  return { useDashboardData: () => h.dashboard.current };
});

beforeEach(() => {
  resetHarness();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const renderSection = (meta: MetaPayload, anchor?: string) =>
  renderWithOutlooks(
    <WikiProvider anchor={anchor}>
      <AboutSection s={forecasting} />
    </WikiProvider>,
    meta,
  );

const bodyRows = (table: HTMLElement) =>
  Array.from(table.querySelectorAll("tbody tr")).map((tr) => Array.from(tr.children).map((c) => c.textContent));

describe("Confidence facts", () => {
  it("come from meta.projections.confidence", () => {
    expect(forecastFacts(makeConfidenceMeta())).toMatchObject({
      confidenceMinChance: "80%",
      confidenceSteadyChance: "90%",
      confidenceMinGain: "5%",
      confidenceMaxRange: "10 points",
      confidenceRecentYears: "10 years",
      confidenceYearsBefore: "3, 6 and 9 years",
      confidenceHighShare: "96%",
      confidenceMediumShare: "82%",
      confidenceLowShare: "68%",
    });
  });

  it("are empty for a release without confidence levels, and the other facts are not", () => {
    const f = forecastFacts(makeMeta());
    expect(f.confidenceMinChance).toBe("");
    expect(f.confidenceHighShare).toBe("");
    expect(f.bandLevel).toBe("80%");
  });

  it("have no share for a level without tests", () => {
    const cameTrue = {
      ...CONFIDENCE.cameTrue,
      all: { ...CONFIDENCE.cameTrue.all, low: { share: null, checks: 0 } },
    };
    expect(forecastFacts(makeConfidenceMeta({ confidence: { ...CONFIDENCE, cameTrue } })).confidenceLowShare).toBe("");
  });
});

describe("How confidence is rated, rendered", () => {
  it("lists the checks with the thresholds of the release", async () => {
    stubFetch("ok", makeConfidenceProjections());
    renderSection(makeConfidenceMeta({ confidence: { ...CONFIDENCE, minChance: 0.85, maxRange: 12 } }));
    const table = await screen.findByRole("table", { name: "Checks behind each confidence level" });
    expect(bodyRows(table).slice(0, 4)).toEqual([
      ["Chance of the label", "85% or more", "90% or more"],
      ["Error in tests on past years", "at least 5% smaller than a forecast of no change", "not checked"],
      ["Range in 2027", "12 points or less", "12 points or less"],
      ["Largest change between two scores in the last 10 years", "no larger than the forecast change", "not checked"],
    ]);
  });

  it("shows how often each level came true", async () => {
    stubFetch("ok", makeConfidenceProjections());
    renderSection(makeConfidenceMeta());
    const table = await screen.findByRole("table", { name: "How often each level came true" });
    expect(bodyRows(table)).toEqual([
      ["High", "96% of 4,700", "92% of 500", "97% of 4,200"],
      ["Medium", "82% of 950", "81% of 280", "83% of 670"],
      ["Low", "68% of 1,100", "63% of 170", "69% of 930"],
    ]);
  });

  it("works one example through from the published data", async () => {
    stubFetch("ok", makeConfidenceProjections());
    renderSection(makeConfidenceMeta());
    const table = await screen.findByRole("table", { name: /^Example: UGA, Under-five mortality rate/ });
    expect(bodyRows(table)).toEqual([
      ["Chance of the label", "74%", "Missed"],
      ["Error in tests on past years", "6% lower", "Passed"],
      ["Range in 2027", "14 points", "Missed"],
      ["Largest change between two scores in the last 10 years", "1 point, forecast change 3.5 points", "Passed"],
    ]);
    expect(screen.getByText(/misses 2 of 4 checks/)).toHaveTextContent("Low");
  });

  it("offers a retry when the forecasts for the example do not load, and keeps the tables", async () => {
    stubFetch("fail");
    renderSection(makeConfidenceMeta());
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "How often each level came true" })).toBeInTheDocument();
  });

  it("is left out for a release without confidence levels, which loads no forecasts here", async () => {
    const { projectionCalls } = stubFetch("ok");
    renderSection(makeMeta(), "forecast-confidence");
    await screen.findByRole("table", { name: /forecast test results/i });
    expect(screen.queryByRole("table", { name: /confidence level|came true/ })).toBeNull();
    expect(projectionCalls()).toBe(0);
    const block = document.getElementById("forecast-confidence")!;
    expect(block.querySelectorAll("p").length).toBeGreaterThan(0);
    expect(block.textContent).not.toMatch(/\d|\{/);
  });

  it("names the range test in the results table", async () => {
    stubFetch("ok");
    const meta = makeMeta();
    meta.projections.indicators!.mmr.failedTest = "range_narrows";
    renderSection(meta);
    await waitFor(() => expect(screen.getByText("Held back: range test")).toBeInTheDocument());
  });
});

describe("Indicator names on About", () => {
  it("are the published names, with no correction kept by hand", () => {
    const meta = makeMeta();
    const published = "Published sanitation name";
    meta.indicators = [{ ...meta.indicators[0], key: "sanit", label: published }];
    expect(indicatorLabel(meta, "sanit")).toBe(published);
  });
});
