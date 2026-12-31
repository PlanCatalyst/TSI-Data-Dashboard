import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { overallContext } from "../../../data/contract/score-context";
import type { CountryPayload, MetaPayload } from "../../../data/contract/types";
import { makeCountries, makeMeta } from "../../../test/fixtures/outlooks";
import { PanelHead } from "../PanelHead";

const pillar = (key: string, label: string) => ({ key, label, color: "", repIndicator: "" });
const meta: MetaPayload = {
  ...makeMeta(),
  pillars: [pillar("health", "Healthcare"), pillar("ag", "Agriculture"), pillar("women", "Gender equality"), pillar("pri", "Socio-economic performance")],
};

function renderHead(scores: CountryPayload["scores"], overall: number | null) {
  const country = { ...makeCountries()[0], scores, overall };
  render(
    <MemoryRouter>
      <PanelHead eyebrow="Region" title="KEN" overall={overallContext(country, meta)} expanded={false} />
    </MemoryRouter>,
  );
}

describe("Overall score in the panel head", () => {
  it("names the core pillar that is missing and links to the reason", () => {
    renderHead({ health: 60, ag: 40, women: null, pri: null }, null);
    expect(screen.getByText("No overall score")).toBeInTheDocument();
    expect(screen.getByText(/Missing: Gender equality\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Why?" })).toHaveAttribute("href", "/about/overall-blank");
  });

  it("names every missing core pillar, and never the optional one", () => {
    renderHead({ health: 60, pri: null }, null);
    expect(screen.getByText(/Missing: Agriculture and Gender equality\./)).toBeInTheDocument();
  });

  it("says No data when the country has no pillar score at all", () => {
    renderHead({}, null);
    expect(screen.getByText("No data")).toBeInTheDocument();
    expect(screen.queryByText(/Missing:/)).toBeNull();
  });

  it("shows the score when there is one", () => {
    renderHead({ health: 60, ag: 40, women: 50 }, 50);
    expect(screen.getByText("50")).toBeInTheDocument();
    expect(screen.queryByText("No overall score")).toBeNull();
  });
});
