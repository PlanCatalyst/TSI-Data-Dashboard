import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISABLED_COPY } from "../../../data/contract/projections";
import { setOutlookIndicator } from "../../../state/outlook-session";
import { ISO3S, makeDisabledMeta, makeMeta } from "../../../test/fixtures/outlooks";
import { MapPage } from "../MapPage";
import { renderWithOutlooks, resetHarness, stubFetch } from "./MapHarness";

vi.mock("../../../state/dashboard-context", async () => {
  const h = await import("./MapHarness");
  return { useDashboardData: () => h.dashboard.current };
});

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

function countryPaths(): SVGPathElement[] {
  return Array.from(document.querySelectorAll<SVGPathElement>("path.country[data-iso3]"));
}

function pathFor(iso3: string): SVGPathElement {
  const el = document.querySelector<SVGPathElement>(`path.country[data-iso3="${iso3}"]`);
  if (!el) throw new Error(`no path for ${iso3}`);
  return el;
}

async function mapDrawn() {
  await waitFor(() => expect(countryPaths()).toHaveLength(ISO3S.length));
}

function openOutlook() {
  fireEvent.click(screen.getByRole("radio", { name: "Outlook" }));
}

function pick(key: string) {
  fireEvent.change(screen.getByLabelText("Indicator"), { target: { value: key } });
}

function legend(): HTMLElement {
  return screen.getByLabelText("Map legend");
}

function legendCount(label: string): number {
  const row = within(legend()).getByText(label).closest(".row") as HTMLElement;
  return Number(row.querySelector(".small")?.textContent);
}

