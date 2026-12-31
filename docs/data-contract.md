# Dashboard Data Contract: v1

**Status:** authoritative. The pipeline's publish step emits three JSON files that
conform exactly to the shapes below. The frontend reads *only* these files. Any
change here is a versioned contract change (bump `/v1/` → `/v2/` and keep both).

**2026-09-19:** `pri.repIndicator` and the `pri/macrosec` indicator key are `mspi`
(Country Macro Socio-Economic Performance Index), replacing the interim `hdi`
stopgap. Same slot, still 28 indicators, still `/v1/`, the same class of in-place
replacement as `conces` to `hdi` (2026-06-01). Spec: `docs/spec-macrosec-index.md`.
Composer is wired (`src/calculating/mspi.py` to `MSPI_INDEX`). Local score
2026-09-19 (historical): 117 countries / 1,693 country-years (2010-2024) vs HDI 193 / 2,688.
The coverage was accepted on 2026-09-24 and `mspi` was published live on
2026-09-29. The live snapshot covers 216 countries and 35 years (1990-2024). HDI stays
fetched as a verification baseline and no longer occupies this slot.

**2026-11-03 (schemaVersion 1.1.0, additive):** `mspi`'s four input components
(`mspi_inc`, `mspi_frag`, `mspi_debt`, `mspi_conc`) are now also published as
their own indicators under `pri/macrosec`, so a reader can see which input is
missing when `mspi` itself is null. They carry a new `meta.indicators[*]`
field, `aggregate: false` (§2 field notes): the `pri/macrosec` subdomain score
is still carried by `mspi` alone, these four do not enter that average. 28
scored/aggregated indicators plus 4 display-only components make 32. Existing
consumers that ignore new indicator keys and the new field keep reading valid
payloads, so this is a minor bump, not a path change. Also as of this date,
`below_benchmark: soft_floor` (`src/config/settings.yaml`) is the active
scoring rule for indicators with a defined benchmark (replacing `clamp`):
values below the benchmark are spread across the low end of the range instead
of all clamping to the same floor score. See `indicators/SCORING_AUDIT.md`.

**2026-12-14 (schemaVersion 1.2.0, additive):** `meta.projections` gains the
outlook fields (§2 field notes) and `/v1/projections.json` is defined as one
outlook record per country and indicator (§8). The earlier §8 row array was
never published, so no consumer reads it. Consumers that ignore the new meta
fields and do not fetch `projections.json` keep reading valid payloads, so this
is a minor bump. Spec: `docs/spec-forecasting.md`.

**2026-12-30 (schemaVersion 1.3.0, additive):** every outlook record gains
`confidence` and `confidenceReasons` (§8), `meta.projections` gains
`confidence` with the thresholds and how often each level came true (§2 field
notes), and `failedTest` gains the value `range_narrows`. No existing field
changes, so this is a minor bump.

**Illustrative examples:** sample payloads below (for example the 185-country and
2014-2024 year lists) are shapes, not current counts. Authoritative current values come
from the published `meta.json`.

**Publish location:** `$AZURE_STORAGE_ACCOUNT_URL/<publish.dashboard_container_name>/v1/`

```
/v1/meta.json
/v1/countries.json
/v1/timeseries.json
/v1/projections.json   (only when meta.projections.enabled; gzip, see §8)
```

Content-Type: `application/json; charset=utf-8`
Cache-Control: `public, max-age=3600`
Anonymous read enabled; CORS allows Wix domain + localhost dev/preview.

The shapes are derived directly from the original mock (the original UI mock (kept outside the repo)). Semantics in this document win; if the mock and this document
disagree, update this document to match the mock and file an issue.

---

## 1. Conventions

- **Encoding**: UTF-8, two-space indent in pretty output; publisher may emit
  minified.
- **Numbers**: all numeric scores are in `[0, 100]`, higher = more favourable
  (see §5).
- **Nulls**: missing observations are represented as `null` (JSON null). Never
  omit the key, never use `NaN` or `0` as a sentinel. A `null` on its own does
  not say *why* the value is absent; where that distinction matters, an
  indicator carries a `status` (see §3.1).
- **Country identifier**: `iso3` (3-letter ISO 3166-1 alpha-3, e.g. `"KEN"`) is
  the canonical join key across all three files. `id` (ISO numeric) is kept for
  the map (TopoJSON keys numeric).
- **Region codes** (World Bank, 8 values):
  `afe, afw, eap, eca, lcr, mna, sar, nam`.
