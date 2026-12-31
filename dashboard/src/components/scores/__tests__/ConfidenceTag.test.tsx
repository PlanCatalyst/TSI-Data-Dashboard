import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CONFIDENCE, makeConfidenceProjections, makeProjections } from "../../../test/fixtures/outlooks";
import type { MetaConfidence, OutlookRecord } from "../../../data/contract/types";
import { ConfidenceTag } from "../ConfidenceTag";

const p = makeConfidenceProjections().series;
const text = (record: OutlookRecord | null, rules: MetaConfidence | null = CONFIDENCE) =>
  render(<ConfidenceTag record={record} rules={rules} />).container.textContent;

describe("ConfidenceTag", () => {
  it("writes the level in words with the first missed check beside it", () => {
    expect(text(p.UGA.u5mr)).toBe("Low confidence chance below 80%");
    expect(text(p.KEN.u5mr)).toBe("Medium confidence chance below 80%");
  });

  it("writes High without a reason", () => {
    expect(text(p.NGA.u5mr)).toBe("High confidence");
  });

  it("is absent for Uncertain, no forecast, and a release without confidence levels", () => {
    expect(text(p.ETH.u5mr)).toBe("");
    expect(text(p.SSD.u5mr)).toBe("");
    expect(text(null)).toBe("");
    expect(text(makeProjections().series.KEN.u5mr)).toBe("");
    expect(text(p.KEN.u5mr, null)).toBe("");
  });
});
