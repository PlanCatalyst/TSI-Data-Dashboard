# Indicator outlooks (forecasting module)

Status: draft
Updated: 2026-12-30
Related: `docs/data-contract.md` §2 and §8, `src/forecasting/`, `src/forecasting/stage.py`,
`src/projections/`, `dashboard/src/data/contract/projections.ts`

## Problem

Consultants use the engine to decide where effort is most needed over the next few years. Every
page shows where a country has been, and none shows where it is heading. A forecast engine exists
(ARIMA intervals and quality gates, merged 2026-09-15), but it has never published, it reads only 10
World Bank input series, so 27 of the 28 scored indicators have no forecast path, and a backtest on
the 2026-11-03 payload found its stated 95% band contained the later value 86% of the time. The
module below makes every eligible indicator carry a three-year outlook with a tested probability,
shows it on every page, and explains the method on the About page.

| Field | |
|---|---|
| Who | Consultants comparing countries for programme planning; the About page also serves anyone checking the method |
| Problem | No forward view on any page. The existing engine covers 1 of 28 indicators and its band is too narrow (86% hit rate for a stated 95%) |
| When | Choosing between countries, or preparing a country briefing |
| Job | For a country and indicator: the likely direction over three years, how sure the estimate is, and a sentence that can be repeated in a briefing |
| User benefit | A forward view whose stated probabilities were tested against past data |
| Business benefit | Meets the forecasting requirement with a method that can be published and checked |

## Scope

| In | Out |
|---|---|
| Forecasts for all 32 published indicator series where the gates pass | Pillar and overall outlooks (phase 2: run calibrated draws through the pillar averaging) |
| Three-year outlook to a single outlook year | Horizons beyond three years after the latest data year |
| Calibrated 80% band per indicator and horizon | Models with covariates, cross-country pooling or model selection per series |
| Outlook probabilities and labels | Scenarios, what-if controls, user-adjustable model settings |
| Per-indicator publish test, held-back state | Per-reason unavailable copy (contract §8 keeps one string) |
| Map outlook view, country panel, Explore column, Compare rows | Event prediction of any kind |
| About section "How we forecast", glossary terms, decisions | |
| Public payload change, private forecast archive, refresh scorecard | |
| Track record from the second refresh onward | |

Before: no page shows a forecast; the About page says projections are off.
After: the map can switch to an outlook view for any indicator; every indicator chart in the country
panel shows the band and an outlook chip; Explore sorts by expected change; Compare shows the
outlook per indicator; the About page explains the model, the band, the labels and the test.

## Success

| Metric | Type | Today | Target | Where it is measured |
|---|---|---|---|---|
| Share of later-observed values inside the published 80% band (track record) | primary | none published | 75% to 85% | Refresh scorecard, from the second refresh after release |
| Indicators published (of 28 scored) | secondary | 1 | at least 18 | `meta.projections.indicators` |
| Backtest hit rate of the 80% band, held-out half | secondary | 74% (model as built) | 75% to 85% per published indicator | Refresh scorecard |
| Clicks from the map to an indicator's outlook for a country | secondary | not possible | 2 or fewer | Manual task check at release review |

## Risks

| Risk | Kind | Mitigation |
|---|---|---|
| Readers treat the median line as a prediction of events | business | Labels lead with probability words, the band is always drawn, the About section states the limits |
| The model is momentum only and flattens out; gain over "no change" is about 6% overall | technical | Publish test per indicator; the About page states it; the track record shows real performance |
| Most outlooks on noisy indicators read "Uncertain" (2,103 of 3,801 simulated series) | business | Shown as a real result with its share in the legend; the About page explains why |
| Source revisions change history after a forecast is published | technical | Archive every run's forecasts; the scorecard compares against the values as later published |
| Maternal mortality fails calibration (48% hit rate on the 95% band) | technical | The publish test holds back any indicator that fails. With a band factor per indicator, maternal mortality passes (80.0% held-out hit rate in the 2026-12-16 dry run) |
| Larger payload slows the first load | technical | Outlook file is fetched only when an outlook surface is opened; served gzip-compressed |

