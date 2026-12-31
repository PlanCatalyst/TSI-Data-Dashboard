import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CountriesPayload } from "../../../data/contract/types";
import { DISABLED_COPY } from "../../../data/contract/projections";
import { makeCountries, makeDisabledMeta, makeMeta } from "../../../test/fixtures/outlooks";
import { ComparePage } from "../ComparePage";
import {
  renderPage,
  resetHarness,
  stubFetchFlaky,
  stubFetchOk,
  stubFetchPending,
} from "./ExploreCompareHarness";

vi.mock("../../../state/dashboard-context", async () => {
  const h = await import("./ExploreCompareHarness");
  return { useDashboardData: () => h.dashboard.current };
});

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

// Reads the stylesheet source. vitest blanks CSS imports, and the project has no
// node type definitions, so the file is read through a dynamic node import.
async function readStylesheet(): Promise<string> {
  const fs = await import(/* @vite-ignore */ "node:" + "fs");
  // vitest runs from the dashboard directory.
  return fs.readFileSync("src/styles/components.css", "utf8") as string;
}

function selectCountries(iso3s: string[]) {
  for (const iso3 of iso3s) {
    const input = screen.getByPlaceholderText("Search and add country…");
    fireEvent.change(input, { target: { value: iso3 } });
    const item = document.querySelector(".cmp-dd-item");
    expect(item).not.toBeNull();
    fireEvent.mouseDown(item!);
  }
}

function outlookTable(): HTMLElement {
  return screen.getByRole("table", { name: /Indicator outlook/ });
}

function rowFor(label: string): HTMLElement {
  return screen.getByRole("rowheader", { name: label }).closest("tr") as HTMLElement;
}

