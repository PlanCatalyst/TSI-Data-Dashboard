import { describe, expect, it } from "vitest";

import { DECISIONS, GLOSSARY, SECTIONS, resolveAnchor } from "..";
import { ABOUT_FORECASTING_ANCHOR } from "../../../data/contract/projections";
import { FORECAST_FACT_KEYS } from "../../../app/routes/about/facts";
import { LABEL_SCALE, section as forecasting } from "../s10-forecasting";

const FORECAST_FACT = new RegExp(`\\{(${FORECAST_FACT_KEYS.join("|")})\\}`);

describe("About section: How we forecast", () => {
  it("sits right after missing-data in the section order", () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(ids.indexOf("forecasting")).toBe(ids.indexOf("missing-data") + 1);
    expect(forecasting.title).toBe("How we forecast");
  });

  it("keeps section numbers 1 to n in reading order", () => {
    expect(SECTIONS.map((s) => s.number)).toEqual(SECTIONS.map((_, i) => i + 1));
  });

  it("is reachable at the anchor the rest of the app links to", () => {
    expect(resolveAnchor(ABOUT_FORECASTING_ANCHOR)?.section.id).toBe("forecasting");
  });

  it("has the seven method blocks", () => {
    expect(forecasting.detail.map((b) => b.heading)).toEqual([
      "The model in four steps",
      "The band and how it is calibrated",
      "What each label means",
      "How confidence is rated",
      "The publish test",
      "The track record",
      "What the method cannot do",
    ]);
  });

  it("types no method number into its copy", () => {
    const strings = [
      ...forecasting.answer,
      ...(forecasting.answerWhenOff ?? []),
      ...forecasting.detail.flatMap((b) => [b.heading, ...b.body]),
      ...LABEL_SCALE.flatMap((r) => [r.rule, r.plain]),
    ];
    for (const s of strings) expect(s).not.toMatch(/\d/);
  });

  it("has copy for a release without forecasts that quotes no forecast setting", () => {
    expect(forecasting.answerWhenOff?.length).toBeGreaterThan(0);
    for (const p of forecasting.answerWhenOff ?? []) expect(p).not.toMatch(FORECAST_FACT);
    for (const r of LABEL_SCALE) expect(r.plain).not.toMatch(FORECAST_FACT);
    for (const b of forecasting.detail) {
      expect(b.body.some((p) => !FORECAST_FACT.test(p))).toBe(true);
    }
  });
});

describe("Glossary and decisions for forecasting", () => {
  it("adds the seven forecasting terms", () => {
    const terms = GLOSSARY.map((g) => g.term);
    for (const t of ["Outlook", "Outlook year", "Forecast band", "Calibration", "Material change", "Held back", "Track record"]) {
      expect(terms).toContain(t);
    }
  });

  it("defines Confidence and links it to the block that explains it", () => {
    expect(GLOSSARY.find((g) => g.term === "Confidence")?.section).toBe("forecast-confidence");
  });

  it("names every part of the publish test, the range test included", () => {
    const test = forecasting.detail.find((b) => b.id === "forecast-test")!.body.join(" ");
    expect(test).toMatch(/three/);
    expect(test).toMatch(/range/);
    expect(DECISIONS.find((d) => d.id === "forecast-publish-test")!.decision).toMatch(/three tests/);
  });

  it("has no projections-off decision and no section rests on it", () => {
    expect(DECISIONS.find((d) => d.id === "projections-off")).toBeUndefined();
    for (const s of SECTIONS) expect(s.provenance.decisionIds).not.toContain("projections-off");
  });

  it("records the method decisions against the forecasting section", () => {
    const ids = DECISIONS.filter((d) => resolveAnchor(d.section)?.section.id === "forecasting").map((d) => d.id);
    expect(ids).toEqual(
      expect.arrayContaining(["forecast-band-level", "forecast-material-change", "forecast-momentum-model", "forecast-publish-test"]),
    );
    for (const id of ids) expect(forecasting.provenance.decisionIds).toContain(id);
  });

  it("drops the old block that said projections are off", () => {
    const missing = SECTIONS.find((s) => s.id === "missing-data")!;
    expect(missing.detail.map((b) => b.heading)).not.toContain("Why projections are off");
    expect(missing.answer.join(" ")).not.toMatch(/switched projections off/);
  });
});
