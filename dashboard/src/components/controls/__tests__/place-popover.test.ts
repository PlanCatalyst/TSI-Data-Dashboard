import { describe, expect, it } from "vitest";

import { placePopover } from "../place-popover";

const size = { width: 320, height: 560 };
const view = { top: 48, bottom: 900, left: 0, right: 1280 };
const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height });

describe("placePopover", () => {
  it("sits left of a card in the panel on the right, clear of the card", () => {
    const card = box(880, 130, 340, 190);
    const p = placePopover(box(1186, 140, 28, 28), card, size, view);
    expect(p.left + size.width).toBeLessThanOrEqual(card.left);
    expect(p.top).toBe(140);
  });

  it("sits right of the card when there is room there", () => {
    expect(placePopover(box(300, 140, 28, 28), box(20, 130, 320, 190), size, view).left).toBe(348);
  });

  it("moves up near the bottom of the window and never goes under the header", () => {
    const low = placePopover(box(1186, 800, 28, 28), box(880, 790, 340, 190), size, view);
    expect(low.top + size.height).toBeLessThanOrEqual(view.bottom);
    const short = placePopover(box(1186, 300, 28, 28), box(880, 290, 340, 190), size, { ...view, bottom: 450 });
    expect(short.top).toBeGreaterThan(view.top);
    expect(short.top + short.maxHeight).toBeLessThanOrEqual(450);
  });

  it("goes below or above the button on a phone, limited to the space there", () => {
    const phone = { top: 48, bottom: 844, left: 0, right: 390 };
    const card = (top: number) => box(16, top, 358, 190);
    const high = box(340, 200, 28, 28);
    const below = placePopover(high, card(190), size, phone);
    expect(below.top).toBeGreaterThanOrEqual(high.bottom);
    expect(below.top + Math.min(size.height, below.maxHeight)).toBeLessThanOrEqual(phone.bottom);
    const deep = box(340, 700, 28, 28);
    const above = placePopover(deep, card(690), size, phone);
    expect(above.top).toBeGreaterThan(phone.top);
    expect(above.top + Math.min(size.height, above.maxHeight)).toBeLessThanOrEqual(deep.top);
  });
});
