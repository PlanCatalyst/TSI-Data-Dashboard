import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { IndicatorStatus } from "../../../data/contract/types";
import { makeMeta } from "../../../test/fixtures/outlooks";
import { IndicatorTrendMini } from "../IndicatorTrendMini";

const meta = makeMeta();

function renderCard(key: string, series: Array<number | null>, status: IndicatorStatus | null = null) {
  render(
    <MemoryRouter>
      <IndicatorTrendMini
        indicator={{ ...meta.indicators[0], key }}
        series={series}
        years={meta.years}
        color="currentColor"
        status={status}
      />
    </MemoryRouter>,
  );
}
const why = () => screen.queryByRole("link", { name: "Why?" })?.getAttribute("href") ?? null;
const empty = [null, null, null, null, null];

describe("Links on an indicator card", () => {
  it("an ordinary blank explains that the source has no value", () => {
    renderCard("u5mr", empty);
    expect(why()).toBe("/about/no-source-value");
  });

  it("a blank with a status explains out of scope and incomplete data", () => {
    renderCard("mspi", empty, { status: "out_of_scope", missingComponents: [] } as unknown as IndicatorStatus);
    expect(why()).toBe("/about/blank-kinds");
  });

  it.each([
    ["water", "/about/the-soft-floor", /benchmark scores 75/],
    ["popdens", "/about/family-bands", /lowest density band/],
    ["mspi_debt", "/about/family-index", /index's own value/],
  ])("a score of 100 for %s links to its own scoring rule", (key, href, text) => {
    renderCard(key, [90, 95, 100, 100, 100]);
    fireEvent.click(screen.getByRole("button", { name: /^Details for/ }));
    expect(why()).toBe(href);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
