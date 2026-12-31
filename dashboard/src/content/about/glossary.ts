import type { GlossaryEntry } from "./types";

/** Terms shown with a hover definition wherever the page writes [[id]]. */
export const GLOSSARY: GlossaryEntry[] = [
  {
    id: "need",
    term: "Need",
    definition:
      "How much room a country has to improve on an indicator. A score near 100 means low need and a score near 0 means severe need, so higher scores mean lower need.",
    section: "reading-a-score",
  },
  {
    id: "benchmark",
    term: "Benchmark",
    definition:
      "The value we chose as good enough for one indicator, for example 40 tuberculosis cases per 100,000 people. Scores measure distance from it.",
    section: "scoring",
  },
  {
    id: "clamp",
    term: "Clamp",
    definition:
      "Cutting a score off at 0 or 100 so that it stays on the scale. An earlier rule gave every country past a benchmark the top score. The soft floor replaced it.",
    section: "the-rule",
  },
  {
    id: "soft-floor",
    term: "Soft floor",
    definition:
      "The scoring rule for countries past a benchmark. The benchmark scores 75 and better countries spread between 75 and 100, so their ranking and trends stay visible.",
    section: "the-soft-floor",
  },
  {
    id: "basket",
    term: "Basket",
    definition:
      "The set of indicators that count toward a pillar: those with a value in the last five years of the series. A year is scored only when 75% of the basket is present.",
    section: "basket",
  },
  {
    id: "pillar",
    term: "Pillar",
    definition:
      "One of the seven top-level groups of indicators, such as Healthcare or Climate adaptation. A pillar score is the basket average of its indicators.",
    section: "structure",
  },
  {
    id: "subdomain",
    term: "Subdomain",
    definition:
      "A smaller group inside a pillar, such as Nutrition inside Healthcare. There are 17 in total.",
    section: "structure",
  },
  {
    id: "indicator",
    term: "Indicator",
    definition:
      "One measured thing, such as tuberculosis incidence or access to electricity, from one source.",
    section: "scoring",
  },
  {
    id: "indicator-status",
    term: "Indicator status",
    definition:
      "Why an indicator has no score for a country: out of scope (the measure does not apply) or incomplete data (it applies, but an input is missing).",
    section: "blank-kinds",
  },
  {
    id: "sdg-series",
    term: "SDG series",
    definition:
      "A data series from the UN Sustainable Development Goals database, identified by a code such as SH_TBS_INCD for tuberculosis incidence.",
  },
  {
    id: "iso3",
    term: "ISO3",
    definition:
      "The three-letter country code, such as BRA for Brazil. Every file in the dashboard joins countries on this code.",
    section: "published-files",
  },
  {
    id: "snapshot",
    term: "Snapshot",
    definition:
      "One complete published set of data files, identified by a run id. The dashboard always shows one whole snapshot, never a mix.",
    section: "release",
  },
  {
    id: "outlook",
    term: "Outlook",
    definition:
      "The likely direction of one indicator's score for one country by the outlook year: Improving, Steady, Worsening or Uncertain, shown with the chance of that outcome.",
    section: "forecast-labels",
  },
  {
    id: "confidence",
    term: "Confidence",
    definition:
      "How much an outlook label can be relied on: High, Medium or Low. It depends on the chance of the label, the width of the range, the indicator's error in tests on past years and recent changes in the score.",
    section: "forecast-confidence",
  },
  {
    id: "outlook-year",
    term: "Outlook year",
    definition:
      "The last year a forecast covers. It is the latest year of data plus a fixed number of years, and it is the same for every indicator in a release.",
    section: "forecast-model",
  },
  {
    id: "forecast-band",
    term: "Forecast band",
    definition:
      "The shaded range around a forecast. It is set so that, in tests on past years, the later value fell inside it as often as the stated level says.",
    section: "forecasting",
  },
  {
    id: "calibration",
    term: "Calibration",
    definition:
      "Widening the forecast band until, in tests on past years, it contained the later value as often as it claims to. It is repeated at each update.",
    section: "forecast-calibration",
  },
  {
    id: "material-change",
    term: "Material change",
    definition:
      "The smallest change in score by the outlook year that counts as better or worse. A smaller change counts as steady.",
    section: "forecast-labels",
  },
  {
    id: "held-back",
    term: "Held back",
    definition:
      "An indicator whose forecasts failed the publish test on past years, or that has too few past values to test. It has no forecast for any country, and each country shows \"Not forecast\" for it.",
    section: "forecast-test",
  },
  {
    id: "track-record",
    term: "Track record",
    definition:
      "How the outlooks from the previous update turned out once newer values were published: the share of those values that fell inside the band.",
    section: "forecast-track-record",
  },
  {
    id: "null",
    term: "Missing value",
    definition:
      "No observation. It is stored as empty, never as zero, and shown as a dash.",
    section: "dash",
  },
];

export function glossaryById(id: string): GlossaryEntry | undefined {
  return GLOSSARY.find((g) => g.id === id);
}
