import { fireEvent } from "@testing-library/react";
import { expect, it } from "vitest";

import { trackInputMode } from "../input-mode";

it("marks pointer use on a press and clears it for keyboard navigation only", () => {
  const stop = trackInputMode();
  const root = document.documentElement;
  expect(root).not.toHaveAttribute("data-input");

  fireEvent.pointerDown(document.body);
  expect(root).toHaveAttribute("data-input", "pointer");
  fireEvent.keyDown(document.body, { key: "a" });
  expect(root).toHaveAttribute("data-input", "pointer");
  fireEvent.keyDown(document.body, { key: "Tab" });
  expect(root).not.toHaveAttribute("data-input");

  stop();
  fireEvent.pointerDown(document.body);
  expect(root).not.toHaveAttribute("data-input");
});