## Requirements (build)

### Method

All values come from `src/config/settings.yaml` under a new `forecast:` block. Defaults below.

| Step | Rule | Setting (default) |
|---|---|---|
| Input series | The raw value the scorer reads for each indicator, after cleaning and unit harmonisation, before scoring | |
| Eligibility | Existing gates in `src/projections/quality_gates.py` (8 observations, 8-year span, last value at most 3 years old, at most 40% gaps, not flat) | unchanged |
| Outlook year | Latest year in `meta.years` plus 3. A series whose horizon to the outlook year exceeds 4 years is unavailable | `horizon_years: 3`, `max_horizon: 4` |
| Model | ARIMA(1,1,0), no constant, maximum likelihood (statsmodels), one fit per country and series | `model: arima_1_1_0` |
| Band | Model predictive standard deviation times calibration factor k(indicator, horizon), at the 80% level | `band_level: 0.80` |
| Calibration | Rolling-origin backtest each refresh: hold out the last 4 observations of each series, fit on the rest, take k as the 80th percentile of absolute standardised error divided by 1.2816. Per indicator when it has at least 50 checks at that horizon, else pooled across indicators | `calibration_min_checks: 50` |
| Score space | Forecast median and band in raw units, then scored with the same scorer and parameters as the latest year. Scorers are monotone, so quantiles map to quantiles. Orientation still flips only at the publish boundary | |
| Probabilities | From 2,000 seeded draws of the calibrated predictive distribution, scored: P(better) = share at least `material_change` points above the latest score, P(worse) = share at least that far below, P(steady) = the rest | `material_change: 2`, `draws: 2000`, fixed seed |
| Label | Improving, Steady or Worsening when that probability is at least `likely_threshold`; otherwise Uncertain | `likely_threshold: 0.66` |
| Publish test | An indicator is published only when its held-out 80% hit rate is within 5 points of 80% and its error is no more than 10% worse than "no change". Otherwise it is held back | `hit_rate_tolerance: 0.05`, `max_error_vs_no_change: 0.10` |
| Narrowing range | An indicator is also held back when, for more than half of its countries, the range at the outlook year is narrower than at an earlier forecast year | `max_narrowing_share: 0.5` |
| Confidence | Each label except Uncertain is High, Medium or Low. Improving and Worsening have four checks: chance at least 80%, indicator error at least 5% below "no change", range at most 10 points, no change between consecutive scores in the last 10 years larger than the forecast change. High misses none, Medium one, Low two or more. Steady is High with a chance of at least 90% and a range within 10 points, Medium from 80% to 90%, otherwise Low | `confidence_*` |
| Came-true record | Each refresh repeats the forecasts of published indicators from 3, 6 and 9 years before the end of each series, 3 years ahead, and counts how often each level's label was right. Band factors and indicator errors come from the other half of the countries | `confidence_years_before: [3, 6, 9]` |

Held-out means calibration factors are fitted on one half of the countries and tested on the other,
then the halves swap.

Acceptance criteria:
- [ ] A series with 7 observations produces an unavailable record with `insufficient_observations` in the pipeline log and the shared unavailable copy in the UI.
- [ ] A series whose last observation is 2020 when the latest data year is 2024 is unavailable (horizon 7 exceeds 4).
- [ ] For a published indicator, the scorecard shows a held-out 80% hit rate between 75% and 85%.
- [ ] Maternal mortality is held back when its held-out hit rate is outside 75% to 85%, and the scorecard says which test failed.
- [ ] Re-running the forecast stage on the same inputs produces byte-identical probabilities (fixed seed).
- [ ] An indicator pinned at a score of 100 whose raw value still rises produces a forecast band, not `no_signal`.
- [ ] P(better) + P(steady) + P(worse) equals 1 within 0.001 for every published series.
- [ ] A label has a confidence level and the checks it missed; an Uncertain outlook has neither.
- [ ] An indicator whose range narrows for more than half of its countries is held back with `range_narrows`.
- [ ] On the real inputs, High came true more often than Medium, and Medium more often than Low.

