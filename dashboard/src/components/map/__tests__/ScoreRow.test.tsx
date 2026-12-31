import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { PillarScoreContext } from "../../../data/contract/score-context";
import { ScoreRow } from "../ScoreRow";

const pillar = { key: "women", label: "Gender equality", color: "", repIndicator: "gii" };

function renderRow(ctx: Partial<PillarScoreContext>) {
  render(
    <MemoryRouter>
      <ScoreRow
        pillar={pillar}
        ctx={{ value: 60, source: "latest", coverage: null, confidence: null, band: null, estimated: false, hasStatus: false, ...ctx }}
        delta={null}
        firstYear={1990}
        expanded
        onToggle={() => {}}
      />
    </MemoryRouter>,
  );
}

const coverage = (indicatorsWithData: number, indicatorsTotal: number, year: number | null) => ({
  indicatorsWithData,
  indicatorsTotal,
  subdomainsWithData: 1,
  subdomainsTotal: 1,
  year,
});
const why = () => screen.queryByRole("link", { name: "Why?" })?.getAttribute("href") ?? null;

describe("Coverage link in a pillar row", () => {
  it("without any indicator, explains why the source has no value", () => {
    renderRow({ value: null, source: null });
    expect(screen.getByText(/No data for the indicators in this score/)).toBeInTheDocument();
    expect(why()).toBe("/about/no-source-value");
  });

  it("without any indicator in a country the index does not cover, explains the two kinds of blank", () => {
    renderRow({ value: null, source: null, hasStatus: true });
    expect(why()).toBe("/about/blank-kinds");
  });

  it("with some indicators missing, explains the n of m count", () => {
    renderRow({ coverage: coverage(2, 11, 2024), confidence: "low" });
    expect(why()).toBe("/about/n-of-m");
  });

  it("with an estimated score, explains all years and the ~ sign", () => {
    renderRow({ source: "all-years", estimated: true, coverage: coverage(4, 5, null), confidence: "high" });
    expect(why()).toBe("/about/estimated-score");
  });

  it("with every indicator present, has nothing to explain", () => {
    renderRow({ coverage: coverage(1, 1, 2024), confidence: "low" });
    expect(why()).toBeNull();
  });

  it("does not call indicator coverage confidence, which now describes forecasts", () => {
    renderRow({ coverage: coverage(2, 11, 2024), confidence: "low" });
    expect(screen.queryByText("Confidence")).toBeNull();
    expect(screen.getByText("Coverage level")).toBeInTheDocument();
  });
});
