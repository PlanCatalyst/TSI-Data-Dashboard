import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISABLED_COPY } from "../../../data/contract/projections";
import { makeDisabledMeta } from "../../../test/fixtures/outlooks";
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
  it("has one row per indicator and one column per selected country", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN", "UGA", "SSD"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    const table = outlookTable();
    const heads = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Indicator", "KEN", "UGA", "SSD"]);
    for (const label of [
      "Coverage of essential health services",
      "Maternal mortality ratio",
      "Under-five mortality rate",
    ]) {
      expect(within(table).getByRole("rowheader", { name: label })).toBeInTheDocument();
    }
    const u5mr = within(rowFor("Under-five mortality rate"));
    expect(u5mr.getByText("Improving")).toBeInTheDocument();
    expect(u5mr.getByText("Worsening")).toBeInTheDocument();
    expect(u5mr.getByText("Unavailable")).toBeInTheDocument();
  });

  it("shows Not forecast for a held-back indicator in every column", async () => {
    stubFetchOk();
    renderPage(<ComparePage />);
    selectCountries(["KEN", "UGA"]);
    await screen.findAllByLabelText(/Improving: 71%/);
    expect(within(rowFor("Maternal mortality ratio")).getAllByText("Not forecast")).toHaveLength(2);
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
