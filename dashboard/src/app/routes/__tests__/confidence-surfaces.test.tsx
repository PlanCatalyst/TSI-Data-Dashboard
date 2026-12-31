// Confidence on every place that shows an outlook: map, legend, tooltip, map
// table, country panel, Explore and Compare.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MapDetailPanel } from "../../../components/map/MapDetailPanel";
import type { MetaPayload, ProjectionsPayload } from "../../../data/contract/types";
import { setOutlookIndicator } from "../../../state/outlook-session";
import {
  ISO3S,
  makeConfidenceMeta,
  makeConfidenceProjections,
  makeCountries,
  makeMeta,
  makeProjections,
  makeTimeseries,
} from "../../../test/fixtures/outlooks";
import { ComparePage } from "../ComparePage";
import { ExplorePage } from "../ExplorePage";
import { MapPage } from "../MapPage";
import { renderWithOutlooks, resetHarness, stubFetch } from "./MapHarness";

vi.mock("../../../state/dashboard-context", async () => {
  const h = await import("./MapHarness");
  return { useDashboardData: () => h.dashboard.current };
});
vi.mock("../TrendsPanel", () => ({ TrendsPanel: () => null }));

beforeEach(() => resetHarness());
afterEach(() => vi.unstubAllGlobals());

const pathFor = (iso3: string) => document.querySelector<SVGPathElement>(`path.country[data-iso3="${iso3}"]`)!;
const legend = () => screen.getByLabelText("Map legend");

async function openOutlookMap(
  meta: MetaPayload = makeConfidenceMeta(),
  payload: ProjectionsPayload = makeConfidenceProjections(),
) {
  stubFetch("ok", payload);
  renderWithOutlooks(<MapPage />, meta);
  await waitFor(() => expect(document.querySelectorAll("path.country[data-iso3]")).toHaveLength(ISO3S.length));
  fireEvent.click(screen.getByRole("radio", { name: "Outlook" }));
  fireEvent.change(screen.getByLabelText("Indicator"), { target: { value: "u5mr" } });
  await screen.findByText("Forecast change in score, 2024 to 2027");
}

describe("Confidence on the outlook map", () => {
  it("fills each direction in the shade of its level and leaves the other two classes alone", async () => {
    await openOutlookMap();
    await waitFor(() => expect(pathFor("KEN").style.fill).toBe("var(--o-better-medium)"));
    expect(pathFor("TZA").style.fill).toBe("var(--o-steady-low)");
    expect(pathFor("UGA").style.fill).toBe("var(--o-worse-low)");
    expect(pathFor("NGA").style.fill).toBe("var(--o-worse)");
    expect(pathFor("ETH").style.fill).toContain("url(");
    expect(pathFor("SSD").style.fill).toBe("var(--o-null)");
  });

  it("explains every shade in the legend, with counts that add up to the countries drawn", async () => {
    await openOutlookMap();
    const matrix = within(legend()).getByRole("table", { name: "Countries by outlook and confidence" });
    const heads = within(matrix).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Confidence", "High", "Medium", "Low"]);
    const row = (name: string) => {
      const tr = within(matrix).getByRole("rowheader", { name }).closest("tr")!;
      return Array.from(tr.querySelectorAll("td"));
    };
    const counts = (name: string) => row(name).map((td) => Number(td.textContent));
    const fills = (name: string) => row(name).map((td) => td.querySelector("i")!.style.background);
    expect(counts("Improving")).toEqual([0, 1, 0]);
    expect(counts("Steady")).toEqual([0, 0, 1]);
    expect(counts("Worsening")).toEqual([1, 0, 1]);
    expect(fills("Improving")).toEqual(["var(--o-better)", "var(--o-better-medium)", "var(--o-better-low)"]);
    expect(fills("Steady")).toEqual(["var(--o-steady)", "var(--o-steady-medium)", "var(--o-steady-low)"]);
    expect(fills("Worsening")).toEqual(["var(--o-worse)", "var(--o-worse-medium)", "var(--o-worse-low)"]);

    const plain = (name: string) =>
      Number(within(legend()).getByText(name).closest(".row")!.querySelector(".small")!.textContent);
    const total = ["Improving", "Steady", "Worsening"].flatMap(counts).reduce((a, b) => a + b, 0);
    expect(total + plain("Uncertain") + plain("No forecast")).toBe(ISO3S.length);
  });

  it("says what Worsening means for an indicator where a lower number is better", async () => {
    await openOutlookMap();
    expect(
      within(legend()).getByText("Lower is better. Worsening means the rate is forecast to rise."),
    ).toBeInTheDocument();
  });

  it("leaves that line out where a higher number is better", async () => {
    const meta = makeConfidenceMeta();
    meta.indicators = meta.indicators.map((i) => ({ ...i, rawDirection: "higher_is_better" }));
    await openOutlookMap(meta);
    expect(within(legend()).queryByText(/Lower is better/)).toBeNull();
  });

  it("shows the level and the first reason in the tooltip", async () => {
    await openOutlookMap();
    await waitFor(() => expect(pathFor("UGA").style.fill).toBe("var(--o-worse-low)"));
    const rows = () => Array.from(document.querySelectorAll(".map-tip .row")).map((r) => r.textContent);
    fireEvent.mouseMove(pathFor("UGA"));
    expect(rows().slice(0, 3)).toEqual(["OutlookWorsening", "ConfidenceLow", "Reasonchance below 80%"]);
    fireEvent.mouseMove(pathFor("NGA"));
    expect(rows().slice(0, 3)).toEqual(["OutlookWorsening", "ConfidenceHigh", "Chance higher1%"]);
    fireEvent.mouseMove(pathFor("ETH"));
    expect(rows().slice(0, 2)).toEqual(["OutlookUncertain", "Chance higher48%"]);
  });

  it("adds the level and every reason to the table", async () => {
    await openOutlookMap();
    fireEvent.click(screen.getByRole("button", { name: "Show as table" }));
    const table = screen.getByRole("table", { name: /Outlook for/ });
    const heads = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads.slice(0, 4)).toEqual(["Country", "Outlook", "Confidence", "Reason"]);
    const cells = (iso3: string) =>
      Array.from(within(table).getByText(iso3).closest("tr")!.querySelectorAll("td"))
        .slice(1, 4)
        .map((c) => c.textContent);
    expect(cells("UGA")).toEqual(["Worsening", "Low", "chance below 80%, range over 10 points"]);
    expect(cells("NGA")).toEqual(["Worsening", "High", "all checks passed"]);
    expect(cells("ETH")).toEqual(["Uncertain", "Not rated", "no likely direction"]);
    expect(cells("SSD")).toEqual(["Unavailable", "no data", "no data"]);
  });

  it("keeps one colour per direction for a release without confidence levels", async () => {
    await openOutlookMap(makeMeta(), makeProjections());
    await waitFor(() => expect(pathFor("KEN").style.fill).toBe("var(--o-better)"));
    expect(within(legend()).queryByRole("table")).toBeNull();
  });
});

