import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { InfoPopover } from "../InfoPopover";

function setup() {
  render(
    <>
      <InfoPopover label="Details for ND-GAIN" title="ND-GAIN">
        <a href="#first">First</a>
        <a href="#last">Last</a>
      </InfoPopover>
      <p>Outside</p>
    </>,
  );
  return screen.getByRole("button", { name: "Details for ND-GAIN" });
}

describe("InfoPopover", () => {
  it("shows its content only after a press, and moves focus into it", () => {
    const button = setup();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "ND-GAIN" });
    expect(dialog).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  it("closes on Escape and returns focus to the button", () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes on a second press and on a press outside, and stays open for a press inside", () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole("link", { name: "First" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByText("Outside"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when Tab leaves the last link, so focus continues from the button", () => {
    const button = setup();
    fireEvent.click(button);
    screen.getByRole("link", { name: "Last" }).focus();
    fireEvent.keyDown(screen.getByRole("link", { name: "Last" }), { key: "Tab" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("closes when the page or a panel scrolls, so it never sits away from its button", () => {
    const button = setup();
    fireEvent.click(button);
    fireEvent.scroll(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.scroll(document);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
