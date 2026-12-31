import type { OutlookClass } from "../../data/contract/projections";
import type { SectionContent } from "./types";

/**
 * "How we forecast": the method behind the indicator outlooks. Every method
 * number (band level, outlook year, thresholds, test limits, model name) is a
 * {fact} read from meta.projections at render time, so a settings change
 * shows here with no content edit. check:about rejects any digit in this
 * file's copy.
 */

export const section: SectionContent = {
  id: "forecasting",
  number: 10,
  title: "How we forecast",
  keywords: [
    "forecast",
    "forecasting",
    "outlook",
    "projection",
    "band",
    "range",
    "calibration",
    "momentum",
    "arima",
    "improving",
    "steady",
    "worsening",
    "uncertain",
    "held back",
    "not forecast",
    "track record",
    "chance",
    "probability",
    "confidence",
    "high confidence",
    "low confidence",
  ],
  answer: [
    "For each country and indicator with enough recent data, we extend the recent movement of the series to {outlookYear}. The [[forecast-band|forecast band]] is the range that held the later value {bandLevel} of the time when we tested the same method on past years.",
    "The [[outlook]] label names the likely direction. It reads Improving, Steady or Worsening only when that outcome has a chance of {likelyThreshold} or more. Otherwise it reads Uncertain.",
  ],
  answerWhenOff: [
    "Forecasts are not in this release. This section explains the method we use when they are published.",
    "For each country and indicator with enough recent data, we extend the recent movement of the series a few years ahead. We draw a [[forecast-band|forecast band]] that was tested against past years. The [[outlook]] label names the likely direction only when that direction is likely enough to call.",
  ],
  detail: [
    {
      id: "forecast-model",
      heading: "The model in four steps",
      body: [
        "First, we take the raw values behind each score, after cleaning and before scoring. The series must pass the quality checks in ((missing-data|When data is missing)). A series that fails one has no forecast.",
        "Second, we fit one model to each country and indicator. The model assumes that each year's change is a fixed share of the previous year's change. We call that share the momentum. With momentum near zero, the forecast stays close to the latest value. With momentum near one, last year's change repeats almost in full. A negative momentum reverses part of each change.",
        "The model is {modelName}, fitted to each series on its own with no constant term. It has no inputs other than the series itself.",
        "Third, we forecast every year up to the [[outlook-year|outlook year]]. A series whose last value is too old for that year has no forecast.",
        "The outlook year is {outlookYear}, which is {horizonYears} after the latest data year, {lastObservedYear}. A series whose last value is more than {maxHorizon} before {outlookYear} has no forecast.",
        "Fourth, we score the forecast with the same rule and benchmark as the published score. The band and the median line are on the same scale as the score, and a higher score is better.",
      ],
    },
    {
      id: "forecast-calibration",
      heading: "The band and how it is calibrated",
      body: [
        "The model gives its own range for each forecast year. When we tested it on past years, that range was too narrow. The later value fell outside it more often than the model said it would.",
        "At each update we [[calibration|calibrate]] the band. For every series we hide the most recent values, fit the model on the earlier ones, forecast the hidden years and measure the error. We then widen the band for each indicator and each number of years ahead until it held the hidden values as often as its stated level. An indicator with too few tests uses a factor pooled across all indicators.",
        "We fit the widening on half of the countries and test it on the other half, then swap the halves. The hit rates in the table above come from the half that the widening was not fitted on.",
        "The published band level is {bandLevel}. In the tests above, the later value fell inside the band about that share of the time.",
      ],
    },
    {
      id: "forecast-labels",
      heading: "What each label means",
      body: [
        "We draw many possible outcomes from the calibrated forecast for the outlook year and score each one. Each outcome counts as better, steady or worse against the latest score.",
        "Better means at least {materialChange} above the latest score by {outlookYear}. Worse means at least {materialChange} below it. Steady covers everything in between, so a change smaller than the [[material-change|material change]] counts as steady.",
        "The label is Improving, Steady or Worsening when that outcome has a chance of {likelyThreshold} or more. Otherwise the label is Uncertain. A label shows the chance of its own outcome. Uncertain shows the chance of the most likely outcome.",
        "Uncertain is a real result. It means no single outcome is likely enough to call. It is common for indicators whose values move a lot from year to year.",
      ],
    },
    {
      id: "forecast-confidence",
      heading: "How confidence is rated",
      body: [
        "The [[confidence]] level says how much an Improving, Steady or Worsening label can be relied on. It is High, Medium or Low. Uncertain has no level because it names no direction.",
        "An Improving or Worsening label has four checks. The chance of the label is {confidenceMinChance} or more. In tests on past years, the indicator's average error was at least {confidenceMinGain} smaller than that of a forecast of no change. The range at the outlook year is {confidenceMaxRange} or less. In the last {confidenceRecentYears}, the score did not move more between two published years than it is forecast to move. High misses none of the four, Medium misses one, and Low misses two or more.",
        "A Steady label has two checks. For High, its chance is {confidenceSteadyChance} or more and its range is {confidenceMaxRange} or less. For Medium, the range is within the same limit and the chance is lower, but still {confidenceMinChance} or more. Every other Steady label is Low.",
        "We tested the levels on past years. We made each forecast again from {confidenceYearsBefore} before the end of its series and compared the label with the value published later. The label was right for {confidenceHighShare} of High, {confidenceMediumShare} of Medium and {confidenceLowShare} of Low forecasts.",
      ],
    },
    {
      id: "forecast-test",
      heading: "The publish test",
      body: [
        "Forecasts are more accurate for some indicators than for others, so we test each indicator before we publish its forecasts.",
        "An indicator passes when three things are true. On the countries the calibration was not fitted on, its band held the later value between {hitRateLow} and {hitRateHigh} of the time. On the same countries, its average error is no more than {maxErrorVsNoChange} larger than the error of a forecast that assumes no change. For at least half of the countries, its range at the outlook year is no narrower than in any earlier forecast year.",
        "An indicator that fails is [[held-back|held back]]. An indicator with too few past values to test is also held back. Every country shows \"Not forecast\" for it, with a link to this section. The table above lists the result for each indicator.",
        "Within a published indicator, one country's series can still have no forecast if it fails a quality check. That country shows that its forecast is unavailable.",
        "This release publishes forecasts for {forecastPublished} of {forecastIndicators} indicators.",
      ],
    },
    {
      id: "forecast-track-record",
      heading: "The track record",
      body: [
        "From the second update after forecasts start, we compare the outlooks published in the previous update with the values published since. The [[track-record|track record]] column in the table shows the share of those values that fell inside the band, and how many values it is based on.",
        "Until that comparison is possible, the column reads \"From the next update\".",
        "A track record close to {bandLevel} means the band has the right width. If the track record is outside {hitRateLow} to {hitRateHigh} for two updates in a row, we review the band level.",
      ],
    },
    {
      id: "forecast-limits",
      heading: "What the method cannot do",
      body: [
        "The model uses only each series' own past values. It has no information about policies, funding, conflicts, elections or disasters, so it cannot predict events or their effects.",
        "There are no scenarios or what-if settings. Every reader sees the same forecast.",
        "Outlooks are per indicator. Pillar and overall outlooks are not published yet, because averaging the bands of several indicators does not give a valid band for their average.",
        "A forecast describes where a series is likely to go if its recent movement continues. It does not measure the effect of any programme.",
        "We never repeat the last value forward to fill a gap. A series without a forecast shows no forecast.",
      ],
    },
  ],
  dashboardLink: { label: "Open the map", to: "/map" },
  provenance: {
    updated: "2026-12-30",
    decisionIds: ["forecast-band-level", "forecast-material-change", "forecast-momentum-model", "forecast-publish-test"],
  },
};