- **Pillar keys** (7):
  `health, ag, si, women, climate, ctx, pri`.
  These match the frontend `DOMAIN_META` / Explore column groupings. Note: the
  mock's historical `cc` cross-cutting domain is split here into `women` and
  `climate` (frontend does this split in the Explore table; backend publishes
  them separately to avoid the split happening in two places).
- **Years**: integer calendar years, no decimals. Ordered ascending.

---

## 2. `meta.json`

Static-ish metadata describing the dataset's shape. Frontend reads once at
bootstrap, caches in React context.

```jsonc
{
  "schemaVersion": "1.3.0",
  "generatedAt": "2026-04-23T12:00:00Z",
  "pipelineRunId": "2026H1-abcdef01",
  "scoringDirection": "higher_is_better",
  "years": [2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024],
  "projections": {
    "enabled": true,
    "firstProjectedYear": 2025,
    "note": "",
    "lastObservedYear": 2024,
    "outlookYear": 2027,
    "horizonYears": 3,
    "maxHorizon": 4,
    "bandLevel": 0.8,
    "materialChange": 2,
    "likelyThreshold": 0.66,
    "hitRateTolerance": 0.05,
    "maxErrorVsNoChange": 0.1,
    "model": "arima_1_1_0",
    "calibratedRunId": "2026H2-abcdef01",
    "confidence": {
      "minChance": 0.8,
      "steadyHighChance": 0.9,
      "minGainVsNoChange": 0.05,
      "maxRange": 10,
      "recentYears": 10,
      "cameTrue": {
        "yearsBefore": [3, 6, 9],
        "all":       { "high": { "share": 0.96, "checks": 4700 }, "medium": { "share": 0.82, "checks": 950 }, "low": { "share": 0.68, "checks": 1100 } },
        "direction": { "high": { "share": 0.92, "checks": 500 },  "medium": { "share": 0.81, "checks": 280 }, "low": { "share": 0.63, "checks": 170 } },
        "steady":    { "high": { "share": 0.96, "checks": 4200 }, "medium": { "share": 0.82, "checks": 670 }, "low": { "share": 0.69, "checks": 930 } }
      }
    },
    "indicators": {
      "u5mr": {
        "status": "forecast",
        "hitRate": 0.79,
        "errorVsNoChange": -0.06,
        "checks": 1840,
        "failedTest": null,
        "trackRecord": null
      },
      "mmr": {
        "status": "held_back",
        "hitRate": 0.61,
        "errorVsNoChange": 0.02,
        "checks": 1712,
        "failedTest": "hit_rate",
        "trackRecord": { "hitRate": 0.58, "checks": 690, "previousRunId": "2026H1-0123abcd" }
      }
      // ... one entry per indicator key in meta.indicators ...
    }
  },
  "regions": [
    { "code": "afe", "label": "Africa Eastern & Southern" },
    { "code": "afw", "label": "Africa Western & Central" },
    { "code": "eap", "label": "East Asia & Pacific" },
    { "code": "eca", "label": "Europe & Central Asia" },
    { "code": "lcr", "label": "Latin America & Caribbean" },
    { "code": "mna", "label": "Middle East & North Africa" },
    { "code": "sar", "label": "South Asia" },
    { "code": "nam", "label": "North America" }
  ],
  "pillars": [
    { "key": "health",   "label": "Healthcare",                "color": "#0079c1", "repIndicator": "uhc"    },
    { "key": "ag",       "label": "Agriculture",               "color": "#7a9a1f", "repIndicator": "food"   },
    { "key": "si",       "label": "Social infrastructure",     "color": "#435d7f", "repIndicator": "water"  },
    { "key": "women",    "label": "Gender equality",           "color": "#817d77", "repIndicator": "gii"    },
    { "key": "climate",  "label": "Climate adaptation",        "color": "#7a6a30", "repIndicator": "ndgain" },
    { "key": "ctx",      "label": "Country context",           "color": "#a05020", "repIndicator": "state"  },
    { "key": "pri",      "label": "Socio-economic performance","color": "#3a5a6a", "repIndicator": "mspi"   }
  ],
  "subdomains": [
    { "key": "phc",      "label": "Resilient primary healthcare systems", "pillar": "health" },
    { "key": "infect",   "label": "Infectious disease control",           "pillar": "health" },
    { "key": "mnch",     "label": "Maternal, newborn & child health",     "pillar": "health" },
    { "key": "nutr",     "label": "Nutrition",                            "pillar": "health" },
    { "key": "repro",    "label": "Reproductive health & family planning","pillar": "health" },
    { "key": "hrisk",    "label": "Health risk reduction & management",   "pillar": "health" },
    { "key": "foodsec",  "label": "Food security",                        "pillar": "ag"     },
    { "key": "agrivc",   "label": "Agricultural systems & value chains",  "pillar": "ag"     },
    { "key": "wash",     "label": "Water, sanitation & hygiene",          "pillar": "si"     },
    { "key": "energy",   "label": "Off-grid power & clean energy",        "pillar": "si"     },
    { "key": "digfin",   "label": "Digital financial inclusion",          "pillar": "si"     },
    { "key": "women",    "label": "Gender equality",                      "pillar": "women"  },
    { "key": "climate",  "label": "Climate adaptation",                   "pillar": "climate"},
    { "key": "statecap", "label": "State & partner capacity",             "pillar": "ctx"    },
    { "key": "poverty",  "label": "Poverty & livelihoods",                "pillar": "ctx"    },
    { "key": "ctxmisc",  "label": "Additional country context",           "pillar": "ctx"    },
    { "key": "macrosec", "label": "Socio-economic performance",           "pillar": "pri"    }
  ],
  "indicators": [
    {
      "key": "uhc",
      "label": "Coverage of essential health services",
      "sdg": "SDG 3.8.1",
      "source": "SDG Indicators Database",
      "unit": "Index 0-100 (geometric mean of 14 tracer indicators)",
      "pillar": "health",
      "subdomain": "phc",
      "rawDirection": "higher_is_better",
      "scoredDirection": "higher_is_better",
      "aggregate": true
    },
    {
      "key": "mspi_inc",
      "label": "Per capita income",
      "sdg": null,
      "source": "World Bank WDI",
      "unit": "Index 0-100 (higher is better)",
      "pillar": "pri",
      "subdomain": "macrosec",
      "rawDirection": "higher_is_better",
      "scoredDirection": "higher_is_better",
      "aggregate": false
    }
    // ... 30 more; one per indicator, in stable display order ...
  ]
}
```

