import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Segmented } from "../Segmented";

const options = [
  { value: "scores" as const, label: "Scores" },
  { value: "outlook" as const, label: "Outlook", disabled: true },
];

describe("Segmented", () => {
  it("keeps a disabled option visible, marked disabled, and ignores clicks on it", () => {
    const onChange = vi.fn();
    render(<Segmented label="View" value="scores" options={options} onChange={onChange} />);
    const outlook = screen.getByRole("radio", { name: "Outlook" });
    expect(outlook).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(outlook);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("skips a disabled option with the arrow keys", () => {
    const onChange = vi.fn();
    const three = [...options, { value: "x" as const, label: "X" }];
    render(<Segmented label="View" value="scores" options={three} onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Scores" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("x");
  });
});