describe("Confidence in the country panel", () => {
  async function openPanel(iso3: string) {
    stubFetch("ok", makeConfidenceProjections());
    const meta = makeConfidenceMeta();
    renderWithOutlooks(
      <MapDetailPanel
        country={makeCountries().find((c) => c.iso3 === iso3)!}
        meta={meta}
        timeseries={makeTimeseries()}
        regionLabel={{}}
        outlookIndicator="u5mr"
      />,
      meta,
    );
    await waitFor(() => expect(document.querySelector('[data-indicator="u5mr"] .chip')).not.toBeNull());
    return document.querySelector<HTMLElement>('[data-indicator="u5mr"]')!;
  }

  it("writes the level and the first reason on the card", async () => {
    const card = await openPanel("UGA");
    expect(within(card).getByText("Low confidence")).toBeInTheDocument();
    expect(within(card).getByText("chance below 80%")).toBeInTheDocument();
    expect(within(card).queryByText(/range over/)).toBeNull();
  });

  it("gives every reason in the details, with a link to how confidence is rated", async () => {
    const card = await openPanel("UGA");
    fireEvent.click(within(card).getByRole("button", { name: /^Details for/ }));
    const details = screen.getByRole("dialog");
    expect(within(details).getByText("Confidence").nextElementSibling?.textContent).toBe("Low");
    expect(within(details).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "The chance of this label is below 80%.",
      "The range in 2027 covers more than 10 points.",
    ]);
    expect(within(details).getByRole("link", { name: "How we rate confidence" })).toHaveAttribute(
      "href",
      "/about/forecast-confidence",
    );
  });

  it("has no level on an Uncertain card", async () => {
    const card = await openPanel("ETH");
    expect(within(card).getByLabelText(/Uncertain/)).toBeInTheDocument();
    expect(within(card).queryByText(/confidence/i)).toBeNull();
  });
});

describe("Confidence in the tables", () => {
  it("Explore shows the level and first reason under the outlook", async () => {
    stubFetch("ok", makeConfidenceProjections());
    setOutlookIndicator("u5mr");
    renderWithOutlooks(<ExplorePage />, makeConfidenceMeta());
    await screen.findByText("High confidence");
    const row = screen.getByText("UGA", { selector: "td" }).closest("tr") as HTMLElement;
    expect(within(row).getByText("Low confidence")).toBeInTheDocument();
    expect(within(row).getByText("chance below 80%")).toBeInTheDocument();
  });

  it("Compare shows the level and first reason in each cell", async () => {
    stubFetch("ok", makeConfidenceProjections());
    renderWithOutlooks(<ComparePage />, makeConfidenceMeta());
    fireEvent.change(screen.getByPlaceholderText("Search and add country…"), { target: { value: "UGA" } });
    fireEvent.mouseDown(document.querySelector(".cmp-dd-item")!);
    const table = await screen.findByRole("table", { name: /Indicator outlook/ });
    const row = within(table).getByRole("rowheader", { name: "Under-five mortality rate" }).closest("tr") as HTMLElement;
    expect(within(row).getByText("Low confidence")).toBeInTheDocument();
    expect(within(row).getByText("chance below 80%")).toBeInTheDocument();
  });
});