describe("Compare outlook table", () => {
  it("has one row per indicator with a published forecast and one column per selected country", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN", "UGA", "SSD"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    const table = outlookTable();
    const heads = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Indicator", "KEN", "UGA", "SSD"]);
    const rows = within(table).getAllByRole("rowheader").map((h) => h.textContent);
    expect(rows).toEqual(["Coverage of essential health services", "Under-five mortality rate"]);
    const u5mr = within(rowFor("Under-five mortality rate"));
    expect(u5mr.getByText("Improving")).toBeInTheDocument();
    expect(u5mr.getByText("Worsening")).toBeInTheDocument();
    expect(u5mr.getByText("Unavailable")).toBeInTheDocument();
  });

  it("leaves out a held-back indicator, so no cell reads Not forecast", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN", "UGA"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    expect(within(outlookTable()).queryByRole("rowheader", { name: "Maternal mortality ratio" })).toBeNull();
    expect(within(outlookTable()).queryByText("Not forecast")).toBeNull();
  });

  it("says how many indicators are not forecast under the table and links to the About section", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    const note = screen.getByText(/1 indicator is not forecast in this release\./);
    expect(within(note).getByRole("link", { name: "How we test forecasts" })).toHaveAttribute("href", "/about/forecast-test");
    // The line sits after the table.
    expect(outlookTable().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has no note when every indicator is forecast", async () => {
    stubFetchOk();
    const base = makeMeta();
    const allForecast = makeMeta({ indicators: { ...base.projections.indicators, mmr: base.projections.indicators!.u5mr } });
    renderPage(<ComparePage />, allForecast);
    selectCountries(["KEN"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    expect(screen.queryByText(/not forecast in this release/)).toBeNull();
  });

  it("leaves out a pillar heading when none of its indicators is forecast", async () => {
    stubFetchOk();
    const base = makeMeta();
    const meta = {
      ...base,
      pillars: [...base.pillars, { key: "gender", label: "Gender equality", color: "", repIndicator: "gii" }],
      indicators: [...base.indicators, { ...base.indicators[1], key: "gii", label: "Gender inequality index", pillar: "gender" }],
      projections: {
        ...base.projections,
        indicators: { ...base.projections.indicators, mmr: base.projections.indicators!.u5mr, gii: base.projections.indicators!.mmr },
      },
    };
    renderPage(<ComparePage />, meta);
    selectCountries(["KEN"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    const groups = Array.from(outlookTable().querySelectorAll("tr.outlook-group")).map((r) => r.textContent);
    expect(groups).toEqual(["Healthcare"]);
    expect(screen.getByText(/1 indicator is not forecast/)).toBeInTheDocument();
  });

  it("names the years from the release metadata", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN"]);
    expect(screen.getByText(/Outlook, 2024 to 2027/)).toBeInTheDocument();
  });

  it("scrolls inside its own container with 5 countries selected (needs a browser check at 400 px)", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN", "TZA", "UGA", "ETH", "SSD"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    const table = outlookTable();
    expect(within(table).getAllByRole("columnheader")).toHaveLength(6);

    const scroller = table.closest(".outlook-scroll");
    expect(scroller).not.toBeNull();
    // jsdom has no layout, so the rule itself is checked.
    const css = await readStylesheet();
    const start = css.indexOf("/* outlook: explore-compare start");
    const end = css.indexOf("/* outlook: explore-compare end");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = css.slice(start, end);
    const rule = block.match(/(?:^|\n)\.outlook-scroll\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/overflow-x:\s*auto/);
    expect(rule![1]).toMatch(/max-width:\s*100%/);
  });

  it("caps the sticky indicator column and lets only that column wrap (needs a browser check at 400 px)", async () => {
    const css = await readStylesheet();
    const block = css.slice(css.indexOf("/* outlook: explore-compare start"), css.indexOf("/* outlook: explore-compare end"));
    const sticky = block.match(/\n\.outlook-table th:first-child\s*\{([^}]*)\}/);
    expect(sticky).not.toBeNull();
    expect(sticky![1]).toMatch(/position:\s*sticky/);
    expect(sticky![1]).toMatch(/width:\s*clamp\(/);
    expect(sticky![1]).toMatch(/white-space:\s*normal/);
    // Outlook cells stay on one line.
    const cells = block.match(/\n\.outlook-table th, \.outlook-table td\s*\{([^}]*)\}/);
    expect(cells![1]).toMatch(/white-space:\s*nowrap/);
  });

  it("shows reserved loading space while forecasts load, then keeps scores visible on error", async () => {
    stubFetchPending();
    renderPage(<ComparePage />);
    selectCountries(["KEN"]);
    expect(screen.getByRole("status")).toHaveTextContent("Loading forecasts");
    expect(screen.queryByRole("table", { name: /Indicator outlook/ })).toBeNull();
    expect(screen.getByText("Score trends by pillar")).toBeInTheDocument();
  });

  it("shows an error state with retry", async () => {
    const { state, fn } = stubFetchFlaky();
    renderPage(<ComparePage />);
    selectCountries(["KEN"]);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Forecasts could not be loaded/);
    expect(screen.getByText("Score trends by pillar")).toBeInTheDocument();
    state.ok = true;
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(outlookTable()).toBeInTheDocument());
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("shows the release note instead of the table when forecasts are disabled", () => {
    const fetchFn = stubFetchOk();
    renderPage(<ComparePage />, makeDisabledMeta());
    selectCountries(["KEN"]);
    expect(screen.getByText(DISABLED_COPY)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: /Indicator outlook/ })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("Compare trend chart without any value", () => {
  const countriesWith = (status: "out_of_scope") =>
    makeCountries().map((c) => (c.iso3 === "UGA" ? { ...c, indicatorStatus: { uhc: { status, missingComponents: [] } } } : c)) as CountriesPayload;
  const why = () =>
    within(screen.getAllByText(/Not available for the selected countries/)[0]).getByRole("link", { name: "Why?" }).getAttribute("href");

  it("explains that the source has no value", () => {
    renderPage(<ComparePage />, makeMeta(), { timeseries: {} });
    selectCountries(["KEN", "UGA"]);
    expect(why()).toBe("/about/no-source-value");
  });

  it("explains out of scope when a selected country has that status", () => {
    renderPage(<ComparePage />, makeMeta(), { timeseries: {}, countries: countriesWith("out_of_scope") });
    selectCountries(["KEN", "UGA"]);
    expect(why()).toBe("/about/blank-kinds");
  });
});
