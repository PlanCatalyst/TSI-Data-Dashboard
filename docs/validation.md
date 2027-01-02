# Validation: indicator outlooks (schemaVersion 1.3.0)

Every acceptance criterion in `docs/spec-forecasting.md`, the test that covers it, and its result.
Python tests run with `.venv/bin/python -m pytest -q`; frontend tests with `cd dashboard && npm test`.
Tests marked "real data" read `<TSI_REAL_DATA_DIR>/interim/validated/` and skip when it is absent, as in CI.

## Results

| Check | Result |
|---|---|
| `.venv/bin/python -m pytest -q` | 312 passed; the 5 real-data tests skip without the scored CSVs, as in CI |
| Real-data tests with `TSI_REAL_DATA_DIR` set | 5 passed at the 1,650,000-byte raw budget |
| `npm test` | 32 files, 282 tests passed |
| `npx tsc -b`, `npm run lint:tokens`, `npm run lint:components`, `npm run check:about`, `npm run build` | All pass |
| `docker build --tag tsi-pipeline:ci .` | Pass |

## Criteria

| Area | Criterion | Test | Result |
|---|---|---|---|
| Method | A series with 7 observations is unavailable with `insufficient_observations` in the pipeline log | `tests/forecasting/test_engine.py::test_seven_observations_is_unavailable_and_logged` | Pass |
| Method | The same series shows the shared unavailable copy in the UI | `OutlookChip.test.tsx` "shows Unavailable with the shared copy", `MapDetailPanel.test.tsx` "shows the shared unavailable line" | Pass |
| Method | Last observation 2020 with latest year 2024 is unavailable (horizon 7 over 4) | `test_engine.py::test_last_observation_2020_is_unavailable_beyond_max_horizon` | Pass |
| Method | A published indicator's held-out hit rate is between 75% and 85% | `tests/forecasting/test_real_data.py::test_published_indicators_have_hit_rate_in_band` (real data); rule in `test_calibration.py::test_publish_decision_rules` | Pass |
| Method | An indicator whose range narrows for more than half of its countries is held back with `range_narrows` | `test_calibration.py::test_indicator_whose_range_narrows_is_held_back`, `test_engine.py::test_indicator_whose_range_narrows_is_held_back_for_every_country`, `test_real_data.py::test_no_published_range_narrows_for_most_countries` (real data) | Pass. Maternal mortality narrows for 194 of 194 countries; the next highest is renewable energy at 9.5% |
| Method | A label has a confidence level and the checks it missed; an Uncertain outlook has neither | `tests/forecasting/test_confidence.py` (9 tests), `test_engine.py::test_every_labelled_forecast_has_a_confidence_level` | Pass |
| Method | On the real inputs, High came true more often than Medium, and Medium more often than Low | `test_real_data.py::test_higher_confidence_came_true_more_often` (real data) | Pass |
| Data | The pipeline stops when a source changes the text or units of a series, or its values leave the reviewed scale | `tests/clean/test_source_series.py` (11 tests) | Pass |
| Data | Each indicator name and unit agrees with the source text | `tests/indicators/test_names_match_source.py` | Pass |
| Data | Validation rejects a confidence level that disagrees with its record | `tests/projections/test_validate_payload.py::test_rejects_confidence_that_disagrees_with_the_record` | Pass |
| Method | Re-running on the same inputs gives byte-identical probabilities | `test_engine.py::test_rerun_gives_byte_identical_probabilities`, `::test_parallel_fits_give_identical_probabilities` | Pass |
| Method | A score pinned at 100 whose raw value rises gets a band, not `no_signal` | `test_engine.py::test_pinned_score_with_rising_raw_value_gets_a_band`, `test_quality_gates.py::test_no_signal_is_tested_on_raw_values_only` | Pass |
| Method | Better + steady + worse = 1 within 0.001 for every published series | `test_engine.py::test_forecast_records_are_well_formed`, `test_real_data.py::test_chances_sum_to_one_for_every_published_series` (real data) | Pass |
| Data | `projections.json` under 1.65 MB raw and 300 KB gzip on the real inputs | `test_real_data.py::test_payload_size_budget` (real data) | Pass: 1,561,935 bytes raw, 135,562 bytes gzip |
| Data | Validation rejects `lo > value`, a forecast with a null band, an unavailable record with a value, and the upload aborts | `tests/projections/test_validate_payload.py` (12 tests), `tests/upload/test_publish_projections.py::test_invalid_projection_record_aborts_whole_upload` | Pass |
| Data | After a run the archive folder holds the records and `scorecard.csv` | `tests/forecasting/test_stage.py::test_archive_folder_holds_records_calibration_and_scorecard`, `::test_archive_uploaded_under_private_prefix` | Pass |
| Data | No frontend code path requests anything outside `/v1/` | `loaders.test.ts` "fetches projections.json from the same /v1 base"; invariant 1 | Pass (unit level) |
| Pipeline | With the forecast stage forced to raise, history publishes, `enabled` is false and the last line names the forecast stage | `tests/forecasting/test_pipeline.py::test_forecast_failure_still_publishes_history_with_projections_disabled`, `::test_projection_validation_failure_inside_stage_disables_forecasts` | Pass |
| Pipeline | The refresh log prints the scorecard table before the completion line | `test_pipeline.py::test_successful_run_prints_scorecard_before_completion_line` | Pass |
| Map | Selecting a country fades the others and keeps one border width | `MapPage.test.tsx` "highlights the selected country by fading the others" | Pass |
| Map | Switching Scores and Outlook keeps position, zoom and selected country | `MapPage.test.tsx` "keeps the map position, zoom and selected country" | Pass |
| Map | With u5mr picked, legend counts add up to the countries drawn | `MapPage.test.tsx` "legend counts add up", `projections.test.ts` `outlookLegendCounts` | Pass |
| Map | Uncertain is distinguishable from Steady in greyscale | `MapPage.test.tsx` "fills Uncertain countries with the hatch pattern", browser check 2 | Pass |
| Map | With projections disabled, the Outlook segment is visible, disabled and has the note | `MapPage.test.tsx` "with projections disabled", `Segmented.test.tsx` | Pass |
| Map | The Outlook picker lists only indicators with a published forecast | `MapPage.test.tsx` "lists only indicators with a published forecast in the picker", `projections.test.ts` `forecastIndicators`, browser check 5 | Pass |
| Map | Entering Outlook with an indicator that has no forecast switches to the first one that does | `MapPage.test.tsx` "switches to the first indicator with a forecast", `projections.test.ts` `defaultOutlookIndicator`, browser check 5 | Pass |
| Map | With forecasts on but no indicator published, the Outlook segment is disabled with the note | `MapPage.test.tsx` "disables the Outlook segment when no indicator has a published forecast", `projections.test.ts` `outlooksAvailable` | Pass |
| Map | Clicking a country in Outlook shows the picked indicator first and follows the picker | `MapPage.test.tsx` "shows the picked indicator first in the country panel", `MapDetailPanel.test.tsx` "shows the picked indicator's card first", browser check 4 | Pass |
| Map | The picked indicator's pillar and sub-domain are named, and pressing them opens that place in the breakdown | `MapDetailPanel.test.tsx` "names the picked indicator's pillar and sub-domain", browser check 4 | Pass |
| Map | A country with no forecast says so and why | `MapPage.test.tsx` "says there is no forecast when the country clicked has none", `MapDetailPanel.test.tsx` "says there is no forecast, and why", browser check 4 | Pass |
| Map | The indicator picker shows in Outlook only and the toolbar keeps one height | `MapPage.test.tsx` "shows the indicator picker in Outlook only", browser check 3 | Pass |
| Panel | Selecting another country returns the panel to the top; the page never scrolls on its own | `MapPage.test.tsx` "starts the panel at the top for each new country" | Pass |
| Panel | The country name stays in view while the panel scrolls (beside the map; on narrow screens the page scrolls and the name scrolls with it) | Browser check 4 | Pass |
| Map | Outlook view always covers the latest data year to the outlook year | Legend line checked in `MapPage.test.tsx` "legend counts add up"; browser check 5 (no year control exists on the map) | Pass |
| All pages | A mouse or touch press shows no focus ring; Tab and arrow keys show it | `input-mode.test.ts`; browser check of the map picker | Pass |
| Panel | The info pop-over sits beside its card and stays inside the frame and below the header | `place-popover.test.ts`; browser check in iframes 390, 980, 1240 and 1600 px wide | Pass |
| Panel | A held-back indicator's chart shows history only with a "Not forecast" tag, and its pop-over has the not-forecast line with an About link | `MapDetailPanel.test.tsx` "shows history only and a Not forecast tag" | Pass |
| Panel | A published forecast's card names its forecast years and shows no chance, range or unit until the info button is pressed | `MapDetailPanel.test.tsx` "labels the card as a forecast", "zooms the card chart"; `IndicatorChart.test.tsx`; `InfoPopover.test.tsx` | Pass |
| Panel | The pillar trend chart draws no band | `MapDetailPanel.test.tsx` "draws no band on the pillar trend chart" | Pass |
| Explore | Sorting Outlook ascending lists the largest declines first, no-forecast rows last | `ExplorePage.test.tsx` "sorts the Outlook column ascending", `projections.test.ts` `compareExpectedChange` | Pass |
| Explore | The outlook picker lists only indicators with a published forecast and never opens on a held-back session pick | `ExplorePage.test.tsx` "lists only indicators with a published forecast", browser check 5 | Pass |
| Compare | The outlook table has a row only for each indicator with a published forecast, and no heading for a pillar with none | `ComparePage.test.tsx` "has one row per indicator with a published forecast", "leaves out a held-back indicator", "leaves out a pillar heading", browser checks 5 and 6 | Pass |
| Compare | A line under the table gives the number of indicators not forecast and links to the About section | `ComparePage.test.tsx` "says how many indicators are not forecast", "has no note when every indicator is forecast", browser check 6 | Pass |
| Compare | With 5 countries at 400 px the table scrolls inside its container | `ComparePage.test.tsx` "scrolls inside its own container", "caps the sticky indicator column", browser checks 1 and 6 | Pass |
| About | `npm run check:about` passes with the new section | `npm run check:about` | Pass |
| About | Changing `likely_threshold` changes the shown threshold with no content edit | `forecasting-section.test.tsx` "shows the likely threshold from meta, and follows a change" | Pass |
| Map | Each direction has one shade per confidence level; Uncertain and No forecast do not change | `confidence-surfaces.test.tsx` "fills each direction in the shade of its level", `map-contrast.test.ts` "gets lighter from High to Medium to Low confidence", browser check 7 | Pass |
| Map | The legend shows every shade, and its counts add up to the countries drawn | `confidence-surfaces.test.tsx` "explains every shade in the legend", `confidence.test.ts` `legendConfidenceCounts`, browser check 7 | Pass |
| Map | For an indicator where a lower number is better, the legend says what Worsening means | `confidence-surfaces.test.tsx` "says what Worsening means", "leaves that line out", browser check 7 | Pass |
| Map | The tooltip has the level and the first missed check; the table has the level and every missed check | `confidence-surfaces.test.tsx` "shows the level and the first reason in the tooltip", "adds the level and every reason to the table", browser check 7 (tooltip) | Pass |
| Map | The sea has its own colour, and the country borders and the No forecast fill stand out from it by at least 1.5:1 | `map-contrast.test.ts` "the sea has its own token", "stands out from the sea" | Pass |
| Map | A country with no overall score says so and names the missing pillar | `PanelHead.test.tsx` "names the core pillar that is missing", "names every missing core pillar", browser check 7 | Pass |
| Panel | A card has the level and the first missed check; its pop-over has every missed check and a link to how confidence is rated | `ConfidenceTag.test.tsx`, `confidence-surfaces.test.tsx` "writes the level and the first reason on the card", "gives every reason in the details", browser check 8 | Pass |
| Panel | An Uncertain or unavailable forecast has no level | `ConfidenceTag.test.tsx` "is absent for Uncertain", `confidence-surfaces.test.tsx` "has no level on an Uncertain card", browser check 8 | Pass |
| Explore, Compare | Each outlook has the level and the first missed check | `confidence-surfaces.test.tsx` "Explore shows the level", "Compare shows the level", browser check 9 | Pass |
| All pages | A release without confidence levels keeps one colour per direction and shows no level | `confidence-surfaces.test.tsx` "keeps one colour per direction", `ConfidenceTag.test.tsx`, `confidence-section.test.tsx` "is left out for a release without confidence levels" | Pass |
| About | The checks, their thresholds, how often each level came true and a worked example come from the payload | `confidence-section.test.tsx` "lists the checks", "shows how often each level came true", "works one example through", browser check 10 | Pass |
| About | Indicator names are the published names, and a comma inside a number does not cut them | `confidence-section.test.tsx` "are the published names", `short-label.test.ts` | Pass |
| About | Every link target exists | `links.test.ts`, `npm run check:about` | Pass |
| About | A link ends on its target when parts of the page load late, even after a pause of 10 seconds | `deep-link.test.tsx` "scrolls again when sections above the target grow", "still scrolls to a card that loads after", browser check 11 | Pass |
| About | The text a link opens answers the question beside the link, and matches the scoring rule in effect | `links.test.ts` "Texts about the scoring rule", "Text a link lands on answers the question", `snapshot.test.ts` | Pass |
| Panel | An indicator marked `aggregate: false` has no part in a pillar score, its estimate, its coverage count or its year; a pillar whose only data is from such indicators has no score | `score-context.test.ts` "gives no score when they are the only ones with data", "leaves them out of an estimate and of its coverage", "leaves them out of the coverage and the year of a published score", browser check 8 | Pass |
| Panel | A pillar whose counting indicators report in different years still has an estimate, marked as one | `score-context.test.ts` "still estimates a pillar whose values come from different years", browser check 8 | Pass |
| About | A term has no "Read more" inside the section or block it leads to | `GlossaryTerm.test.tsx`, browser check 11 | Pass |
| Panel | A blank that the macro index scope explains links to that explanation, for the index, its two debt parts and the pillar row | `indicator-status.test.ts`, `ScoreRow.test.tsx` "in a country the index does not cover", browser check 8 | Pass |