### Data and storage

Public payload (read by the frontend, invariant 1):

- `/v1/projections.json` replaces the §8 row array, which has never been published, with an object
  keyed like `timeseries.json`: `series[iso3][indicator] = {status, lastYear, lastValue, years[],
  value[], lo[], hi[], p: {better, steady, worse}, outlook}`. `status` is `forecast`,
  `unavailable` or `held_back`. Every key is present on every record; absent values are `null`
  (invariant 3). Values are scores, `higher_is_better`, rounded to 1 decimal.
- `meta.projections` gains `outlookYear`, `lastObservedYear`, `horizonYears`, `bandLevel`,
  `materialChange`, `likelyThreshold`, `model`, `calibratedRunId`, and
  `indicators[key] = {status, hitRate, errorVsNoChange, checks, trackRecord}`.
- This is an additive change to `meta.json` and a shape change to a file with no consumer, so it is a
  minor bump to `schemaVersion` 1.2.0. `docs/data-contract.md` §8 is rewritten first, then the
  publisher, then the frontend (invariant 6).
- Publish order stays: `projections.json` before `meta.json`. The file is uploaded gzip-compressed
  with `Content-Encoding: gzip`.

Private (never read by the frontend):

- Each run writes its full forecast records, calibration factors and scorecard into the raw data
  store snapshot for that run (`data/store/<runId>/forecasts/`) and to the private pipeline sources
  container under `archive/forecasts/<runId>/`.
- The scorecard (`scorecard.csv`) has one row per indicator: checks, hit rate, error vs "no change",
  calibration factor per horizon, publish decision and failed test.
- Track record: from the second run onward, the scorecard also compares the archived forecasts from
  the previous run against values now observed, per indicator.

Acceptance criteria:
- [ ] `projections.json` for the 2026-11-03 inputs is under 1.65 MB uncompressed and under 300 KB compressed.
- [ ] `validate_payload` rejects a record where `lo > value`, a `forecast` record with a null band, or an `unavailable` record with a numeric value, and the upload aborts.
- [ ] After a run, the archive folder for that run holds the forecast records and `scorecard.csv`.
- [ ] No frontend code path requests anything outside `/v1/`.

### Pipeline

- Stage order: fetch, clean, score, forecast (fit, calibrate, test, score the bands), validate,
  publish.
- `runtime.run_forecasts` defaults to `true` after release.
- A failure inside the forecast stage does not block the historical refresh: the run publishes with
  `meta.projections.enabled: false`, and the last log line says `forecasts not published: <stage>
  <reason>`.
- Runtime budget: under 10 minutes for the forecast stage inside the 3-hour job (about 14,000 fits).

Acceptance criteria:
- [ ] With the forecast stage forced to raise, the run still publishes `/v1/` historical files, `meta.projections.enabled` is `false`, and the final log line names the forecast stage.
- [ ] The refresh log prints the scorecard table before the completion line.

### Map: outlook view

