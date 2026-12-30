import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MetaPayload } from "../../../../data/contract/types";
import { makeCountries, makeDisabledMeta, makeMeta, makeTimeseries } from "../../../../test/fixtures/outlooks";
import { section as forecasting } from "../../../../content/about/s10-forecasting";
import { AboutSection } from "../AboutSection";
import { WikiProvider } from "../WikiContext";
import { forecastFacts } from "../facts";

const data = vi.hoisted(() => ({ meta: null as MetaPayload | null }));

vi.mock("../../../../state/dashboard-context", () => ({
  useDashboardData: () => ({
    meta: data.meta,
    countries: makeCountries(),
    timeseries: makeTimeseries(),
    reload: async () => {},
  }),
}));

function renderSection(meta: MetaPayload) {
  data.meta = meta;
  return render(
    <MemoryRouter>
      <WikiProvider anchor={undefined}>
        <AboutSection s={forecasting} />
      </WikiProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => window.localStorage.clear());

describe("forecastFacts", () => {
  it("formats every method number from meta.projections", () => {
    const f = forecastFacts(makeMeta());
    expect(f).toMatchObject({
      outlookYear: "2027",
      lastObservedYear: "2024",
      horizonYears: "3 years",
      maxHorizon: "4 years",
      bandLevel: "80%",
      materialChange: "2 points",
      likelyThreshold: "66%",
      hitRateLow: "75%",
      hitRateHigh: "85%",
      maxErrorVsNoChange: "10%",
      modelName: "ARIMA(1,1,0)",
      forecastPublished: "2",
      forecastIndicators: "3",
    });
  });

  it("is empty for every key when forecasts are off", () => {
    const f = forecastFacts(makeDisabledMeta());
    for (const v of Object.values(f)) expect(v).toBe("");
  });
});

describe("How we forecast, rendered", () => {
  it("is reachable at #forecasting and titled How we forecast", () => {
    const { container } = renderSection(makeMeta());
    expect(container.querySelector("section#forecasting")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "How we forecast" })).toBeInTheDocument();
  });

  it("shows the likely threshold from meta, and follows a change with no content edit", async () => {
    const first = renderSection(makeMeta());
    await screen.findByRole("table", { name: /forecast test results/i });
    expect(first.container.textContent).toContain("66%");
    first.unmount();

    const second = renderSection(makeMeta({ likelyThreshold: 0.7 }));
    await screen.findByRole("table", { name: /forecast test results/i });
    expect(second.container.textContent).toContain("70%");
    expect(second.container.textContent).not.toContain("66%");
  });

  it("renders one table row per entry in meta.projections.indicators", async () => {
    renderSection(makeMeta());
    const table = await screen.findByRole("table", { name: /forecast test results/i });
    const body = table.querySelector("tbody")!;
    expect(within(body as HTMLElement).getAllByRole("row")).toHaveLength(3);
    expect(within(body as HTMLElement).getByText("Maternal mortality ratio")).toBeInTheDocument();
    expect(within(body as HTMLElement).getByText(/Held back/)).toBeInTheDocument();

    const two = makeMeta();
    delete two.projections.indicators!.uhc;
    renderSection(two);
    const tables = await screen.findAllByRole("table", { name: /forecast test results/i });
    expect(within(tables[1].querySelector("tbody") as HTMLElement).getAllByRole("row")).toHaveLength(2);
  });

  it("explains the method without presenting numbers as published when forecasts are off", async () => {
    const { container } = renderSection(makeDisabledMeta());
    await screen.findByText(/Forecasts are not available in this release/);
    const text = container.textContent ?? "";
    expect(text).toMatch(/Forecasts are not in this release/);
    expect(text).not.toMatch(/\d+%/);
    expect(text).not.toContain("ARIMA(1,1,0)");
    expect(text).not.toMatch(/\{[a-zA-Z]+\}/);
    expect(screen.queryByRole("table", { name: /forecast test results/i })).toBeNull();
    // The label scale still names every label.
    for (const label of ["Improving", "Steady", "Worsening", "Uncertain"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it("drops detail sentences that quote a setting when forecasts are off", () => {
    const { container } = renderSection(makeDisabledMeta());
    fireEvent.click(screen.getByRole("button", { name: /the detail/i }));
    const detail = container.querySelector(".wiki-detail")!;
    expect(detail.textContent).toMatch(/held back/i);
    expect(detail.textContent).not.toMatch(/\d/);
  });

  it("label scale shows the material change and threshold from meta", async () => {
    renderSection(makeMeta({ materialChange: 3 }));
    const scale = await screen.findByRole("list", { name: /outlook labels/i });
    expect(scale.textContent).toContain("3 points");
    expect(scale.textContent).toContain("66%");
  });

  it("explainer: moving the momentum changes the forecast, and calibration widens the band", async () => {
    renderSection(makeMeta());
    const slider = await screen.findByRole("slider", { name: /momentum/i });
    const readout = screen.getByTestId("fc-readout");
    const before = readout.textContent;
    fireEvent.change(slider, { target: { value: "0.9" } });
    expect(readout.textContent).not.toBe(before);

    const width = () => Number(screen.getByTestId("fc-readout").getAttribute("data-band-width"));
    const calibrated = width();
    fireEvent.click(screen.getByRole("radio", { name: /as the model gives it/i }));
    expect(width()).toBeLessThan(calibrated);
    expect(screen.getAllByText(/illustrative/i).length).toBeGreaterThan(0);
  });
});