### Field notes

- `schemaVersion`: SemVer. Major bump = breaking; minor = additive; patch =
  doc/fix. Frontend hard-fails on a major mismatch.
- `generatedAt`: ISO-8601 UTC. Shown in About view.
- `pipelineRunId`: opaque string identifying the pipeline run that produced this
  snapshot; used for support / debugging.
- `scoringDirection`: constant `"higher_is_better"` for now. Frontend treats
  this as an invariant; if the backend ever changes directionality it MUST bump
  the schema major.
- `years`: same for every country; publisher pads with trailing nulls per
  country where data ends earlier. Frontend assumes this array defines index
  positions for every `timeseries.json` array.
- `projections.enabled`: if `false`, `projections.json` is not published for
  this run. The frontend disables its outlook controls and shows `note`
  ("Forecasts are not available in this release."). Every other
  `projections` field below is then `null`, and `indicators` is `{}`.
- `projections.*` outlook fields, **added 2026-12-14 (schemaVersion 1.2.0)**.
  Values come from the `forecast:` block in `src/config/settings.yaml`, so
  the About page reads every method number from here and none is typed into
  frontend content:
  - `lastObservedYear`: the last entry of `years`. `firstProjectedYear` is
    `lastObservedYear + 1`.
  - `outlookYear`: `lastObservedYear + horizonYears`.
  - `horizonYears`, `maxHorizon`: integer years. A series whose last
    observation is more than `maxHorizon` years before `outlookYear` is
    `unavailable`.
  - `bandLevel`: the published band's nominal coverage, e.g. `0.8`.
  - `materialChange`: score points that separate a move from steady.
  - `likelyThreshold`: chance at which a label other than Uncertain is shown.
  - `hitRateTolerance`, `maxErrorVsNoChange`: the publish test. An indicator
    is published when `|hitRate - bandLevel| <= hitRateTolerance` and
    `errorVsNoChange <= maxErrorVsNoChange`.
  - `model`: model id, currently `arima_1_1_0`.
  - `calibratedRunId`: the run whose backtest produced the calibration.
  - `indicators[key]`: one entry per indicator key in `indicators`.
    `status` is `forecast` or `held_back`. `hitRate` is the held-out share of
    backtest values inside the band, pooled over horizons 1 to `maxHorizon`.
    `errorVsNoChange` is the model's mean absolute error over the same
    checks divided by that of a "no change" forecast, minus 1 (negative is
    better than no change). `checks` is the number of held-out checks.
    `failedTest` is `hit_rate`, `error_vs_no_change`, `range_narrows` or
    `null`. `range_narrows` (1.3.0) means that for more than half of the
    countries forecast the range at the outlook year is narrower than at an
    earlier forecast year, so the published range would claim more certainty
    about a later year than about an earlier one. When an
    indicator has no held-out checks, `hitRate` and `errorVsNoChange` are
    `null`, `status` is `held_back` and `failedTest` is
    `insufficient_checks`. `trackRecord` is `null` on the first run after
    release; afterwards it compares the previous run's archived forecasts
    with values now published: `{hitRate, checks, previousRunId}`.
  - `confidence`, **added 2026-12-30 (schemaVersion 1.3.0)**: the thresholds
    behind each record's `confidence` (§8) and how often each level came true.
    `minChance`: lowest chance of the label for High on Improving or Worsening,
    and for Medium on Steady. `steadyHighChance`: lowest chance for High on
    Steady. `minGainVsNoChange`: how much smaller the indicator's backtest
    error must be than that of "no change". `maxRange`: widest range at the
    outlook year, in score points. `recentYears`: how many years before
    `lastYear` are searched for a change larger than the forecast change.
    `cameTrue`: forecasts made again from `yearsBefore` years before the end of
    each series, `horizonYears` ahead, for the indicators with status
    `forecast`. For `all` labels, `direction` (Improving and Worsening) and
    `steady`, each level has `share`, the part whose label was right, and
    `checks`, how many were tested. `share` is `null` when `checks` is 0.
    Uncertain has no level and is not counted.