/**
 * The label scale in the section's visual. `rule` quotes the live settings and
 * is shown when the release has forecasts; `plain` quotes none and is shown
 * when it does not.
 */
export const LABEL_SCALE: { id: string; outlook: OutlookClass; chip: string; rule: string; plain: string }[] = [
  {
    id: "improving",
    outlook: "improving",
    chip: "Improving",
    rule: "The chance of a score at least {materialChange} higher in {outlookYear} is {likelyThreshold} or more.",
    plain: "A higher score by the outlook year is likely enough to call.",
  },
  {
    id: "steady",
    outlook: "steady",
    chip: "Steady",
    rule: "The chance of a score within {materialChange} of the latest score in {outlookYear} is {likelyThreshold} or more.",
    plain: "Little change by the outlook year is likely enough to call.",
  },
  {
    id: "worsening",
    outlook: "worsening",
    chip: "Worsening",
    rule: "The chance of a score at least {materialChange} lower in {outlookYear} is {likelyThreshold} or more.",
    plain: "A lower score by the outlook year is likely enough to call.",
  },
  {
    id: "uncertain",
    outlook: "uncertain",
    chip: "Uncertain",
    rule: "No outcome reaches a chance of {likelyThreshold}. The band is too wide to call a direction.",
    plain: "No outcome is likely enough to call. The band is too wide to call a direction.",
  },
  {
    id: "held-back",
    outlook: "none",
    chip: "Not forecast",
    rule: "The indicator failed the publish test or has too few past values to test, so no country has a forecast for it.",
    plain: "The indicator failed the publish test or has too few past values to test, so no country has a forecast for it.",
  },
  {
    id: "unavailable",
    outlook: "none",
    chip: "Unavailable",
    rule: "This country's series failed a quality check, or its last value is more than {maxHorizon} before {outlookYear}.",
    plain: "This country's series failed a quality check, or its last value is too old.",
  },
];

/** Copy for the interactive explainer and the per-indicator table. */
export const FORECAST_VISUAL_COPY = {
  explainerLead:
    "Pick an example series and move the momentum. The dashed line is the forecast median. The shaded range is the band, as the model gives it or after calibration. The pale orange strip is the steady range around the latest score.",
  illustrative:
    "Illustrative series made up for this example. Its widening factor is also an example. The real factor is set for each indicator at each update.",
  tableLead:
    "An indicator is published when its hit rate is between {hitRateLow} and {hitRateHigh} and its error is no more than {maxErrorVsNoChange} above a forecast of no change. For at least half of its countries, its range must also not get narrower for later years.",
  confidenceLead:
    "Each Improving, Steady or Worsening label has a [[confidence]] level. The level depends on how many of these checks the forecast passes.",
  cameTrueLead:
    "We made each forecast again from {confidenceYearsBefore} before the end of its series. The table gives the share of labels that were right, and how many we tested.",
  exampleLead: "This is one of the Improving or Worsening forecasts in this release that miss the most checks.",
  off: "The method is described in the text above and in the detail below.",
} as const;