Further checks from the pipeline brief:

| Criterion | Test | Result |
|---|---|---|
| Scoring forecasts leaves historical scores unchanged | `test_engine.py::test_forecast_scoring_leaves_history_unchanged`, `tests/calculating/test_scorers.py::test_score_against_*` (5 tests) | Pass |
| Held-back records agree with `meta.projections.indicators` | `test_publish_projections.py::test_held_back_records_match_meta`, `test_engine.py::test_held_back_indicator_marks_every_record` | Pass |
| `projections.json` run id and outlook year match meta | `test_publish_projections.py::test_projections_uploaded_gzip_before_meta`, `test_pipeline.py::test_successful_run_prints_scorecard_before_completion_line` | Pass |
| `projections.json` uploaded gzip, after timeseries and before meta | `test_publish_projections.py::test_projections_uploaded_gzip_before_meta`, `tests/upload/test_atomic_publish.py` | Pass |
| Forecasts off publishes the disabled meta shape | `test_pipeline.py::test_run_forecasts_off_publishes_disabled_meta`, `test_publish_projections.py::test_no_forecast_publishes_disabled_meta_and_no_projections` | Pass |
| Forecast stage under 10 minutes | `test_engine.py::test_default_workers_respects_the_container_cpu_quota`, "Forecast stage on 1 CPU" below | Met in a local container with 1 CPU and 2 GB (273 s). Not run in Azure |

