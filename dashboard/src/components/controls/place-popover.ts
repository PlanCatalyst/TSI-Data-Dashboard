type Box = { top: number; bottom: number; left: number; right: number };
type Place = { top: number; left: number; maxHeight: number };

/** Space between the pop-over and what it explains, and between it and the edge of the window. */
const GAP = 8;

/**
 * Where a pop-over goes. Beside `anchor`, the card or section it explains, so
 * it covers neither the card nor its button: right first, then left. Without
 * room on either side it goes below or above the button, whichever has more
 * room, and scrolls when it is taller than that room. `view` is the part of the
 * window under the site header.
 */
export function placePopover(button: Box, anchor: Box, size: { width: number; height: number }, view: Box): Place {
  const area = { top: view.top + GAP, bottom: view.bottom - GAP, left: view.left + GAP, right: view.right - GAP };
  const toRight = anchor.right + GAP;
  const toLeft = anchor.left - GAP - size.width;

  if (toRight + size.width <= area.right || toLeft >= area.left) {
    const maxHeight = area.bottom - area.top;
    const height = Math.min(size.height, maxHeight);
    return {
      left: toRight + size.width <= area.right ? toRight : toLeft,
      top: Math.max(area.top, Math.min(button.top, area.bottom - height)),
      maxHeight,
    };
  }

  const left = Math.max(area.left, Math.min(button.right - size.width, area.right - size.width));
  const below = area.bottom - (button.bottom + GAP);
  const above = button.top - GAP - area.top;
  if (size.height <= below || below >= above) return { left, top: button.bottom + GAP, maxHeight: below };
  return { left, top: button.top - GAP - Math.min(size.height, above), maxHeight: above };
}