- `pillars[*].repIndicator`: single indicator whose score is used as the pillar
  score when a pillar has exactly one indicator (women, climate, pri). Also
  lets the frontend draw a "headline indicator" badge per pillar.
- `indicators[*].rawDirection` / `scoredDirection`: see §5.
- `indicators[*].aggregate`: **optional, added 2026-11-03 (schemaVersion
  1.1.0)**. `true` (default, implied when the key is absent on an older
  payload) means the indicator's score feeds its subdomain and pillar
  averages. `false` means the indicator is display-only: it still has its own
  card and `timeseries.json` row, but is excluded from the subdomain/pillar
  basket its `indicators/indicators.yaml` entry would otherwise belong to.
  The four `mspi_*` component indicators are the first `aggregate: false`
  entries; `pri/macrosec` is carried by `mspi` alone. Consumers that do not
  read this field keep aggregating every indicator, which is still correct
  for every indicator published before this date.

---

## 3. `countries.json`

Array of one object per country (~185 entries). Drives Explore table, Compare
strip chart, Map choropleth, and Map country detail panel.

```jsonc
[
  {
    "id": 404,
    "iso3": "KEN",
    "name": "Kenya",
    "region": "afe",
    "scores": {
      "health":  62.1,
      "ag":      48.7,
      "si":      55.4,
      "women":   41.2,
      "climate": 39.8,
      "ctx":     52.0,
      "pri":     58.3
    },
    "overall": 51.1,
    "trend": [49.2, 49.5, 49.8, 50.1, 50.4, 50.9, 51.4, 51.0, 50.7, 50.9, 51.1]
  }
  // ... ~184 more ...
]

// Note: trend.length MUST equal meta.years.length. The example above has 11
// entries because meta.years has 11 entries (2014-2024). If a country has no
// data for a given year, the position is null, not omitted.
```

### Field notes

- `id`: ISO-3166-1 numeric (integer). Required because the frontend's
  TopoJSON map keys countries by numeric id.
- `iso3`: 3-letter alpha. Join key for `timeseries.json`.
- `name`: display name. Publisher takes from `indicators/country_codes.csv`
  (single source of truth).
- `region`: one of the 8 WB codes in `meta.regions[].code`.
- `scores.<pillar>`: 0-100 rounded to 1 decimal. `null` if insufficient data
  to compute (publisher decides threshold; document once decided).
- `overall`: arithmetic mean of the available pillar scores, rounded to 1
  decimal. `null` if any core pillar (`health`, `ag`, `si`, `women`,
  `climate`, `ctx`) is `null`. `pri` is optional: when `pri` is `null` the
  mean is over the six core pillars; when present it is the 7-pillar mean.
  Decided 2026-10-15.
- `trend`: length MUST equal `meta.years.length`. Values are the country's
  `overall` score computed per year using that year's pillar scores. Nulls
  preserved. Powers the sparkline in the Explore table.