## Real-data dry run

Run `20261230T000000Z-dryrun` with the committed settings, outlook years 2024 to 2027, 216 countries. Dry run only: no upload, `.env` not read. Output in `data/organized/outlooks-dry-run/` (gitignored).

| Measure | Value |
|---|---|
| Forecast stage | 136 s with 4 workers, while a second run and a test suite shared the machine. Container times are under "Forecast stage on 1 CPU" |
| Fits | 7,898 for the forecasts, 0 failed, 413 convergence warnings. The came-true record adds about 10,000 |
| Indicators published | 20 of 32: uhc, tb, mal, u5mr, stunt, maln, anaem, agoda, water, sanit, elec, clean, renew, gii, ndgain, state, popdens, mspi, mspi_frag, mspi_conc |
| Held-out hit rates of published indicators | 77.5% (maln) to 81.2% (mal) |
| Held back on a narrowing range | mmr (194 of 194 countries) |
| Held back on hit rate | abr 72.2% (79 checks), pov 72.4% (58), mspi_debt 92.2% (344) |
| Held back on error vs no change | contra (4 checks, +42.1%), mspi_inc (812 checks, +17.8%) |
| Held back on insufficient checks | ihr, food, susag, washmort, finc, mpi |
| Records | 3,382 forecast, 2,592 held back, 938 unavailable |
| Labels on forecast records | steady 1,721, uncertain 1,317, worsening 209, improving 135 (Uncertain 38.9%) |
| Improving and Worsening by confidence | High 196, Medium 96, Low 52 |
| Steady by confidence | High 1,194, Medium 234, Low 293 |
| projections.json | 1,561,935 bytes raw (budget 1,650,000), 135,562 bytes gzip (budget 300,000) |
| meta.json | 17,092 bytes raw, 3,649 gzip |
| countries.json | 91,879 bytes raw, 10,314 gzip |
| timeseries.json | 1,271,451 bytes raw, 183,509 gzip |