- A segmented control above the map switches between Scores (today's view) and Outlook.
- Outlook view adds an indicator picker grouped by pillar. It lists only indicators with a published
  forecast. Default: the last indicator picked in the session when it has a forecast, else the first
  indicator with a forecast in display order. When forecasts are on but no indicator is published,
  the Outlook segment is disabled with the release note.
- Fill by outlook label: Improving, Steady, Worsening use the outlook colour tokens; Uncertain uses a
  hatch over the null fill; no forecast uses the null fill. The legend names each class with its
  country count and states "Expected change in score, <lastObservedYear> to <outlookYear>".
- Tooltip: country, label, the three probabilities, latest score and outlook-year median with band.
- With confidence levels in the payload, Improving, Steady and Worsening each have three shades: the
  full colour for High, lighter for Medium, lightest for Low. The legend is a table with a swatch and a
  country count per label and level, then rows for Uncertain and No forecast. The tooltip adds the
  level and the first missed check; the table adds the level and every missed check. At 860 px or
  narrower the legend is below the map in both views, full width, so it does not cover the countries.
- For an indicator with `rawDirection: lower_is_better`, the legend adds "Lower is better. Worsening
  means the rate is forecast to rise."
- Without confidence levels (payloads before 1.3.0) the map keeps one colour per label.
- When `meta.projections.enabled` is false, the Outlook segment is disabled with the note "Forecasts
  are not available in this release" (it is not removed).
- The picker shows in Outlook view only. The toolbar keeps one height, so the map does not move.
- Clicking a country opens the same panel as Scores view, at the top. An Outlook section under the
  country name shows the picked indicator's card and follows the picker. Nothing scrolls on its own.
- The card is headed by its pillar and sub-domain. Pressing that path opens the sub-domain in the
  breakdown and scrolls the panel to it, where the picked indicator's card is marked.
- Outlook view always runs from the latest data year to the outlook year; the legend states that range.

Acceptance criteria:
- [ ] Switching between Scores and Outlook keeps the map position, zoom and selected country.
- [ ] Selecting a country fades the others and changes neither its fill nor its white border. Borders keep one width at every zoom.
- [ ] With u5mr picked, the legend counts add up to the number of countries drawn.
- [ ] With confidence levels, the legend shows every shade on the map, and its counts add up to the number of countries drawn.
- [ ] A payload without confidence levels shows one colour per label and no confidence text.
- [ ] Uncertain countries are distinguishable from Steady countries in greyscale.
- [ ] With projections disabled, the Outlook segment is visible, disabled and has the note.
- [ ] The indicator picker is absent in Scores view, and the toolbar height is the same in both views.
- [ ] Clicking a country in Outlook shows the picked indicator first, or says that there is no forecast and why.
- [ ] Selecting another country returns the panel to the top.
- [ ] The picked indicator's pillar and sub-domain are named above its card, and pressing them opens that place in the breakdown.

### Country panel

- The country name and overall score stay at the top of the panel while its content scrolls.
- When a published indicator has no forecast for the country, its card says "No forecast" and why:
  no data for this country, or not enough data.
- Each indicator card shows the indicator name, its source, the latest score and its year, "Forecast
  to" the outlook year with the outlook label, and a chart at about 70% of the card width.
- The chart of a published forecast runs from 2 years before the latest score to the outlook year. The
  forecast years sit on a tinted area headed "Forecast", with the 80% band, the dashed median and the
  outlook-year score. The y axis spans at least 10 points, so a small change does not look large.
- Under the chart, a tag gives the confidence level in words and the first check the forecast missed.
  Uncertain has no tag.
- An info button on the card opens a pop-over with the meaning of the label, the scores, the 80% range,
  the three chances, a chart of all years, the unit, the source and the About link.
- The pillar trend chart drops forecast bands until pillar outlooks ship. The current pillar band is
  the mean of indicator bounds, which is not a valid band for a mean.
- An info button beside the pillar trend chart explains the dashed median and the 80% band, with a
  link to the About section.

Acceptance criteria:
- [ ] The info pop-over sits beside its card where there is room, otherwise below or above the button, and always stays inside the frame.
- [ ] For a country with a held-back indicator, that chart shows history only with a "Not forecast" tag, and its pop-over has the line "This indicator is not forecast", linking to the About section.
- [ ] A published forecast's card names its forecast years and shows no chance, range or unit until the info button is pressed.
- [ ] The card of a rated forecast shows its confidence level and first reason; its pop-over lists every reason and links to how confidence is rated.
- [ ] The pillar trend chart draws no band.

### Explore

- New Outlook columns after Trend: label chip, the leading chance (better, steady or worse), and
  expected change to the outlook year.
- The column sorts by expected change (outlook-year median minus latest score). Unavailable and held
  back sort last in both directions, like nulls today.
- The column follows the indicator picker in the side column, which lists only indicators with a
  published forecast; without one picked, it uses the indicator chosen on the map in this session
  when it has a forecast, else the first indicator with a forecast in display order.

Acceptance criteria:
- [ ] The outlook cell shows the confidence level and the first reason under the label chip.
- [ ] Sorting the Outlook column ascending lists the largest expected declines first, with no-forecast rows last.

### Compare

- Under the pillar trend grid, an outlook table: one row per indicator with a published forecast,
  grouped by pillar, one column per selected country, each cell a label chip and leading
  probability. Held-back indicators have no row, and a pillar with none published has no heading.
  A line under the table gives the number of indicators not forecast in this release, with a link to
  the About section.

Acceptance criteria:
- [ ] Each cell shows the confidence level and the first reason under the label chip.
- [ ] With 5 countries selected at 400 px width, the table scrolls horizontally inside its container and the page does not.

### About: "How we forecast"

- New section `forecasting`, placed after `missing-data`. Blocks: the model in four steps, the band
  and how it is calibrated, what each label means, how confidence is rated, the publish test, the
  track record, what the method cannot do.
- Visual: the interactive explainer (pick an example series, move the momentum value, show the band
  as built and calibrated), the label scale, and the per-indicator table from
  `meta.projections.indicators`.
- Confidence: a block and a visual with the checks, how often each level came true, and one published
  forecast worked through. The example is the Improving or Worsening forecast that misses the most
  checks, then the first by country name. All three read `meta.projections.confidence` and the
  forecast file, and none shows for a release without confidence levels.
- Glossary adds Outlook, Confidence, Outlook year, Forecast band, Calibration, Material change, Held back, Track
  record.
- The `projections-off` decision and the "Why projections are off" detail block are replaced by
  method decisions written as system facts.
- Every number in the section comes from `meta.projections`; none is typed into the content files.

Acceptance criteria:
- [ ] `npm run check:about` passes with the new section.
- [ ] The confidence thresholds, results and example come from the published data; a changed threshold shows with no content edit.
- [ ] Changing `likely_threshold` in settings and re-running changes the threshold shown in the About section with no content edit.

### States

| State | Where | What the user sees |
|---|---|---|
| Loading | Any outlook surface on first open | Reserved space at final size with the loading pattern |
| Disabled release | All | Outlook controls disabled with the release note |
| Held back indicator | Country panel charts, Compare note | "Not forecast" with an About link; never offered in a picker or given a Compare row |
| Unavailable series | One country and indicator | "Forecast unavailable due to insufficient information." |
| Uncertain | Map, chips | Hatch fill, "Uncertain" chip with the leading probability |
| Fetch error | Any outlook surface | Scores keep working; outlook shows the error state with retry |

### Non-functional (build)

- Performance: first map load unchanged; outlook view ready within 1 s of the file arriving on a
  mid-range laptop.
- Failure: the historical dashboard works when `projections.json` fails to load.
- Accessibility: WCAG 2.2 AA; label text alongside every colour; hatch for Uncertain; the map
  outlook has a table alternative.
- Security and data: public aggregate country statistics only; no personal data. The archive lives
  in the private container with the same access as the ND-GAIN sources.

## Launch and rollback (build)

| | |
|---|---|
| Release | All users, behind `runtime.run_forecasts` and `meta.projections.enabled` |
| Depends on | Contract §8 rewrite first; refresh job provisioned for the track record |
| Rollback | Set `runtime.run_forecasts: false` and re-run; the frontend hides outlook surfaces. Archived forecasts stay in the private container |
| Measured after | Scorecard on each refresh; track record from the second refresh |

## Settled choices

| Choice | Value | Reason | Alternative | Revisit when |
|---|---|---|---|---|
| Band level shown to readers | 80% | Calibrates to target on held-out data (77% to 79% after widening) and stays narrow enough to read on a 0 to 100 scale | 95%, which needs a 1.5x to 1.75x widening and still reaches only 94% | The track record falls outside 75% to 85% for two refreshes |
| Material change threshold | 2 score points over three years | Separates a real move from scoring noise; smaller moves read as Steady | 1 point, which labels more series but flips labels between refreshes | Label flips between refreshes exceed 20% of published series |