- `indicatorStatus`: **optional**, added 2026-09-24. Map of indicator key to a
  status object, present only for indicators that define a status model. See
  §3.1. Consumers that do not know the key ignore it.

**Ordering**: alphabetical by `name` is recommended but not contractually
required. Frontend sorts client-side anyway.

---

### 3.1 `indicatorStatus` (additive, 2026-09-24)

**Why this exists.** A `null` score answers "is there a value" but not "should
there have been one". Those are different questions with different consequences:
a country that is outside an index's defined scope is a correct, permanent
absence, while a country inside scope with missing inputs is a data gap somebody
may need to chase. Collapsing both into `null` loses the distinction and makes
every absence look like a defect.

This was introduced by the 2026-09-23 revision of the `mspi`
specification (`docs/spec-macrosec-index.md`), which requires every country to appear in
the output labelled with the reason it does or does not carry a score.

**Shape.** Additive and optional. Absent for the 31 indicators that have no
status model.

```jsonc
{
  "iso3": "POL",
  "scores": { "pri": null, /* ... */ },
  "indicatorStatus": {
    "mspi": {
      "status": "out_of_scope",
      "missingComponents": []
    }
  }
}
```

**Values of `status`:**

| Value | Meaning | Score |
|---|---|---|
| `scored` | In scope, all required components present. | number in `[0, 100]` |
| `out_of_scope` | Outside the index's defined population. Not a data gap, and not actionable. | `null` |
| `incomplete_data` | In scope, but one or more required components are missing. Potentially actionable. | `null` |

**`missingComponents`**: array of component identifiers, populated only when
`status` is `incomplete_data`, empty otherwise. Never `null`. For `mspi` the
identifiers are `income`, `fragility`, `debt_risk` and `concessionality`, in
spec order. The list names the components absent in the most recent year that
has any component data, so it is never empty on `incomplete_data`; a country
with no component data at all lists all four.

**Invariants:**

1. `status: "scored"` requires at least one non-null entry for that indicator
   in `timeseries.json`. (`countries.json` carries pillar scores only, so the
   indicator-level check lives on the timeseries.)
2. `out_of_scope` and `incomplete_data` both require every `timeseries.json`
   entry for that indicator to be `null`. The status explains the null, it
   never substitutes for one.
3. `missingComponents` is non-empty if and only if `status` is
   `incomplete_data`.
4. When any country carries a status for an indicator, every country does.
   A country the pipeline never saw for that indicator is `out_of_scope`.

**Source.** The calc stage writes `data/interim/validated/indicator_status.csv`
(`country_code, indicator_key, status, missing_components`) next to the score
CSVs; the publisher reshapes it and omits `indicatorStatus` entirely when the
file is absent. Scope comes from the World Bank country metadata
(`lendingType.id`, cleaned to `ids_in_scope`), the rule as written in the
2026-09-23 revision. The three open questions on that rule in
`docs/spec-macrosec-index.md` change values, not shape.

**Granularity: country-level, not country-year.** Scope is resolved from the
World Bank lending classification, which the API exposes only as current state
with no history, so a per-year scope value would be fabricated precision. A
country-level `incomplete_data` therefore means "no year in the published range
has a complete component set"; per-year absence remains visible as nulls in the
`timeseries.json` array. Revisit if the World Bank ever publishes a historical
lending classification series.

**Version impact: none.** Adding an optional key is backward compatible under
invariant 6 of `CLAUDE.md`. Existing consumers that ignore `indicatorStatus`
continue to read valid payloads, so this stays on `/v1/`. Changing the meaning
of an existing key, or making this one required, would not.

**Frontend obligation.** Rank, sort and comparison views must treat
`out_of_scope` as excluded from the ranking rather than as a low score. A
country with no index value is not a country that performed worst.

---

## 4. `timeseries.json`

Per-country × per-indicator time-series arrays. Powers the country detail
panel's Chart.js line plot and the sub-domain aggregation the frontend does
client-side (matching `subVal` in the original mock).

```jsonc
{
  "KEN": {
    "uhc":    [52, 54, 55, 56, 58, 60, 61, 62, 63, null, null],
    "tb":     [40, 41, 43, 45, 46, 48, 50, 51, 52, 53, 54],
    // ... one entry per indicator key ...
    "mspi":   [null, null, 47, 48, 49, 50, 51, 52, 53, 53, 54]
  },
  "TZA": {
    "uhc":    [/* ... */]
  }
  // ... all countries present in countries.json ...
}
```

