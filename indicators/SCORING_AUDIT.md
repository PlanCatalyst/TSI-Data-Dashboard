# Scoring Directionality Audit

**Purpose.** Pin down, once, which direction every indicator score points in, so that:

1. The frontend doesn't have to re-check per-indicator assumptions.
2. The publish step knows exactly where to apply inversions.
3. Gaps between `indicators.yaml` and the current `src/calculating/` implementation stay visible for future maintenance.

## Headline finding

The dashboard's frontend expects **higher score = more favourable development outcome** (UI colors greener when higher).
The current pipeline in [src/calculating/](src/calculating/) emits **higher score = more vulnerability / greater need** for all 26 scored indicators , the historical orientation for PlanCatalyst's vulnerability framing.

**Required transformation at the publish boundary** (`src/upload/publish_dashboard.py`): apply

```
dashboard_score = 100 - pipeline_score
```

to **every** indicator score and every aggregated pillar/subdomain score before writing JSON. A single invariant at the publish boundary keeps the existing scorers untouched and keeps the frontend code free of per-indicator inversion tables.

## Direction table (32 indicators: 28 scored/aggregated, 4 display-only mspi components)

Columns:
- **Raw** , direction of the raw source value (`+` = higher is better, `-` = higher is worse, `?` = contextual).
- **Pipeline score** , direction of the number currently emitted by [src/calculating/](src/calculating/).
- **Needs inversion at publish** , whether `100 - x` must be applied before emitting to the frontend.