### How often labels came true

Forecasts of the 20 published indicators repeated from 3, 6 and 9 years before the end of each series, 3 years ahead. Share of labels that were right, and the number checked.

| Labels | High | Medium | Low |
|---|---|---|---|
| All | 95.9% (4,601) | 81.9% (921) | 68.3% (1,029) |
| Improving and Worsening | 91.6% (502) | 81.2% (271) | 66.4% (140) |
| Steady | 96.4% (4,099) | 82.2% (650) | 68.6% (889) |

### Dry run with GDP in the price year of the aid series

Run `20261230T180000Z-dryrun`, same inputs, `agoda` divided by GDP in 2024 dollars (DQ-16). 20 indicators published, as before. Scores and forecasts of every other indicator are identical. 106 countries change on the agriculture pillar and 61 on the overall score. 170 countries have an overall score, as before. Syria has no 2024 GDP and uses its 2022 figure carried forward. Came true: High 95.9%, Medium 82.0%, Low 67.9%.

### Forecast stage on 1 CPU

Measured 2026-12-31 on a 10-core Mac with `docker run --cpus=1 --memory=2g` and no network, 7,898 fits plus the came-true record. Other work was running on the Mac.

| Setting | Forecast stage | Peak memory |
|---|---|---|
| Image as built from the `Dockerfile` (it chooses 1 worker, 1 numpy thread) | 273 s | 276 MB |
| 1 worker, 1 numpy thread, set by hand | 252 s | 246 MB |
| 10 workers, 1 numpy thread | 549 s | 496 MB |
| 10 workers, default numpy threads (before the fix) | Stopped after 14 minutes, not finished | About 735 MB |

