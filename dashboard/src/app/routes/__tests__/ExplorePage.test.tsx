import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISABLED_COPY, HELD_BACK_COPY } from "../../../data/contract/projections";
import { setOutlookIndicator } from "../../../state/outlook-session";
import { makeDisabledMeta, makeMeta } from "../../../test/fixtures/outlooks";
import { ExplorePage } from "../ExplorePage";
import {
  dashboard,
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
vi.mock("../TrendsPanel", () => ({ TrendsPanel: () => null }));

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

function rowOrder(): string[] {
  return Array.from(document.querySelectorAll("tbody tr")).map((tr) => tr.querySelector("td")!.textContent ?? "");
}

function rowOf(name: string): HTMLElement {
  const cell = screen.getByText(name, { selector: "td" });
  return cell.closest("tr") as HTMLElement;
}

async function ready() {
  await screen.findByLabelText(/Improving: 71%/);
}

describe("Explore outlook columns", () => {
  it("sorts the Outlook column ascending with the largest declines first and no-forecast rows last", async () => {
    stubFetchOk();
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />);
    await ready();

    const header = screen.getByRole("columnheader", { name: /Outlook 2024 to 2027/ });
    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(rowOrder()).toEqual(["NGA", "UGA", "TZA", "ETH", "KEN", "SSD"]);
    expect(within(rowOf("NGA")).getByText("-8.0")).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-sort", "descending");
    expect(rowOrder()).toEqual(["KEN", "ETH", "TZA", "UGA", "NGA", "SSD"]);
  });

  it("names the years from the release metadata, not from the page", async () => {
    stubFetchOk();
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />, makeMeta({ lastObservedYear: 2023, outlookYear: 2030 }));
    expect(screen.getByRole("columnheader", { name: /Outlook 2023 to 2030/ })).toBeInTheDocument();
  });

  it("shows the label chip with its leading chance and the expected change", async () => {
    stubFetchOk();
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />);
    await ready();
    const ken = rowOf("KEN");
    expect(within(ken).getByText("Improving")).toBeInTheDocument();
    expect(within(ken).getByText("71%")).toBeInTheDocument();
    expect(within(ken).getByText("+2.1")).toBeInTheDocument();
    expect(within(rowOf("ETH")).getByText("48% better")).toBeInTheDocument();
  });

  it("follows the picker, then the session pick, then the first indicator", async () => {
    stubFetchOk();
    // 1. No pick anywhere: the first indicator in display order (uhc, all unavailable).
    const first = renderPage(<ExplorePage />);
    const select = screen.getByLabelText("Outlook indicator") as HTMLSelectElement;
    expect(select.value).toBe("uhc");
    await waitFor(() => expect(within(rowOf("KEN")).getByText("Unavailable")).toBeInTheDocument());
    first.unmount();

    // 2. A session pick from the map is used when nothing is picked here.
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />);
    expect((screen.getByLabelText("Outlook indicator") as HTMLSelectElement).value).toBe("u5mr");
    await ready();

    // 3. The picker beats the session pick.
    fireEvent.change(screen.getByLabelText("Outlook indicator"), { target: { value: "uhc" } });
    expect((screen.getByLabelText("Outlook indicator") as HTMLSelectElement).value).toBe("uhc");
    expect(within(rowOf("KEN")).queryByText("Improving")).toBeNull();
    expect(within(rowOf("KEN")).getByText("Unavailable")).toBeInTheDocument();
  });

  it("ignores a session pick that is not a known indicator", () => {
    stubFetchOk();
    setOutlookIndicator("not_an_indicator");
    renderPage(<ExplorePage />);
    expect((screen.getByLabelText("Outlook indicator") as HTMLSelectElement).value).toBe("uhc");
  });

  it("lists only indicators with a published forecast and never opens on a held-back one", async () => {
    stubFetchOk();
    setOutlookIndicator("mmr");
    renderPage(<ExplorePage />);
    const select = screen.getByLabelText("Outlook indicator") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["uhc", "u5mr"]);
    // The session pick from the map is held back, so the first forecast indicator is used.
    expect(select.value).toBe("uhc");
    await waitFor(() => expect(within(rowOf("KEN")).getByText("Unavailable")).toBeInTheDocument());
    expect(screen.queryByText("Not forecast")).toBeNull();
    expect(screen.queryByText(HELD_BACK_COPY, { exact: false })).toBeNull();
    // Rows with no forecast show a dash for the expected change.
    expect(rowOf("KEN").querySelector(".outlook-change .outlook-none")).not.toBeNull();
  });

  it("shows Unavailable on a country with no usable series", async () => {
    stubFetchOk();
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />);
    await ready();
    expect(within(rowOf("SSD")).getByText("Unavailable")).toBeInTheDocument();
  });

  it("shows the release note on a disabled header, never fetches, and keeps the table working", () => {
    const fetchFn = stubFetchOk();
    renderPage(<ExplorePage />, makeDisabledMeta());
    const header = screen.getByRole("columnheader", { name: /Outlook/ });
    expect(header).toHaveAttribute("aria-disabled", "true");
    expect(within(header).getByText(DISABLED_COPY)).toBeInTheDocument();
    expect(screen.queryByText("Improving")).toBeNull();
    expect(screen.queryByText("Unavailable")).toBeNull();
    expect((screen.getByLabelText("Outlook indicator") as HTMLSelectElement).disabled).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
    // The rest of the table still sorts.
    expect(rowOrder()).toHaveLength(6);
    fireEvent.click(screen.getByRole("columnheader", { name: /^Country/ }));
    expect(rowOrder()).toEqual(["ETH", "KEN", "NGA", "SSD", "TZA", "UGA"]);
  });

  it("keeps scores working and shows reserved loading cells while forecasts load", () => {
    stubFetchPending();
    renderPage(<ExplorePage />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading forecasts");
    expect(rowOrder()).toHaveLength(6);
    expect(document.querySelectorAll(".outlook-cell-loading").length).toBeGreaterThanOrEqual(6);
    expect(screen.queryByText("Improving")).toBeNull();
  });

  it("shows an error state with a retry that requests the forecasts again", async () => {
    const { state, fn } = stubFetchFlaky();
    setOutlookIndicator("u5mr");
    renderPage(<ExplorePage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Forecasts could not be loaded/);
    expect(rowOrder()).toHaveLength(6);
    expect(fn).toHaveBeenCalledTimes(1);

    state.ok = true;
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await ready();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reads the same fixture the dashboard context supplies", () => {
    stubFetchOk();
    renderPage(<ExplorePage />);
    expect(dashboard.current.countries).toHaveLength(6);
  });
});
