import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { GlossaryTerm } from "../GlossaryTerm";

function openTerm(id: string, section: string) {
  render(
    <MemoryRouter>
      <section id={section} data-wiki-section={section}>
        <GlossaryTerm id={id} />
      </section>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button"));
}
const more = () => screen.queryByRole("link", { name: "Read more" })?.getAttribute("href") ?? null;

describe("Inline glossary term", () => {
  it("leaves out Read more when it leads to the section the reader is in", () => {
    openTerm("benchmark", "scoring");
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    expect(more()).toBeNull();
  });

  it("links from any other section", () => {
    openTerm("benchmark", "reading-a-score");
    expect(more()).toBe("/about/scoring");
  });

  it("keeps a link to a detail block of the same section", () => {
    openTerm("held-back", "forecasting");
    expect(more()).toBe("/about/forecast-test");
  });
});
