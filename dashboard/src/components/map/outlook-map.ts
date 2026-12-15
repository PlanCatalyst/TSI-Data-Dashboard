// Shared pieces of the map's outlook view and the country panel.
//
// Map fill for each outlook class (design system tokens --o-*). Uncertain is
// a hatch pattern over the null fill, so it differs from Steady in greyscale;
// the pattern lives inside the map's SVG and its url is passed in.
import type { OutlookClass } from "../../data/contract/projections";

export const OUTLOOK_SOLID_FILL: Record<Exclude<OutlookClass, "uncertain">, string> = {
  improving: "var(--o-better)",
  steady: "var(--o-steady)",
  worsening: "var(--o-worse)",
  none: "var(--o-null)",
};

export function outlookFill(cls: OutlookClass, hatchUrl: string): string {
  return cls === "uncertain" ? hatchUrl : OUTLOOK_SOLID_FILL[cls];
}

