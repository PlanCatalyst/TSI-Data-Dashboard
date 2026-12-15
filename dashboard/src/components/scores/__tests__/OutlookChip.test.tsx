import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OutlookChip } from "../OutlookChip";
import { emptyRecord, makeProjections } from "../../../test/fixtures/outlooks";

const s = makeProjections().series;

describe("OutlookChip", () => {
  it("shows the label and the chance of that outcome", () => {
    const { container } = render(<OutlookChip record={s.KEN.u5mr} />);
    expect(screen.getByText("Improving")).toBeInTheDocument();
    expect(screen.getByText("71%")).toBeInTheDocument();
    expect(container.querySelector(".chip--improving")).not.toBeNull();
  });

  it("names the leading outcome on an Uncertain chip", () => {
    const { container } = render(<OutlookChip record={s.ETH.u5mr} />);
    expect(screen.getByText("Uncertain")).toBeInTheDocument();
    expect(screen.getByText("48% better")).toBeInTheDocument();
    expect(container.querySelector(".chip--uncertain")).not.toBeNull();
  });

  it("shows Not forecast for a held-back indicator", () => {
    const { container } = render(<OutlookChip record={emptyRecord("held_back")} />);
    expect(screen.getByText("Not forecast")).toBeInTheDocument();
    expect(container.querySelector(".chip--none")).not.toBeNull();
  });

  it("shows Unavailable with the shared copy as its accessible description", () => {
    render(<OutlookChip record={s.SSD.u5mr} />);
    const chip = screen.getByText("Unavailable").closest(".chip");
    expect(chip).toHaveAttribute("title", "Forecast unavailable due to insufficient information.");
  });

  it("gives the chip a full sentence as its accessible name", () => {
    render(<OutlookChip record={s.UGA.u5mr} />);
    expect(screen.getByLabelText("Worsening: 74% chance of a lower score")).toBeInTheDocument();
  });
});
