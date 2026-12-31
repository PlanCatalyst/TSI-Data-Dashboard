// Shared pieces of the map's outlook view and the country panel.
//
// Map fill for each outlook class (design system tokens --o-*). Uncertain is
// a hatch pattern over the null fill, so it differs from Steady in greyscale;
// the pattern lives inside the map's SVG and its url is passed in.
import type { OutlookClass } from "../../data/contract/projections";
import type { OutlookConfidence } from "../../data/contract/types";

export const OUTLOOK_SOLID_FILL: Record<Exclude<OutlookClass, "uncertain">, string> = {
  improving: "var(--o-better)",
  steady: "var(--o-steady)",
  worsening: "var(--o-worse)",
  none: "var(--o-null)",
};

/** Lighter shades of a direction for Medium and Low confidence; High keeps the full colour. */
const SHADE_FILL: Partial<Record<OutlookClass, Record<"medium" | "low", string>>> = {
  improving: { medium: "var(--o-better-medium)", low: "var(--o-better-low)" },
  steady: { medium: "var(--o-steady-medium)", low: "var(--o-steady-low)" },
  worsening: { medium: "var(--o-worse-medium)", low: "var(--o-worse-low)" },
};

export function outlookFill(cls: OutlookClass, hatchUrl: string, confidence: OutlookConfidence | null = null): string {
  if (cls === "uncertain") return hatchUrl;
  const shade = confidence === "medium" || confidence === "low" ? SHADE_FILL[cls]?.[confidence] : undefined;
  return shade ?? OUTLOOK_SOLID_FILL[cls];
}