describe("Map outlook view", () => {
  it("keeps the map position, zoom and selected country when switching between Scores and Outlook", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();

    fireEvent.click(pathFor("KEN"));
    const g = document.querySelector("svg g") as SVGGElement;
    // The click zooms in over 600 ms; let the zoom finish before reading it.
    await new Promise((r) => setTimeout(r, 900));
    expect(g.getAttribute("transform")).toMatch(/scale/);
    const zoomed = g.getAttribute("transform");
    expect(screen.getByRole("complementary", { name: "KEN detail" })).toBeInTheDocument();

    openOutlook();
    await screen.findByText(/Expected change in score/);
    expect(document.querySelector("svg g")).toBe(g);
    expect(g.getAttribute("transform")).toBe(zoomed);
    expect(pathFor("KEN")).toHaveClass("selected");
    expect(screen.getByRole("complementary", { name: "KEN detail" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Scores" }));
    expect(g.getAttribute("transform")).toBe(zoomed);
    expect(pathFor("KEN")).toHaveClass("selected");
    expect(screen.getByRole("complementary", { name: "KEN detail" })).toBeInTheDocument();
  });

  it("with u5mr picked, the legend counts add up to the number of countries drawn", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    pick("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");

    const counts = {
      Improving: legendCount("Improving"),
      Steady: legendCount("Steady"),
      Worsening: legendCount("Worsening"),
      Uncertain: legendCount("Uncertain"),
      "No forecast": legendCount("No forecast"),
    };
    expect(counts).toEqual({ Improving: 1, Steady: 1, Worsening: 2, Uncertain: 1, "No forecast": 1 });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(countryPaths().length);
    // The shape that is not a country is drawn but not counted.
    expect(document.querySelectorAll("path.country")).toHaveLength(countryPaths().length + 1);
  });

  it("fills Uncertain countries with the hatch pattern and Steady countries with the solid steady colour", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    pick("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");

    const pattern = document.querySelector("svg pattern") as SVGPatternElement;
    expect(pattern).not.toBeNull();
    expect(pattern.getAttribute("style") ?? pattern.innerHTML).toBeTruthy();
    expect(pattern.innerHTML).toContain("var(--o-hatch)");
    expect(pattern.innerHTML).toContain("var(--o-null)");

    await waitFor(() => expect(pathFor("ETH").style.fill).toContain(`#${pattern.id}`));
    expect(pathFor("TZA").style.fill).toBe("var(--o-steady)");
    expect(pathFor("KEN").style.fill).toBe("var(--o-better)");
    expect(pathFor("UGA").style.fill).toBe("var(--o-worse)");
    expect(pathFor("SSD").style.fill).toBe("var(--o-null)");
    // The legend swatch for Uncertain is hatched as well.
    const uncertainRow = within(legend()).getByText("Uncertain").closest(".row") as HTMLElement;
    expect(uncertainRow.querySelector("i")).toHaveClass("outlook-hatch");
  });

  it("with projections disabled, shows the Outlook segment disabled with the release note", async () => {
    const { projectionCalls } = stubFetch("ok");
    renderWithOutlooks(<MapPage />, makeDisabledMeta());
    await mapDrawn();

    const outlook = screen.getByRole("radio", { name: "Outlook" });
    expect(outlook).toBeVisible();
    expect(outlook).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(DISABLED_COPY, { exact: false })).toBeInTheDocument();

    fireEvent.click(outlook);
    expect(screen.getByRole("radio", { name: "Scores" })).toHaveAttribute("aria-checked", "true");
    expect(projectionCalls()).toBe(0);
  });

  it("opens the country panel at the picked indicator when a country is clicked in Outlook", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    pick("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");

    fireEvent.click(pathFor("UGA"));
    const panel = await screen.findByRole("complementary", { name: "UGA detail" });
    const chart = await waitFor(() => {
      const el = panel.querySelector('[data-indicator="u5mr"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(within(chart).getByText("Under-five mortality rate")).toBeVisible();
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    const contexts = (Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>).mock.contexts;
    const scrolled = contexts[contexts.length - 1];
    expect(scrolled).toBe(chart);
  });

  it("scrolls only the panel, not the page, when the panel has its own scroll", async () => {
    // jsdom has no layout: give the side panel a scroll area taller than its box.
    const panelBox = (el: Element, tall: number, short: number) =>
      el instanceof HTMLElement && el.classList.contains("detail-panel") ? tall : short;
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return panelBox(this, 3000, 0);
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return panelBox(this, 700, 0);
    });
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
    try {
      stubFetch("ok");
      renderWithOutlooks(<MapPage />);
      await mapDrawn();
      openOutlook();
      pick("u5mr");
      await screen.findByText("Expected change in score, 2024 to 2027");

      fireEvent.click(pathFor("UGA"));
      const panel = await screen.findByRole("complementary", { name: "UGA detail" });
      await waitFor(() => expect(scrollTo).toHaveBeenCalled());
      expect(scrollTo.mock.contexts[scrollTo.mock.contexts.length - 1]).toBe(panel);
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("lists only indicators with a published forecast in the picker", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();

    const options = within(screen.getByLabelText("Indicator")).getAllByRole("option");
    expect(options.map((o) => o.getAttribute("value"))).toEqual(["uhc", "u5mr"]);
    expect(screen.queryByRole("option", { name: /Maternal mortality ratio/ })).toBeNull();
    expect(options[0].closest("optgroup")).toHaveAttribute("label", "Healthcare");
  });

  it("switches to the first indicator with a forecast when the current one has none", async () => {
    stubFetch("ok");
    // uhc, first in display order, is held back here, as in the dry-run release.
    const base = makeMeta();
    const meta = makeMeta({ indicators: { ...base.projections.indicators, uhc: base.projections.indicators!.mmr } });
    setOutlookIndicator("mmr");
    renderWithOutlooks(<MapPage />, meta);
    await mapDrawn();
    openOutlook();

    expect((screen.getByLabelText("Indicator") as HTMLSelectElement).value).toBe("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");
    await waitFor(() => expect(pathFor("KEN").style.fill).toBe("var(--o-better)"));
  });

  it("disables the Outlook segment when no indicator has a published forecast", async () => {
    const { projectionCalls } = stubFetch("ok");
    const allHeld = makeMeta({ indicators: { mmr: makeMeta().projections.indicators!.mmr } });
    renderWithOutlooks(<MapPage />, allHeld);
    await mapDrawn();

    expect(screen.getByRole("radio", { name: "Outlook" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(DISABLED_COPY, { exact: false })).toBeInTheDocument();
    expect(projectionCalls()).toBe(0);
  });

  it("selects a country with no forecast without scrolling the panel", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    pick("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");

    // SSD has no usable u5mr series.
    fireEvent.click(pathFor("SSD"));
    await screen.findByRole("complementary", { name: "SSD detail" });
    expect(pathFor("SSD")).toHaveClass("selected");
    await new Promise((r) => setTimeout(r, 50));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("does not scroll the panel for a country clicked before forecasts load", async () => {
    stubFetch("pending");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();

    fireEvent.click(pathFor("KEN"));
    await screen.findByRole("complementary", { name: "KEN detail" });
    await new Promise((r) => setTimeout(r, 50));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("shows a retry when forecasts fail to load, and scores still render", async () => {
    const { state, projectionCalls } = stubFetch("fail");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Retry" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Scores" }));
    expect(within(legend()).getByText("Overall index")).toBeInTheDocument();
    expect(countryPaths()).toHaveLength(ISO3S.length);
    expect(pathFor("KEN").style.fill).toBe("var(--map-null)");

    // Opening Outlook again tries once more; it still fails here.
    openOutlook();
    const again = await screen.findByRole("alert");
    expect(projectionCalls()).toBe(2);
    state.projections = "ok";
    fireEvent.click(within(again).getByRole("button", { name: "Retry" }));
    await screen.findByText(/Expected change in score/);
    expect(projectionCalls()).toBe(3);
  });

  it("reserves the legend with the loading pattern while forecasts load", async () => {
    stubFetch("pending");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    expect(within(legend()).getByRole("status")).toBeInTheDocument();
  });

  it("offers the outlook map as a table with label, chances, latest score, median and band", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();
    pick("u5mr");
    await screen.findByText("Expected change in score, 2024 to 2027");

    fireEvent.click(screen.getByRole("button", { name: "Show as table" }));
    const table = screen.getByRole("table");
    const heads = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual([
      "Country",
      "Outlook",
      "Chance higher",
      "Chance little change",
      "Chance lower",
      "Latest score",
      "Median 2027",
      "80% range 2027",
    ]);
    const ken = within(table).getByText("KEN").closest("tr") as HTMLElement;
    expect(Array.from(ken.querySelectorAll("td")).map((c) => c.textContent)).toEqual([
      "KEN",
      "Improving",
      "71%",
      "24%",
      "5%",
      "61.2",
      "63.3",
      "61.3 to 65.3",
    ]);
  });
});