### Field notes

- Top-level keys: every `iso3` from `countries.json`. A country missing here is
  a bug.
- Second-level keys: every indicator `key` from `meta.indicators`, including
  `aggregate: false` indicators. A country with no data for a given indicator
  still lists the key with an all-null array.
- Array length: ALWAYS `meta.years.length`. Position `i` corresponds to
  `meta.years[i]`.
- Values: the SCORED value in `[0, 100]` (higher = better), not the raw
  measurement. Raw source measurements remain internal pipeline artifacts and
  are not part of the frontend contract. `null` for missing observations.

**Size budget**: 216 countries × 32 indicators × 35 years × ~5 bytes/number
≈ 1.3 MB gzipped to roughly 140 KB. Within target.

---

## 5. Scoring direction

Every score the pipeline publishes obeys **higher = more favourable**.

The backend scoring formulas in `indicators/indicators.yaml` produce
vulnerability-oriented pipeline scores (higher = more need) for "higher-is-worse" raw
measurements (e.g., TB incidence, maternal mortality). The orientation flip to
`higher_is_better` (`round(100 - score, 1)`) happens in exactly one place, the publish step
in `src/upload/publish_dashboard.py` (`build_countries` for pillar scores,
`build_timeseries` for indicator scores). The `indicators[*].rawDirection` field in `meta.json`
documents the raw direction for display purposes (e.g., the detail panel can
label units as "rate per 100k (lower is better for raw values)"); `scoredDirection`
is always `"higher_is_better"`.

Frontend code can therefore render every number via the same colour scale
without per-indicator inversion logic. This is a hard invariant; see §1.

**Scoring change, 2026-10-16 (values only, no schema impact).** `renew`
(7.2.1) and `contra` (3.7.1) are scored as relative gain over a floor:
`1 - benchmark / value`, 0 below the benchmark (20% renewable share; 77.2%
family planning demand satisfied), divided by the best country-year in the
series so the top value is 100. The framework states this score as already
higher is better, so the pipeline carries `100 - score` and the publish flip
returns it unchanged. Keys, types and ranges are unchanged; stays on `/v1/`.
Details: `indicators/SCORING_AUDIT.md`.

**Scoring change, 2026-11-03 (values only, no schema impact).** Every
benchmark-based indicator now uses `below_benchmark: soft_floor`
(`src/config/settings.yaml`) instead of `clamp`: values below the benchmark
are spread proportionally across the low end of the score range rather than
all pinned to the same floor value. A country that is far below its benchmark
now scores lower than one that is close to it, where both previously scored
identically. Keys, types and ranges are unchanged; stays on `/v1/`. Details:
`indicators/SCORING_AUDIT.md`.

---

## 6. Frontend-side derivations (NOT in the contract)

Basket rule (2026-10-14): wherever the frontend averages series (pillar
trend from indicators, overall from pillars, regional "Overall" from
representative indicators) it uses `basketSeries` in `selectors.ts`, the same
rule as the pipeline's `pillar_aggregate.py`: basket = members with a value in
the last five years, a year is averaged only when 75% of the basket is
present, else null. `aggregate: false` indicators are never basket members
(§2 field notes). See `docs/data-quality-issues.md` DQ-03.

These are computed in the browser from the published JSON and are listed here
only so backend engineers understand what NOT to ship:

- Sub-domain scores: arithmetic mean of their indicator scores (client-side,
  matches `subVal` at line 953). Backend could publish these later, but the
  MVP decision is "frontend computes".
- Regional averages: mean of country scores within a region, weighted equally.
  Computed client-side in the Explore regional panel.
- Per-country rankings, filtering, sorting: all client-side.
- Expected change for an outlook: the last `value` entry minus `lastValue`
  (§8). Used to sort Explore; not shipped.
- Outlook counts per label for the map legend: counted client-side from
  `projections.json`.

---

## 7. Validation

The publish step MUST verify before upload:

1. `meta.regions`, `meta.pillars`, `meta.subdomains`, `meta.indicators` all
   non-empty; counts `8 / 7 / 17 / 32`.
2. Every country in `countries.json` has a `region` in `meta.regions[].code`.
3. Every `iso3` in `timeseries.json` appears in `countries.json`, and vice
   versa.
4. Every `timeseries.json[iso3]` has exactly the 32 indicator keys from
   `meta.indicators`, each an array of length `meta.years.length`.
5. All non-null numeric scores fall in `[0, 100]`.
6. When `meta.projections.enabled` is `true`: every check in §8
   "Validation" on `projections.json`, and `meta.projections` has every
   outlook field non-null.
