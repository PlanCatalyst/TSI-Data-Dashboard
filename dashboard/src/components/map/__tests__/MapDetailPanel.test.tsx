import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HELD_BACK_COPY, UX_UNAVAILABLE_COPY } from "../../../data/contract/projections";
import type { MetaPayload } from "../../../data/contract/types";
import { renderWithOutlooks, resetHarness, stubFetch } from "../../../app/routes/__tests__/MapHarness";
import { makeCountries, makeDisabledMeta, makeMeta, makeTimeseries } from "../../../test/fixtures/outlooks";
import { MapDetailPanel } from "../MapDetailPanel";

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

function renderPanel(iso3: string, outlookIndicator: string | null, meta: MetaPayload = makeMeta()) {
  const country = makeCountries().find((c) => c.iso3 === iso3)!;
  return renderWithOutlooks(
    <MapDetailPanel
      country={country}
      meta={meta}
      timeseries={makeTimeseries()}
      regionLabel={{}}
      outlookIndicator={outlookIndicator}
    />,
    meta,
  );
}

function chart(key: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-indicator="${key}"]`);
  if (!el) throw new Error(`no chart for ${key}`);
  return el;
}

/** Opens every pillar and sub-domain in the breakdown. */
function openBreakdown() {
  const section = screen.getByRole("region", { name: "Sub-domain breakdown" });
  for (let pass = 0; pass < 2; pass++) {
    section.querySelectorAll<HTMLElement>('.disc-btn[aria-expanded="false"]').forEach((b) => fireEvent.click(b));
  }
}

/** Opens an indicator's info pop-over and returns it. */
function openDetails(key: string): HTMLElement {
  fireEvent.click(within(chart(key)).getByRole("button", { name: /^Details for/ }));
  return screen.getByRole("dialog");
}

async function outlooksLoaded() {
  await waitFor(() => expect(screen.getAllByLabelText(/Improving: 71%/).length).toBeGreaterThan(0));
}

describe("Country panel outlooks", () => {
  it("shows history only and a Not forecast tag for a held-back indicator, with the reason and an About link in its details", async () => {
    stubFetch("ok");
    renderPanel("KEN", "u5mr");
    openBreakdown();
    await outlooksLoaded();

    const held = chart("mmr");
    expect(within(held).getByRole("img", { name: /Maternal mortality ratio: observed data$/ })).toBeInTheDocument();
    expect(held.querySelector(".outlook-band")).toBeNull();
    expect(held.querySelector(".outlook-median")).toBeNull();
    expect(within(held).getByText("Not forecast")).toBeInTheDocument();
    const details = openDetails("mmr");
    expect(within(details).getByText(new RegExp(HELD_BACK_COPY))).toBeInTheDocument();
    expect(within(details).getByRole("link", { name: "How we test forecasts" })).toHaveAttribute("href", "/about/forecast-test");

    // The published indicator in the same sub-domain draws its band, median and chip.
    const published = chart("u5mr");
    expect(published.querySelector(".outlook-band")).not.toBeNull();
    expect(published.querySelector(".outlook-median")).not.toBeNull();
    expect(within(published).getByLabelText(/Improving: 71%/)).toBeInTheDocument();
  });

  it("labels the card as a forecast and keeps the numbers behind the info button", async () => {
    stubFetch("ok");
    renderPanel("KEN", "u5mr");
    await outlooksLoaded();

    const card = chart("u5mr");
    expect(within(card).getByText("Forecast to 2027")).toBeInTheDocument();
    expect(within(card).getByText("as of 2024")).toBeInTheDocument();
    expect(card.textContent).not.toMatch(/71%|61\.3|since 2020|Test unit/);

    const details = openDetails("u5mr");
    expect(within(details).getByText("The 2027 score is likely to be at least 2 points higher than in 2024.")).toBeInTheDocument();
    const row = (term: string) => within(details).getByText(term).nextElementSibling?.textContent;
    expect(row("Forecast for 2027")).toBe("63.3");
    expect(row("80% range in 2027")).toBe("61.3 to 65.3");
    expect(row("Chance of a higher score")).toBe("71%");
    expect(row("Change since 2020")).toBe("+4");
    expect(within(details).getByRole("img", { name: /all years/ })).toBeInTheDocument();
    expect(within(details).getByRole("link", { name: "How we forecast" })).toHaveAttribute("href", "/about/forecasting");
  });

  it("zooms the card chart to the forecast and shows every year in the details", async () => {
    stubFetch("ok");
    renderPanel("KEN", "u5mr");
    await outlooksLoaded();
    expect(chart("u5mr").querySelectorAll("circle.observed")).toHaveLength(3);
    expect(openDetails("u5mr").querySelectorAll("circle.observed")).toHaveLength(5);
  });

  it("shows the picked indicator's card first, and no Outlook section without one", async () => {
    stubFetch("ok");
    const { unmount } = renderPanel("KEN", "u5mr");
    await outlooksLoaded();
    const outlook = screen.getByRole("region", { name: "Outlook" });
    expect(within(outlook).getByText("Under-five mortality rate")).toBeInTheDocument();
    expect(document.querySelector(".panel-body")?.firstElementChild).toBe(outlook);
    unmount();

    renderPanel("KEN", null);
    expect(screen.queryByRole("region", { name: "Outlook" })).toBeNull();
  });

  it("names the picked indicator's pillar and sub-domain, and opens that place in the breakdown", async () => {
    stubFetch("ok");
    renderPanel("KEN", "u5mr");
    const meta = makeMeta();
    const ind = meta.indicators.find((i) => i.key === "u5mr")!;
    const pillar = meta.pillars.find((p) => p.key === ind.pillar)!.label;
    const subdomain = meta.subdomains.find((sd) => sd.key === ind.subdomain)!.label;
    const path = within(screen.getByRole("region", { name: "Outlook" })).getByRole("button", {
      name: `${pillar} / ${subdomain}`,
    });
    const inBreakdown = () => document.querySelector('.dp-breakdown [data-indicator="u5mr"]');
    expect(inBreakdown()).toBeNull();

    fireEvent.click(path);
    expect(inBreakdown()).toBeVisible();
    expect(inBreakdown()).toHaveAttribute("aria-current", "true");
    expect(inBreakdown()).toHaveFocus();
  });

  it("says there is no forecast, and why, for a country without data", async () => {
    stubFetch("ok");
    renderPanel("SSD", "u5mr");
    const outlook = screen.getByRole("region", { name: "Outlook" });
    expect(await within(outlook).findByText("No forecast.")).toBeInTheDocument();
    expect(within(outlook).getByText(/This country has no data for this indicator|not enough data/)).toBeInTheDocument();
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
    await waitFor(() => expect(within(chart("uhc")).getByText(/not enough data/)).toBeInTheDocument());
    expect(within(openDetails("uhc")).getByText(UX_UNAVAILABLE_COPY, { exact: false })).toBeInTheDocument();
    expect(chart("uhc").querySelector(".outlook-band")).toBeNull();
  });

  it("states the band level from meta in the explainer and links to the About section", async () => {
    stubFetch("ok");
    renderPanel("KEN", null, makeMeta({ bandLevel: 0.9 }));
    const trend = screen.getByRole("region", { name: "Trend" });
    expect(within(trend).queryByText(/90%/)).toBeNull();
    fireEvent.click(within(trend).getByRole("button", { name: "About these charts" }));
    const explainer = within(screen.getByRole("dialog")).getByText(/90%/);
    expect(explainer.textContent).not.toMatch(/95%|eligible World Bank/);
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "How we forecast" })).toHaveAttribute(
      "href",
      "/about/forecasting",
    );
  });

  it("asks for outlooks when it opens and keeps working with history only when the fetch fails", async () => {
    const { state, projectionCalls } = stubFetch("fail");
    renderPanel("KEN", "u5mr");
    openBreakdown();
    const alert = await screen.findByRole("alert");
    expect(projectionCalls()).toBe(1);

    expect(screen.getByRole("region", { name: "Pillar scores" })).toBeInTheDocument();
    expect(within(chart("u5mr")).getByRole("img", { name: /observed data/ })).toBeInTheDocument();
    expect(chart("u5mr").querySelector(".outlook-band")).toBeNull();
    expect(within(chart("mmr")).getByText("Not forecast")).toBeInTheDocument();

    state.projections = "ok";
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await outlooksLoaded();
    expect(chart("u5mr").querySelector(".outlook-band")).not.toBeNull();
  });

  it("shows no outlook parts and fetches nothing when forecasts are off for the release", () => {
    const { projectionCalls } = stubFetch("ok");
    renderPanel("KEN", null, makeDisabledMeta());
    openBreakdown();
    expect(projectionCalls()).toBe(0);
    expect(chart("u5mr").querySelector(".outlook-band")).toBeNull();
    expect(within(chart("mmr")).queryByText("Not forecast")).toBeNull();
    expect(screen.queryByText(/How we forecast/)).toBeNull();
  });
});
