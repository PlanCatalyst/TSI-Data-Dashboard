import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HELD_BACK_COPY, UX_UNAVAILABLE_COPY } from "../../../data/contract/projections";
import type { MetaPayload } from "../../../data/contract/types";
import { renderWithOutlooks, resetHarness, stubFetch } from "../../../app/routes/__tests__/MapHarness";
import { makeCountries, makeDisabledMeta, makeMeta, makeTimeseries } from "../../../test/fixtures/outlooks";
import { MapDetailPanel } from "../MapDetailPanel";

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

function renderPanel(iso3: string, focusIndicator: string | null, meta: MetaPayload = makeMeta()) {
  const country = makeCountries().find((c) => c.iso3 === iso3)!;
  return renderWithOutlooks(
    <MapDetailPanel
      country={country}
      meta={meta}
      timeseries={makeTimeseries()}
      regionLabel={{}}
      focusIndicator={focusIndicator}
    />,
    meta,
  );
}

function chart(key: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-indicator="${key}"]`);
  if (!el) throw new Error(`no chart for ${key}`);
  return el;
}

async function outlooksLoaded() {
  await screen.findByLabelText(/Improving: 71%/);
}

describe("Country panel outlooks", () => {
  it("shows history only and the not-forecast line with an About link for a held-back indicator", async () => {
    stubFetch("ok");
    renderPanel("KEN", "mmr");
    await outlooksLoaded();

    const held = chart("mmr");
    expect(within(held).getByRole("img", { name: /Maternal mortality ratio: observed data$/ })).toBeInTheDocument();
    expect(held.querySelector(".outlook-band")).toBeNull();
    expect(held.querySelector(".outlook-median")).toBeNull();
    expect(within(held).getByText(new RegExp(HELD_BACK_COPY))).toBeInTheDocument();
    expect(within(held).getByRole("link", { name: "How we test forecasts" })).toHaveAttribute("href", "/about/forecasting");

    // The published indicator in the same sub-domain draws its band, median and chip.
    const published = chart("u5mr");
    expect(published.querySelector(".outlook-band")).not.toBeNull();
    expect(published.querySelector(".outlook-median")).not.toBeNull();
    expect(within(published).getByLabelText(/Improving: 71%/)).toBeInTheDocument();
    expect(within(published).getByText("80% range in 2027: 61.3 to 65.3.", { exact: false })).toBeInTheDocument();
  });

  it("draws no band on the pillar trend chart", async () => {
    stubFetch("ok");
    renderPanel("KEN", "u5mr");
    await outlooksLoaded();

    const trend = screen.getByRole("region", { name: "Trend" });
    expect(trend.querySelector("polygon")).toBeNull();
    expect(trend.querySelector("polyline[stroke-dasharray]")).toBeNull();
    expect(within(trend).queryByText(/Projected/)).toBeNull();
  });

  it("shows the shared unavailable line for a series that failed a gate", async () => {
    stubFetch("ok");
    renderPanel("KEN", "uhc");
    await waitFor(() => expect(within(chart("uhc")).getByText(UX_UNAVAILABLE_COPY, { exact: false })).toBeInTheDocument());
    expect(chart("uhc").querySelector(".outlook-band")).toBeNull();
  });

  it("states the band level from meta in the explainer and links to the About section", async () => {
    stubFetch("ok");
    renderPanel("KEN", null, makeMeta({ bandLevel: 0.9 }));
    const trend = screen.getByRole("region", { name: "Trend" });
    const explainer = within(trend).getByText(/90%/);
    expect(explainer.textContent).not.toMatch(/95%|eligible World Bank/);
    expect(within(explainer).getByRole("link", { name: "How we forecast" })).toHaveAttribute(
      "href",
      "/about/forecasting",
    );
  });

  it("asks for outlooks when it opens and keeps working with history only when the fetch fails", async () => {
    const { state, projectionCalls } = stubFetch("fail");
    renderPanel("KEN", "u5mr");
    const alert = await screen.findByRole("alert");
    expect(projectionCalls()).toBe(1);

    expect(screen.getByRole("region", { name: "Pillar scores" })).toBeInTheDocument();
    expect(within(chart("u5mr")).getByRole("img", { name: /observed data/ })).toBeInTheDocument();
    expect(chart("u5mr").querySelector(".outlook-band")).toBeNull();
    expect(within(chart("mmr")).getByText(new RegExp(HELD_BACK_COPY))).toBeInTheDocument();

    state.projections = "ok";
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await outlooksLoaded();
    expect(chart("u5mr").querySelector(".outlook-band")).not.toBeNull();
  });

  it("shows no outlook parts and fetches nothing when forecasts are off for the release", () => {
    const { projectionCalls } = stubFetch("ok");
    renderPanel("KEN", "u5mr", makeDisabledMeta());
    expect(projectionCalls()).toBe(0);
    expect(chart("u5mr").querySelector(".outlook-band")).toBeNull();
    expect(within(chart("mmr")).queryByText(new RegExp(HELD_BACK_COPY))).toBeNull();
    expect(screen.queryByText(/How we forecast/)).toBeNull();
  });
});
