import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DISABLED_COPY, HELD_BACK_COPY } from "../../../data/contract/projections";
import { ISO3S, makeDisabledMeta } from "../../../test/fixtures/outlooks";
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

  it("keeps a held-back indicator in the picker marked Not forecast, and picking it greys every country", async () => {
    stubFetch("ok");
    renderWithOutlooks(<MapPage />);
    await mapDrawn();
    openOutlook();

    const option = screen.getByRole("option", { name: /Maternal mortality ratio.*Not forecast/ });
    expect(option).toBeInTheDocument();
    expect(option.closest("optgroup")).toHaveAttribute("label", "Healthcare");

    pick("mmr");
    const line = await within(legend()).findByText(new RegExp(HELD_BACK_COPY));
    expect(line).toBeInTheDocument();
    const link = within(legend()).getByRole("link");
    expect(link).toHaveAttribute("href", "/about/forecasting");
    await waitFor(() => {
      for (const p of countryPaths()) expect(p.style.fill).toBe("var(--o-null)");
    });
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