1 worker with the default numpy threads was timed on 200 fits only: 120 ms a fit, against 7 ms with one thread. At that rate the stage takes over 30 minutes. The 200 results are identical with either thread setting, and the archived records are identical with 1 and 10 workers.

The goal and the job's size stay as they are. An Azure CPU can be slower than the Mac's: the stage stays under 10 minutes on a CPU up to 2.2 times slower. The first job run gives the Azure time on its `forecast fits:` log line.

The job costs about 0.15 USD an hour with 1 CPU and 2 GB, and about 0.30 USD with 2 CPUs and 4 GB (Azure retail prices for the job's region, 2026-12-31, before the monthly free allowance). At the 3-hour limit that is 0.45 or 0.91 USD a run.

### Earlier dry runs

Run `20261216T000000Z-dryrun` published 21 indicators, including maternal mortality, before the narrowing-range check.
The first dry run (`20261214T000000Z-dryrun`, `calibration_min_checks: 200`) published 6 of 32. Each indicator has about 150 to 210 checks per horizon and each held-out half about half that, so with a minimum of 200 almost every band factor was pooled across indicators, and a pooled factor cannot fit indicators whose errors are wider or narrower than average. The trial below set the minimum to 50.

### Trial: lower `calibration_min_checks`

Same inputs and code, with `calibration_min_checks` overridden in memory (`settings.yaml` said 200 at the time). Output in `data/organized/outlooks-trial-<value>/` (gitignored). The held-out test fits each band factor on one half of the countries, so the factor counts below are for the two halves: 26 indicators with checks, 4 horizons, 2 halves, 208 factors. The store's `calibration.csv` uses all countries and reads 92 per indicator and 36 pooled at every value from 50 to 80.

| Measure | 200 (first run) | 80 | 65 | 50 (committed) |
|---|---|---|---|---|
| Indicators published (target at least 18) | 6 | 14 | 18 | 21 |
| Held-out factors per indicator / pooled | 0 / 208 | 108 / 100 | 148 / 60 | 172 / 36 |
| Hit-rate range of published indicators | 76.2% to 84.8% | 76.2% to 84.8% | 77.5% to 80.6% | 77.5% to 81.2% |
| Held back on hit rate | 19 | 10 | 6 | 3 |
| Maternal mortality | Held back, 60.1% | Published, 80.0% | Published, 80.0% | Published, 80.0% |
| projections.json raw (old budget under 1,200,000 bytes) | 1,020,540 | 1,181,288 | 1,245,976 (over) | 1,277,331 (over) |
| projections.json gzip (budget under 300,000 bytes) | 59,816 | 106,476 | 125,710 | 134,804 |
| Uncertain share of forecast records | 25.8% | 37.3% | 37.6% | 39.7% |

Held back at 50: contra and mspi_inc on error vs no change; abr (72.2%), pov (72.4%) and mspi_debt (92.2%) on hit rate; ihr, food, susag, washmort, finc and mpi on insufficient checks. At 65, mal (92.1%), mspi (89.9%) and mspi_conc (90.2%) also fail on hit rate, because their halves have about 52 to 58 checks per horizon and fall back to the pooled factor. At 80, stunt (70.8%), maln (71.0%), elec (86.0%) and gii (90.8%) fail as well.

**Result.** No value meets both the published-indicator target and the raw size budget. 80 is the highest count under the raw budget (14). 65 reaches the target with no margin and is 46 KB over raw. 50 publishes 21, with every published hit rate between 77.5% and 81.2%, and is 77 KB (6%) over raw. Gzip, the size sent over the network, stays under half its budget at every value.

**Applied: 50,** with the raw budget raised to 1,300,000 bytes. Both choices are rows in `docs/decisions.md`.

## Needs a browser check

Run the dev server on port 5176 with the dry-run `meta.json` and `projections.json`. Items 1 to 6 first ran on the first dry run (6 published indicators); the re-check notes below ran on the 2026-12-16 dry run (21 published) at a 1024 x 768 viewport unless stated.

1. Compare outlook table at 400 px with 5 countries: the table scrolls in its container and the page does not.
   **Containment passes, readability fails.** The table is 1,818 px wide in a 326 px container and the page stays at 400 px. The sticky indicator column is 801 px wide because full indicator names do not wrap, so it covers the whole container and no outlook cell is visible at any scroll position. Fix: cap the indicator column width and let names wrap, or use short labels.
   **Fixed, passes.** The indicator column is now `clamp(7rem, 30vw, 18rem)` wide and only its names wrap; outlook cells stay on one line. At 400 px with 5 countries the column is 120 px, the table is 1,137 px in a 328 px container, and the page stays at 400 px. The widest chip ("Uncertain 54% steady", 205 px with padding) fits in the 208 px beside the column, and every cell in all 5 columns is fully visible when its column is scrolled into view. The longest name wraps to 195 px tall. Guarded in `ComparePage.test.tsx`.
2. Uncertain hatch versus Steady in greyscale, including at 8x zoom.
   **Passes.** With a greyscale filter at 1280 px, the 9 hatched countries (drinking water indicator) read as striped against the solid Steady fill. Separate finding: Steady (`#8A96A3`) and Worsening (`#D96F2A`) have a 1.11:1 luminance contrast, so the two look the same in greyscale.
   **Fixed, passes.** Lightness separated: Worsening `#A61B1B` (luminance 0.090), Improving `#0079C1` (0.175), Steady `#F0B040` (0.499), hatch stripe 0.443, no forecast 0.86. Pair contrast: Improving and Worsening 1.61:1, Improving and Steady 2.44:1, Steady and Worsening 3.93:1, Steady and no forecast 1.66:1, Steady and hatch stripe 1.11:1, told apart by the stripe pattern. Chip text is `--n-900` on light tints, at least 13:1. With a greyscale filter at desktop width on the drinking water indicator, the 4 Worsening countries read near black against Steady neighbours and the 6 Improving countries read dark grey. Grey is used only for Uncertain and No forecast.
3. Map toolbar height, legend size in its loading, error and filled states, tooltip placement, and the map at 480 px wide.
   **Passes after 2 fixes.** The toolbar is 61 px in Scores and in Outlook, at 1280 px and 390 px wide, and in the loading, error and filled states; the map area stays 707 px. Legend sizes: Scores 388 px tall; Outlook filled 232 x 240 px (universal health coverage: Improving 1, Steady 82, Worsening 0, Uncertain 83, No forecast 3); loading 176 px ("Loading forecasts"); error 176 px (message, "Scores are not affected.", Retry). Finding: the tooltip for a country near the right edge (Australia) was cut off by the map container in both views, which predates this build. Fixed: the tooltip sits on the side of the cursor with more room (`WorldChoropleth.tsx`); Australia, Russia and Argentina tooltips are now fully visible, including at 480 px. Finding: at 480 px the Outlook legend was 295 x 185 px and covered South America and southern Africa (the Scores legend is 125 x 164 px). Fixed: at 480 px and below the Outlook legend drops its title, which the indicator dropdown above already states, and is now 176 x 164 px; the page stays 480 px wide.
4. Country panel in Outlook: picked indicator first, name always in view.
   **Passes.** Dry-run payload, prevalence of stunting. Canada: "No forecast. This country has no data for this indicator." under the name. Libya: the forecast card under the name, and the name stays in view with the panel scrolled 500 px. Egypt, clicked from the scrolled panel: opens at the top. At 390 px the name and card sit directly under the map.
5. Outlook view offers only what it can show.
   **Passes.** Dry-run payload on port 5176. The map's indicator list and the Explore outlook picker both list the 6 published indicators and no held-back one. With the session pick set to a held-back indicator (uhc), both open on under-five mortality, the first published indicator. The map has no year control in either view, so Outlook has no selected year to reconcile; its legend states the fixed range, 2024 to 2027. The Compare outlook table for Kenya has the same 6 rows under 4 pillar headings; Gender equality, with no published indicator, has no heading, and no cell reads "Not forecast".
   **Re-check, passes after 1 fix.** The map's indicator list and the Explore picker both list the 21 published indicators and no held-back one, and Explore follows the session pick. Finding: the Explore picker's dropdown was 557 px wide in a 372 px card, so its arrow was cut off. Fixed: form fields now shrink to their column (`.field` in the design system and `components.css`); the dropdown is 338 px and ends 17 px inside the card. The map toolbar dropdown stays 320 px.
6. Compare outlook table after held-back rows were removed, 5 countries (Brazil, Canada, India, Kenya, Uganda).
   **Passes.** At 1024 px: 6 rows under 4 pillar headings, no "Not forecast" cell, and the line "26 indicators are not forecast in this release." with the link "How we test forecasts" to the About forecasting section, 8 px below the table. At 400 px: the table is 1,136 px wide in a 326 px container, the page stays 400 px wide, and the line wraps to 2 lines inside the page.
   **Re-check, passes.** 21 rows under 7 pillar headings, no "Not forecast" cell, and the line "11 indicators are not forecast in this release." At 1024 px the table is 1,307 px wide and scrolls in its 934 px container; the page stays 1,024 px wide. At 400 px the table is 1,139 px in a 326 px container and the page stays 400 px wide.

Items 7 to 11 ran on the dry run `20261230T000000Z-dryrun` (20 indicators published), at 1280 x 860 unless stated.

7. Map shades, legend and tooltip.
   **Passes after 2 fixes.** Overweight in children under 5: High, Medium and Low counts are 1, 6, 5 for Improving, 26, 10, 14 for Steady and 23, 24, 4 for Worsening, with 33 Uncertain and 23 No forecast. The lower-is-better line shows. The tooltip for India has "Medium" and "range over 10 points". Ukraine reads "No overall score" in the tooltip and the panel, and the panel names gender equality as the missing pillar. Finding: at 390 px the legend covered the map and overflowed its box by 29 px. Fixed: at 860 px or narrower the legend is below the map. At 390 px the map is 390 x 281 px, the legend is 224 px tall and the page stays 390 px wide. At 768 px the map is 768 x 420 px in both views. Finding: the "Medium" and "Low" headers touched. Fixed with column padding.
8. Country cards and pop-overs.
   **Passes.** Belize, socio-economic index: Low, with 4 reasons in the pop-over and the link "How we rate confidence". Senegal, agriculture flows: Low, 3 reasons. Russia, overweight: High, no reason. Belize, tuberculosis: Uncertain, no level. Belize, drinking water: "No forecast", with a link to the reason. Canada, macro index, debt risk and non-concessional debt: out of scope, with a link to the explanation; income and fragility have scores. Finding: 95 countries with no published socio-economic score showed an estimate made from the parts of the macro index, which do not count toward it. Fixed: Canada, Australia and Bulgaria read "No data" with a link to the reason. In the dry-run data one estimate is left, South Sudan, social infrastructure (~26), made from indicators that count.
9. Explore and Compare tables.
   **Passes after 1 fix.** Explore has the level and reason under each outlook. Finding in Compare: the reason made a cell 333 px wide, so at 400 px it was cut off beside the indicator column. Fixed: the reason wraps under the level. With 3 countries (Belize, India, Senegal), the widest cell at 400 px is 205 px, the indicator column is 120 px and the container is 326 px. The page stays 400 px wide. At 1280 px the 3 countries fit without scrolling.
10. About, how confidence is rated.
   **Passes after 1 fix.** The labels were right for 96% of High, 82% of Medium and 68% of Low forecasts. The worked example is Belize, macro index, which misses 4 of 4 checks. Maternal mortality reads "Held back: range test". At 390 px the page stays 390 px wide and wide tables scroll in their containers. Finding: the results table cut "Tuberculosis incidence per 100,000 population" to "per 100". Fixed.
11. About links.
   **Passes after 1 fix.** All 14 dashboard targets, 2 decisions, 1 card and the changed targets end 50 to 65 px from the top of the page when opened from the map. On a full page load, 7 targets were checked and end 50 or 64 px from the top. Finding: a card that took more than 4 seconds to load was never scrolled to. Fixed: the page waits until the target is there. The 7 terms that linked to their own block no longer show "Read more".

## Not done

- With a country selected, a change of window width can leave the map empty until the page is loaded again (`WorldChoropleth.tsx`).
- The new screens were not checked on a phone, and not every About link was checked on a full page load.

- The forecast stage has been timed at the job's size in a local container only. The Azure job does not exist yet.
- Pillar and overall outlooks (phase 2 in the spec).
- The track record has no real value until the second refresh after release.