7. Where `indicatorStatus` is present (§3.1): every `status` is one of
   `scored` / `out_of_scope` / `incomplete_data`; `scored` entries have a
   non-null score for that indicator; non-`scored` entries have a `null` score;
   `missingComponents` is non-empty exactly when `status` is
   `incomplete_data`.

A validation failure aborts the upload; the existing `/v1/` remains live.

---

## 8. `projections.json` (indicator outlooks)

**2026-12-14 (schemaVersion 1.2.0, additive to `meta.json`).** This section
replaces the earlier row-array shape, which was never published and has no
consumer. Method and rationale: `docs/spec-forecasting.md`.

`/v1/projections.json` carries one outlook record per `iso3 x indicator`. It is
published only when `meta.projections.enabled` is `true`, it is uploaded
**before** `meta.json` (same atomic order as §7), and it is uploaded with
`Content-Encoding: gzip`. The frontend fetches it only when an outlook surface
is opened, and ignores it when its `pipelineRunId` differs from
`meta.pipelineRunId` (a file left from another run).

```jsonc
{
  "pipelineRunId": "2026H2-abcdef01",
  "outlookYear": 2027,
  "series": {
    "KEN": {
      // forecast: published indicator, series passed every gate
      "u5mr": {
        "status": "forecast",
        "lastYear": 2024,
        "lastValue": 61.2,
        "years": [2025, 2026, 2027],
        "value": [62.0, 62.7, 63.3],
        "lo":    [60.9, 60.8, 60.6],
        "hi":    [63.1, 64.6, 66.0],
        "p": { "better": 0.7135, "steady": 0.2410, "worse": 0.0455 },
        "outlook": "improving",
        "confidence": "medium",
        "confidenceReasons": ["low_chance"]
      },
      // unavailable: the series failed a gate (reason is in the pipeline log only)
      "uhc": {
        "status": "unavailable",
        "lastYear": 2021, "lastValue": 54.0,
        "years": null, "value": null, "lo": null, "hi": null,
        "p": null, "outlook": null, "confidence": null, "confidenceReasons": null
      },
      // held_back: the indicator failed the publish test for every country
      "mmr": {
        "status": "held_back",
        "lastYear": 2023, "lastValue": 48.5,
        "years": null, "value": null, "lo": null, "hi": null,
        "p": null, "outlook": null, "confidence": null, "confidenceReasons": null
      }
      // ... every indicator key from meta.indicators ...
    }
    // ... every iso3 from countries.json ...
  }
}
```

### Field notes

- `series`: every `iso3` from `countries.json`, and under each, every indicator
  `key` from `meta.indicators` (including `aggregate: false` ones). A missing
  key is a bug, the same rule as `timeseries.json`.
- Every key is present on every record. Absent values are `null` (§1).
- `status`:
  - `forecast`: the indicator passed the publish test and this series passed
    the eligibility gates.
  - `unavailable`: the indicator is published but this series failed a gate
    (below) or its horizon to `outlookYear` exceeds `max_horizon`.
  - `held_back`: the indicator failed the publish test. Every country carries
    `held_back` for it, and `meta.projections.indicators[key].status` is
    `held_back`.
- `lastYear`, `lastValue`: the latest year with a published score for this
  series and that score, equal to the last non-null entry of
  `timeseries.json[iso3][key]`. Both `null` when the series has no score.
  Present on every status.
- `years`: forecast years from `lastYear + 1` to `outlookYear` inclusive, so
  its length is `outlookYear - lastYear`
  (`meta.projections.horizonYears` to `meta.projections.maxHorizon`).
  `null` unless `status` is `forecast`.
- `value`, `lo`, `hi`: arrays aligned with `years`. Median and the bounds of
  the calibrated band at `meta.projections.bandLevel`, as scores in `[0, 100]`,
  `higher_is_better`, rounded to 1 decimal. `lo <= value <= hi` at every
  position. The pipeline forecasts raw values and scores them with the same
  scorer and parameters as the published history; the orientation flip still
  happens only in the publisher (§5). `null` unless `status` is `forecast`.
- `p`: chances for the outlook year against `lastValue`, from seeded draws of
  the calibrated forecast. `better` = share at least
  `meta.projections.materialChange` points above `lastValue`, `worse` = share
  at least that far below, `steady` = the rest. Each is in `[0, 1]`, rounded to
  4 decimals, and the three sum to 1 within 0.001. `null` unless `status` is
  `forecast`.