| # | frontend_key | pillar | subdomain | series_code | Raw | Pipeline score | Needs inversion | Notes |
|---|---|---|---|---|---|---|---|---|
| 1  | uhc       | health  | phc      | SH_ACS_UNHC_25  | + | higher=need | yes | SimpleDirectional (100 - value) |
| 2  | tb        | health  | infect   | SH_TBS_INCD     | - | higher=need | yes | RatioThreshold(40, 40) |
| 3  | mal       | health  | infect   | SH_STA_MALR     | - | higher=need | yes | RatioThreshold(10, 10) |
| 4  | mmr       | health  | mnch     | SH_STA_MORT     | - | higher=need | yes | RatioThreshold(70, 70) |
| 5  | u5mr      | health  | mnch     | SH_DYN_MORT     | - | higher=need | yes | RatioThreshold(25, 25) |
| 6  | stunt     | health  | nutr     | SH_STA_STNT     | - | higher=need | yes | RatioThreshold(12, 12) |
| 7  | maln      | health  | nutr     | SN_STA_OVWGT    | - | higher=need | yes | RatioThreshold(2.5, 2.5) |
| 8  | anaem     | health  | nutr     | SH_STA_ANEM     | - | higher=need | yes | RatioThreshold(25, 25) |
| 9  | contra    | health  | repro    | SH_FPL_MTMM     | + | higher=need | yes | **Changed 2026-10-16.** `RelativeGain(77.2)`: 1 − 77.2/value, below the 77.2% global average harmonizes to 0, best country-year = 100. Was InverseRatio(11.5), which read 11.5 as a gap (88.5% benchmark). See below. |
| 10 | abr       | health  | repro    | SP_DYN_ADKL     | - | higher=need | yes | RatioThreshold(20) |
| 11 | ihr       | health  | hrisk    | SH_IHR_CAPS     | + | higher=need | yes | SimpleDirectional (100 - value); IHR class-code-weighted inside aggregation |
| 12 | food      | ag      | foodsec  | AG_PRD_FIESMS   | - | higher=need | yes | RatioThreshold(20, 20) |
| 13 | susag     | ag      | foodsec  | AG_LND_SUST     | + | higher=need | yes | **Fixed 2026-07-07 (issue #4).** `SimpleDirectionalScorer` (100 − value) on UN SDG's 0–100 proportion scale. Replaced `RatioGoalInverse(0.04)` which was built for a 1–5 band and saturated every value to 0. Sparse coverage (~10–20 countries reporting) is expected. |
| 14 | agoda     | ag      | agrivc   | DC_TOF_AGRL     | + | higher=need | yes | **Fixed 2026-07-07 (issue #3).** `GoalRatioScorer(goal=0.02)` after normalising raw USD-millions to ag-flow/GDP via World Bank `NY.GDP.MKTP.CD` join in `pipeline.score_indicators`. |
| 15 | water     | si      | wash     | SH_H2O_SAFE     | + | higher=need | yes | InverseRatio(27.1) |
| 16 | sanit     | si      | wash     | SH_SAN_SAFE     | + | higher=need | yes | InverseRatio(43.0) |
| 17 | washmort  | si      | wash     | SH_STA_WASHARI  | - | higher=need | yes | RatioThreshold(10, 10) |
| 18 | elec      | si      | energy   | EG_ACS_ELEC     | + | higher=need | yes | InverseRatio(9.8) |
| 19 | clean     | si      | energy   | EG_EGY_CLEAN    | + | higher=need | yes | InverseRatio(30.4). **Fixed 2026-07-07 (issue #5).** `EG_EGY_CLEAN` rows were absent from on-disk `un_sdg_clean.csv` (stale snapshot predating 7.1.2 coverage). Re-fetch + clean restores 8,730 country-year rows. |
| 20 | renew     | si      | energy   | EG_FEC_RNEW     | + | higher=need | yes | **Changed 2026-10-16.** `RelativeGain(20)`: 1 − 20/value, below the 20% goal harmonizes to 0, best country-year = 100. Was InverseRatio(20.0), which read 20 as a gap (80% benchmark). See below. |
| 21 | finc      | si      | digfin   | FB_BNK_ACCSS    | + | higher=need | yes | InverseRatio(45.0) |
| 22 | gii       | women   | women    | GII_INDEX       | - | higher=need | yes | RatioThreshold(0.32). **Live (2026-05-17)** , UNDP HDR 2023-24 composite-indices CSV, 1990–2022, 166 countries. See `docs/source-candidates.md`. |
| 23 | ndgain    | climate | climate  | ND_GAIN_VULN    | - | higher=need | yes | RatioThreshold(0.46). **Live (2026-05-17)** , pulls ND-GAIN's published composite from `resources/vulnerability/vulnerability.csv` in the 2026 ZIP, 187 countries, 1995–2023. Component / sector rows remain in the cleaned CSV un-scored (defensive series_code filter). |
| 24 | state     | ctx     | statecap | WGI_GOVEFF      | + | higher=need | yes | SimpleDirectional (100 - value). **Live (2026-05-17)** , source switched from Hanson-Sigman (stopped 2015) to World Bank WGI Government Effectiveness (current through 2024); WGI's 0-100 score used directly. See `docs/source-candidates.md`. |
| 25 | pov       | ctx     | poverty  | SI_POV_NAHC     | - | higher=need | yes | RatioThreshold(10, 10) |
| 26 | mpi       | ctx     | poverty  | MPI_INDEX       | - | higher=need | yes | RatioThreshold(0.089). **Live (2026-05-17)** , UNDP HDR + OPHI 2025 Global MPI Table 2, 88 countries, 1–3 survey waves each (2001–2024). See `docs/source-candidates.md`. |
| 27 | popdens   | ctx     | ctxmisc  | EN.POP.DNST | ? | higher=need | yes | **Verified 2026-07-07 (issue #6).** Banded formula produces 0/25/50/75/100. **Display direction (2026-09-17):** denser = higher need in the pipeline, so after the publish invert a country at ≥250/km² *displays* 0. Keep scored + inverted. No code change. |
| 28 | mspi      | pri     | macrosec | MSPI_INDEX | + | higher=need | yes | **Scored 2026-09-19.** Composer `src/calculating/mspi.py`; `SimpleDirectionalScorer` flips to higher=need. **Coverage:** 117 countries / 1,693 country-years (2010–2024) vs HDI 193 / 2,688 in the same window. High-income DRS-non-reporters are null (USA, GBR, DEU, and similar economies). Spec: `docs/spec-macrosec-index.md`. Published live 2026-09-29. |
| 29 | mspi_inc  | pri     | macrosec | MSPI_INC   | + | higher=need | yes | **Added 2026-11-03, display-only (`aggregate: false`).** One of mspi's four inputs, published on its own so it stays visible when mspi is null. `src/calculating/mspi.py` norm_income; `SimpleDirectionalScorer` flips to higher=need. Not a subdomain/pillar basket member. |
| 30 | mspi_frag | pri     | macrosec | MSPI_FRAG  | + | higher=need | yes | **Added 2026-11-03, display-only (`aggregate: false`).** One of mspi's four inputs. `src/calculating/mspi.py` norm_fragility; `SimpleDirectionalScorer` flips to higher=need. Not a subdomain/pillar basket member. |
| 31 | mspi_debt | pri     | macrosec | MSPI_DEBT  | + | higher=need | yes | **Added 2026-11-03, display-only (`aggregate: false`).** One of mspi's four inputs. `src/calculating/mspi.py` norm_debt_risk, now requiring all three debt ratios present (decided 2026-11-03; a partial set of ratios scores null, not a falsely favourable partial result). `SimpleDirectionalScorer` flips to higher=need. Not a subdomain/pillar basket member. |
| 32 | mspi_conc | pri     | macrosec | MSPI_CONC  | + | higher=need | yes | **Added 2026-11-03, display-only (`aggregate: false`).** One of mspi's four inputs. `src/calculating/mspi.py` norm_nonconcessional; `SimpleDirectionalScorer` flips to higher=need. Not a subdomain/pillar basket member. |

## Implementation gaps

Tracking these so they are not missed:

- **Missing scorers** (0): `mspi` composer is wired and scored (`MSPI_INDEX` / `SimpleDirectionalScorer`). Coverage is thinner than HDI (117 vs 193 countries, 2010–2024). `state` uses `WGI_GOVEFF` (live 2026-05-17).
- **Missing data in pipeline** (0): `gii` and `mpi` are both live as of 2026-05-17. `gii` uses the 2025 HDR composite-indices CSV; `mpi` uses the 2025 OPHI/UNDP Global MPI Table 2 XLSX (88 countries, survey-wave granularity). Note: MPI is not an annual panel , display logic decision still open.
- **ND-GAIN composite** (was 1, now 0): `ndgain` is live as of 2026-05-17 , pipeline now reads ND-GAIN's published composite directly from `resources/vulnerability/vulnerability.csv` rather than recomputing from components. Matches ND-GAIN's canonical published numbers by construction.
- **Pop density scorer** (formula fixed and verified): `popdens` - banded formula adopted 2026-07-03 (`b19f1a8`), verified 2026-07-07 (issue #6). Display direction (2026-09-17): keep scored + inverted.

### Reconciliation with published output (2026-07-07 run)

| Indicator | GitHub issue | Verdict | Evidence (2026-07-07 run) |
|---|---|---|---|
| `agoda` | #3 | **Fixed** | 179/2134 pipeline zeros (was 2122); `ag` pillar = 100 for 52/187 countries with ag data (was 182/216) |
| `susag` | #4 | **Fixed** | Varied scores 0–89 on 0–100 scale; sparse coverage (~20 countries) expected |
| `clean` | #5 | **Fixed** | 8,730 `EG_EGY_CLEAN` rows scored; `clean.csv` produced |
| `popdens` | #6 | **Verified** | Banded scores {0, 25, 50, 75, 100}; 3,617 non-null scores |

**Net:** 28/28 indicators reach scoring. `popdens` direction is closed (2026-09-17). The `pri/macrosec` contract key is `mspi` backed by `MSPI_INDEX` (scored 2026-09-19: 117 countries vs HDI 193). The coverage drop vs HDI is intentional (non-covered countries are excluded, not substituted); `mspi` is live. As of 2026-11-03, mspi's four input components (rows 29-32) are also published on their own, bringing the published total to 32 indicators (28 aggregated, 4 display-only).

Open semantic question: none.

### conces / macrosec , introduced 2026-09-17; contract key `mspi` as of 2026-09-19

The HDI substitution was dropped (2026-08-13) and the Country Macro
Socio-Economic Performance Index was introduced on 2026-09-17. Spec: `docs/spec-macrosec-index.md`
(`index_version: "1.1"`, revised 2026-09-23, scope refinement 2026-09-29). Four equal-weight World Bank components (income, WGI fragility,
LIC-DSF debt-risk proxy, non-concessional share); null if any component is null; higher =
better before the pipeline invert.

The 2026-06-28 MVP-exclusion proposal is **withdrawn**. Contract key is `mspi` (not `hdi`,
not `conces`). Taxonomy maps `mspi` → `MSPI_INDEX` (`src/calculating/mspi.py`).
**Coverage vs HDI (local score 2026-09-19):** 117 countries / 1,693 country-years vs 193 / 2,688
in 2010–2024. Binding constraint is IDS (`DT.DOD.ALLC.ZS` + debt-risk). High-income non-reporters
are null. Face-value debt stock was used for 1,585 rows; present-value for 103. Confirm before
swapping the live snapshot.

## Why invert at publish rather than in `src/calculating/`

Three reasons:

1. **Scorer preservation.** Every scorer in [src/calculating/scorers.py](src/calculating/scorers.py) is written for the vulnerability orientation. Inverting inside `calculating/` would mean auditing and rewriting each scorer, which is riskier than a single boundary flip without indicator-by-indicator review.
2. **Single point of truth for the UI contract.** The publish step is the one place that knows "this is what the frontend sees." Scoring direction is part of that contract, not part of pipeline math.
3. **Reversibility.** If a future analytics consumer ever wants the raw vulnerability scores, the publish step can emit both orientations; the pipeline doesn't need to change.

## What the frontend must do with this

Nothing special. Consume the published JSON as "higher is better." No per-indicator inversion table in frontend code.

## Dimension selection and basket aggregation (2026-10-14)

Before scoring, `src/calculating/dimensions.py` reduces every series to one
row per country-year: adolescent births keep the 15 to 19 band, IHR capacity
is the mean of its 13 capacities, bank account ownership keeps adults 15+,
every other series resolves to its BOTHSEX / ALLAREA / _T / ALLAGE totals.
Conflicting leftovers block the run (validation rule R1).

Subdomain and pillar scores are basket means (`pillar_aggregate.py`): the
basket is the members with a value in the last five years, a year is scored
only when 75% of the basket is present, members outside the basket are
ignored. The frontend mirrors the rule. Issue log:
`docs/data-quality-issues.md`.

## Relative gain: renewables (7.2.1) and family planning (3.7.1), 2026-10-16

The framework now states both indicators in higher-is-better terms:

```
gain  = 1 - benchmark / value      (0 at the benchmark, rises with value)
gain  = 0 where value < benchmark
score = 100 * gain / max(gain)     (best country-year in the series = 100)
```

with no inversion. Benchmarks: a 20% renewable share for 7.2.1; the 77.2%
global average (2025, UN Population Division) for 3.7.1. The 7.2.1 text also
harmonizes values below the global average to 0. The world figure in recent UN
tracking reports is just under 20%, so the goal is the binding floor and one
rule covers both. Not verified against the raw store (it holds no World
aggregate); revisit if the world figure passes 20%.

`RelativeGainScorer` returns `need = 100 - score` so the publish boundary
flip yields the framework's score unchanged; invariant 4 holds.

Normalization runs over every country-year of the series in one batch, not per
year. 3.7.1 is survey-based and sparse (some years have one to five
reporters), so a per-year maximum would hand 100 to whichever country happened
to report. A batch maximum also means a country's trend moves only with its own
value. On the 2026-10-15 raw snapshot the anchors are DR Congo 2001 (98.3%)
for 7.2.1 and China 2001 (96.6%) for 3.7.1.

Below the benchmark every value ties at 0 (dashboard 0): 57% of 2024
reporters for 7.2.1. That flat floor is the framework's rule, and
`scoring.below_benchmark` does not apply to these two scorers. In the clamp
audit below, "pinned at floor" for these two counts only the anchor
country-year (need 0), while "flat 10+ years" counts the bottom floor: 129
countries sit at dashboard 0 for renewables for a decade or more while their
share moves.

## Below-benchmark rule (requirements v2, section 1.4)

Every benchmark scorer (`RatioThresholdScorer`, `InverseRatioScorer`,
`GoalRatioScorer`) except `RelativeGainScorer` takes `below_benchmark`, set once in
`src/config/settings.yaml` under `scoring.below_benchmark`. **As of 2026-11-03,
`soft_floor` is the active mode** (decided; replaces the `clamp` default used
through the 2026-10-19 audit below). The `docs/data-contract.md` §5 entry for
this change documents the resulting score shift. Test coverage:
`tests/calculating/test_scorers.py` (AC1.4).

| Mode | Rule for a value better than the benchmark | Rule for a value worse than the benchmark |
|------|--------------------------------------------|-------------------------------------------|
| `clamp` | Need 0 (dashboard 100). Every better-than-benchmark country ties and shows no trend. | `1 - benchmark / value`, scaled to 0 to 100 |
| `soft_floor` | Need spreads linearly over 0 to 25 between the best observed value in the batch (0) and the benchmark (25). Ordering and trend are preserved. | `25 + 75 * (1 - benchmark / value)`, so the benchmark is 25 and the worst case is 100 |

For `InverseRatioScorer` the comparison is on the gap (`100 - value`) against
the benchmark gap; for `GoalRatioScorer` on `value / goal`. Same band, same
midpoint.

Before and after, pipeline orientation (higher = more need; the publish
boundary inverts). Brazil, ND-GAIN vulnerability, benchmark 0.46:

| Source value | 0.37 | 0.38 | 0.39 | 0.40 | 0.41 | 0.46 | 0.55 | 0.70 |
|---|---|---|---|---|---|---|---|---|
| `clamp` | 0 | 0 | 0 | 0 | 0 | 0 | 16.4 | 34.3 |
| `soft_floor` | 0 | 2.8 | 5.6 | 8.3 | 11.1 | 25.0 | 37.3 | 50.7 |

Safely managed water (`SH_H2O_SAFE`, `InverseRatioScorer`, benchmark gap 27.1):

| Coverage % | 99 | 90 | 80 | 72.9 | 50 |
|---|---|---|---|---|---|
| `clamp` | 0 | 0 | 0 | 0 | 45.8 |
| `soft_floor` | 0 | 8.6 | 18.2 | 25.0 | 59.3 |

The best observed value anchors the lower band per scoring batch, so the
anchor moves when the data does. That is acceptable for a relative-need
dashboard and is the reason this is option B rather than fixed min-max
(option C).

**Verified 2026-11-03 (follow-up check).** `ND_GAIN_VULN` has no gap
for Brazil or China: both have a value every year 1995-2024 in
`data/clean/ndgain/nd_gain_clean.csv`. Under the now-active `soft_floor`, both
countries' dashboard scores vary year to year (China 84.9-100.0, Brazil
84.9-100.0 across the full series) rather than sitting flat at 100 as they did
under `clamp`. The reported flat value and apparent missing data were the same
`clamp` artifact documented in the table below, not a data gap; no cleaner or
scorer change was needed beyond the `below_benchmark` switch.

## Debt-risk ratio completeness (decided 2026-11-03)

`mspi_debt` / `MSPI_DEBT` (row 31, and the `n_debt` component of `MSPI_INDEX`)
now requires all three LIC-DSF ratios for a country-year (external debt to GNI,
external debt to exports, debt service to exports) before producing a score. A
country-year with only one or two ratios present previously still produced a
tier/bin result from whichever ratios existed, which could read as more or less
risky than the full picture supported. It now scores null instead, consistent
with the composite's existing all-or-nothing rule for its four components.
Test: `tests/calculating/test_mspi.py::test_debt_risk_null_when_any_one_ratio_is_missing`.

## Agriculture aid denominator rebased to constant dollars (decided 2026-11-03)

`agoda` / `DC_TOF_AGRL` (row 14) divides agricultural development aid by GDP to
score against the 2% goal. Aid is reported in constant dollars; GDP was
previously joined in current dollars, so the ratio mixed price levels across
years and moved with inflation rather than with the real aid share. GDP is now
rebased onto the same constant-dollar basis before the division
(`src/calculating/pipeline.py::_rebased_gdp`), using World Bank
`NY.GDP.MKTP.KD` (constant) scaled by each country's current-to-constant ratio
in the price year. A country with no GDP in the price year uses the ratio of its
latest year with both series, at most 3 years earlier, multiplied by US price
growth to the price year. Without such a year it gets no rebased GDP for any
year in the series.

The price year is read from the reviewed description of `DC_TOF_AGRL` in
`indicators/source_series.yaml` (constant 2024 dollars since 2026-12-30, 2022
before). See DQ-16 in `docs/data-quality-issues.md` for the effect on scores.

## Benchmark clamp audit

Generated 2026-10-19 by `scripts/clamp_audit.py` with `scoring.below_benchmark: clamp`. A pinned row is a real source value scored at the floor (need 0, dashboard 100) because the country is already better than the benchmark. The last column counts countries whose score sits unchanged for ten or more consecutive years while the source value moves (requirements v2, AC1.1). Re-run after any scorer change.

| Indicator | Country-years | Pinned at floor | Share | Countries flat 10+ years |
|---|---:|---:|---:|---:|
| `EG_ACS_ELEC` | 5400 | 3564 | 66.0% | 95 |
| `SH_STA_WASHARI` | 183 | 111 | 60.7% | 0 |
| `SH_DYN_MORT` | 4975 | 2884 | 58.0% | 125 |
| `EG_EGY_CLEAN` | 4850 | 2808 | 57.9% | 112 |
| `SH_H2O_SAFE` | 3991 | 2200 | 55.1% | 85 |
| `FB_BNK_ACCSS` | 701 | 379 | 54.1% | 0 |
| `SH_STA_MORT` | 4680 | 2507 | 53.6% | 105 |
| `SH_STA_ANEM` | 4656 | 2458 | 52.8% | 106 |
| `SH_STA_MALR` | 2725 | 1405 | 51.6% | 55 |
| `ND_GAIN_VULN` | 5700 | 2824 | 49.5% | 99 |
| `AG_PRD_FIESMS` | 1280 | 619 | 48.4% | 47 |
| `MPI_INDEX` | 244 | 113 | 46.3% | 0 |
| `SH_SAN_SAFE` | 3667 | 1636 | 44.6% | 61 |
| `SH_TBS_INCD` | 5307 | 2312 | 43.6% | 94 |
| `SH_STA_STNT` | 4050 | 1593 | 39.3% | 67 |
| `GII_INDEX` | 4600 | 1764 | 38.3% | 62 |
| `SP_DYN_ADKL` | 3741 | 1365 | 36.5% | 56 |
| `AG_LND_SUST` | 20 | 4 | 20.0% | 0 |
| `EN.POP.DNST` | 8839 | 1759 | 19.9% | 259 |
| `SN_STA_OVWGT` | 4075 | 640 | 15.7% | 33 |
| `SI_POV_NAHC` | 1147 | 114 | 9.9% | 2 |
| `DC_TOF_AGRL` | 3413 | 158 | 4.6% | 2 |
| `SH_IHR_CAPS` | 1157 | 13 | 1.1% | 0 |
| `SH_FPL_MTMM` | 480 | 1 | 0.2% | 4 |
| `SH_ACS_UNHC_25` | 4680 | 0 | 0.0% | 0 |
| `MSPI_INDEX` | 2788 | 0 | 0.0% | 0 |
| `HDI_INDEX` | 5940 | 0 | 0.0% | 0 |
| `EG_FEC_RNEW` | 7673 | 1 | 0.0% | 129 |
| `WGI_GOVEFF` | 5340 | 0 | 0.0% | 0 |