- `outlook`: `improving`, `steady` or `worsening` when `p.better`, `p.steady`
  or `p.worse` is at least `meta.projections.likelyThreshold`; otherwise
  `uncertain`. `null` unless `status` is `forecast`.
- `confidence`, `confidenceReasons`, **added 2026-12-30 (schemaVersion
  1.3.0)**: how much the label can be relied on. Both are `null` unless
  `status` is `forecast` and `outlook` is `improving`, `steady` or
  `worsening`. `confidenceReasons` lists the checks that keep the forecast
  from `high`, in the order below, and is `[]` when `confidence` is `high`.
  Thresholds are in `meta.projections.confidence`.

  | Reason | The check that is missed | Applies to |
  |---|---|---|
  | `low_chance` | The chance of the label is at least `minChance` (`steadyHighChance` for `steady`) | all three labels |
  | `small_gain` | The indicator's `errorVsNoChange` is at most `-minGainVsNoChange` | `improving`, `worsening` |
  | `wide_range` | `hi - lo` at the outlook year is at most `maxRange` | all three labels |
  | `recent_jump` | No change between two consecutive published scores in the `recentYears` years before `lastYear` is larger than the forecast change, the last `value` minus `lastValue` | `improving`, `worsening` |

  `improving` and `worsening`: `high` misses none, `medium` misses one, `low`
  misses two or more. `steady`: `high` misses neither, `medium` has a chance
  from `minChance` up to `steadyHighChance` and a range within `maxRange`,
  `low` is the rest.

### Quality gates (eligibility)

`src.projections.quality_gates.assess_series` runs on the raw input series of
each `iso3 x indicator`. A failure gives an `unavailable` record. Gate codes
are written to the pipeline log and the private archive, never to the public
payload:

| Code | Rule |
|------|------|
| `insufficient_observations` | `n_obs < 8` |
| `insufficient_span` | `span_years < 8` where `span_years = last_obs_year - first_obs_year` |
| `stale_series` | `last_obs_year < end_year - 3` |
| `too_sparse` | missing fraction over the inclusive `[first_obs, last_obs]` window `> 0.4` |
| `no_signal` | near-zero variance among non-null raw observations |
| `beyond_max_horizon` | `outlookYear - last_obs_year > max_horizon` |
| `unstable_fit` | the model fit or its forecast is not finite |

`no_signal` is tested on raw values. A series whose score is pinned at 100
while its raw value still moves is forecast.

### UX copy

One shared string for every `unavailable` record, whichever gate fired:

> Forecast unavailable due to insufficient information.

`held_back` records show "This indicator is not forecast" with a link to the
About section. No per-reason copy.

### Validation (added to §7)

When `projections.json` is published, `validate_payload` also checks, and a
failure aborts the whole upload (§7):

1. `pipelineRunId` equals `meta.pipelineRunId`; `outlookYear` equals
   `meta.projections.outlookYear`.
2. `series` has exactly the `iso3` keys of `countries.json`, and each has
   exactly the indicator keys of `meta.indicators`.
3. Every record has all eleven keys; `status` is one of the three values.
4. `forecast` records: `years` is non-empty, consecutive, starts at
   `lastYear + 1` and ends at `outlookYear`; `value`, `lo`, `hi` have the same
   length and no `null`; every number is in `[0, 100]` and
   `lo <= value <= hi`; `p` sums to 1 within 0.001; `outlook` is one of the
   four labels and agrees with `p` and `likelyThreshold`.
5. `unavailable` and `held_back` records: `years`, `value`, `lo`, `hi`, `p`,
   `outlook`, `confidence` and `confidenceReasons` are all `null`.
6. Every record of an indicator is `held_back` exactly when
   `meta.projections.indicators[key].status` is `held_back`.
7. `confidence` and `confidenceReasons` equal the values worked out again from
   the record, its history in `timeseries.json` and
   `meta.projections.confidence`.

### Failure and rollback

A failure inside the forecast stage does not block the historical refresh. The
run publishes `meta.json`, `countries.json` and `timeseries.json` with
`meta.projections.enabled: false` and does not upload `projections.json`.
Setting `runtime.run_forecasts: false` gives the same result.

### Private archive (not part of the contract)

Each run writes its full forecast records (with gate codes), calibration
factors and `scorecard.csv` to the run's raw data store snapshot under
`forecasts/` and to the private pipeline sources container under
`archive/forecasts/<runId>/`. The frontend never reads them (invariant 1).
