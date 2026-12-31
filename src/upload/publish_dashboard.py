"""
Publish dashboard JSON to Azure Blob.

Run order:
    1. Pipeline writes to data/interim/validated/ (pillar+subdomain CSVs +
       Indicator_Scores_Full.csv).
    2. publish() reads those + indicators/country_codes.csv +
       indicators/indicators.yaml.
    3. Builds meta/countries/timeseries dicts, validates against the contract,
       uploads to the dashboard-public Azure container under /v1/.
    4. Uploads payload files first (countries.json, timeseries.json, then
       projections.json gzip-compressed when forecasts are enabled), then
       meta.json LAST. Frontend readiness is keyed off
       meta.json, so a mid-payload failure never writes meta and the previous
       live snapshot stays marked ready. Optional manifest.json is bookkeeping
       after meta.

Usage:
    python -m src.upload.publish_dashboard                          # dry run
    python -m src.upload.publish_dashboard --azure                  # upload to Azure
    python -m src.upload.publish_dashboard --azure --run-id <id>   # with run ID

Conventions:
- All numeric scores in the published JSON are in [0, 100], higher is better.
- null for missing data; never NaN, never 0 as sentinel.
- iso3 is the canonical country join key; id (ISO numeric) is included for
  the TopoJSON map.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional
from datetime import datetime, timezone

import gzip
import json

import pandas as pd
import yaml

import os

from src.calculating.mspi import (
    STATUS_INCOMPLETE,
    STATUS_OUT_OF_SCOPE,
    STATUS_SCORED,
    STATUS_VALUES,
)
from src.calculating.pipeline import INDICATOR_STATUS_FILENAME
from dotenv import load_dotenv
from src.upload.azure_credential import account_url as _account_url, blob_credential
from azure.storage.blob import BlobServiceClient, ContentSettings

from src.upload.atomic import azure_container_uploader, upload_payloads_then_meta


# ---------------------------------------------------------------------------
# Type aliases for the published payloads. These mirror docs/data-contract.md.
# ---------------------------------------------------------------------------

Json = dict[str, Any]
MetaPayload = Json
CountriesPayload = list[Json]
TimeseriesPayload = dict[str, dict[str, list[Optional[float]]]]

# 1.1.0 (2026-11-03): additive. Four mspi component indicators
# (mspi_inc, mspi_frag, mspi_debt, mspi_conc) and the indicator-level
# `aggregate` flag. 28 -> 32 indicators; existing consumers that ignore new
# indicator keys and the new field keep reading valid payloads.
# 1.2.0 (2026-12-14): additive to meta.json. meta.projections carries the
# outlook fields and per-indicator publish test (contract section 2), and
# projections.json is the section 8 outlook object.
# 1.3.0 (2026-12-30): additive. confidence and confidenceReasons on every
# outlook record, meta.projections.confidence, failedTest range_narrows.
CONTRACT_VERSION = "1.3.0"
PROJECTIONS_DISABLED_NOTE = "Forecasts are not available in this release."
PUBLISH_PREFIX_DEFAULT = "v1/"
DASHBOARD_CONTAINER_DEFAULT = "dashboard-public"
SCORING_DIRECTION = "higher_is_better"

_REGIONS = [
    {"code": "afe", "label": "Africa Eastern & Southern"},
    {"code": "afw", "label": "Africa Western & Central"},
    {"code": "eap", "label": "East Asia & Pacific"},
    {"code": "eca", "label": "Europe & Central Asia"},
    {"code": "lcr", "label": "Latin America & Caribbean"},
    {"code": "mna", "label": "Middle East & North Africa"},
    {"code": "sar", "label": "South Asia"},
    {"code": "nam", "label": "North America"},
]

_PILLAR_DISPLAY: dict[str, dict] = {
    "health":  {"color": "#0079c1", "repIndicator": "uhc"},
    "ag":      {"color": "#7a9a1f", "repIndicator": "food"},
    "si":      {"color": "#435d7f", "repIndicator": "water"},
    "women":   {"color": "#817d77", "repIndicator": "gii"},
    "climate": {"color": "#7a6a30", "repIndicator": "ndgain"},
    "ctx":     {"color": "#a05020", "repIndicator": "state"},
    "pri":     {"color": "#3a5a6a", "repIndicator": "mspi"},
}

# rawDirection describes the raw measurement, not the scored value.
# "lower_is_better" = raw metric is a rate/burden where higher = worse.
# "higher_is_better" = raw metric is a proportion/index where higher = better.
_RAW_DIRECTIONS: dict[str, str] = {
    "uhc":      "higher_is_better",
    "tb":       "lower_is_better",
    "mal":      "lower_is_better",
    "mmr":      "lower_is_better",
    "u5mr":     "lower_is_better",
    "stunt":    "lower_is_better",
    "maln":     "lower_is_better",
    "anaem":    "lower_is_better",
    "contra":   "higher_is_better",
    "abr":      "lower_is_better",
    "ihr":      "higher_is_better",
    "food":     "lower_is_better",
    "susag":    "higher_is_better",
    "agoda":    "higher_is_better",
    "water":    "higher_is_better",
    "sanit":    "higher_is_better",
    "washmort": "lower_is_better",
    "elec":     "higher_is_better",
    "clean":    "higher_is_better",
    "renew":    "higher_is_better",
    "finc":     "higher_is_better",
    "gii":      "lower_is_better",
    "ndgain":   "lower_is_better",
    "state":    "higher_is_better",
    "pov":      "lower_is_better",
    "mpi":      "lower_is_better",
    "popdens":  "lower_is_better",
    "mspi":     "higher_is_better",
    "mspi_inc":  "higher_is_better",
    "mspi_frag": "higher_is_better",
    "mspi_debt": "higher_is_better",
    "mspi_conc": "higher_is_better",
}

_PILLAR_KEYS = ["health", "ag", "si", "women", "climate", "ctx", "pri"]

# Pillars whose absence does not blank a country's overall. pri (socio-economic
# performance) is null for roughly half of countries; requiring it would grey
# out countries that have every core pillar. Decided 2026-10-15.
_OPTIONAL_PILLARS = frozenset({"pri"})


def _overall_of(values: dict, gapped: frozenset | set = frozenset()) -> Optional[float]:
    """Mean of the present pillars, or None when a required pillar is missing.

    Required pillars are every pillar except optional and fully-gapped ones.
    """
    exempt = _OPTIONAL_PILLARS | set(gapped)
    if any(pd.isna(values[pk]) for pk in _PILLAR_KEYS if pk not in exempt):
        return None
    present = [values[pk] for pk in _PILLAR_KEYS if pd.notna(values[pk])]
    return round(sum(present) / len(present), 1) if present else None




@dataclass(frozen=True)
class PublishInputs:
    """Everything `publish()` needs to read from disk before assembling JSON."""

    yaml_cfg: dict
    country_codes: pd.DataFrame
    pillar_scores: pd.DataFrame
    subdomain_scores: pd.DataFrame
    indicator_scores: pd.DataFrame
    years: list[int]
    pipeline_run_id: str
    # Country-level indicator status sidecar (contract §3.1). None when the
    # calc stage had no scope input, in which case `indicatorStatus` is
    # omitted from every country rather than fabricated.
    indicator_status: Optional[pd.DataFrame] = None


# ---------------------------------------------------------------------------
# Loaders
# ---------------------------------------------------------------------------


def load_inputs(
    repo_root: Path,
    pipeline_run_id: str,
    years: Optional[list[int]] = None,
    validated_dir: Optional[Path] = None,
) -> PublishInputs:
    validated = Path(validated_dir) if validated_dir else repo_root / "data" / "interim" / "validated"
    yaml_indicators = repo_root / "indicators" / "indicators.yaml"
    data = yaml.safe_load(yaml_indicators.read_text(encoding="utf-8"))
    df_country_codes = pd.read_csv(repo_root / "indicators" / "country_codes.csv")
    df_pillar_scores = pd.read_csv(validated / "pillarscores.csv")
    df_subdomain_scores = pd.read_csv(validated / "subdomainscores.csv")
    df_indicator_scores = pd.read_csv(validated / "Indicator_Scores_Full.csv", low_memory=False)

    status_path = validated / INDICATOR_STATUS_FILENAME
    df_status = (
        pd.read_csv(status_path, dtype=str, keep_default_na=False)
        if status_path.exists()
        else None
    )

    years = [int(y) for y in (years or sorted(df_pillar_scores["year"].unique()))]
    return PublishInputs(
        yaml_cfg=data,
        country_codes=df_country_codes,
        pillar_scores=df_pillar_scores,
        subdomain_scores=df_subdomain_scores,
        indicator_scores=df_indicator_scores,
        years=years,
        pipeline_run_id=pipeline_run_id,
        indicator_status=df_status,
    )


def build_indicator_status(
    status_df: Optional[pd.DataFrame],
) -> Optional[dict[str, dict[str, dict]]]:
    """Reshape the sidecar into ``{iso3: {indicator_key: {status, missingComponents}}}``.

    Returns None when there is no sidecar so callers omit the key entirely.
    """
    if status_df is None or status_df.empty:
        return None
    out: dict[str, dict[str, dict]] = {}
    for row in status_df.itertuples(index=False):
        raw = str(getattr(row, "missing_components", "") or "")
        components = [c for c in raw.split("|") if c]
        out.setdefault(str(row.country_code), {})[str(row.indicator_key)] = {
            "status": str(row.status),
            "missingComponents": components,
        }
    return out


# ---------------------------------------------------------------------------
# Builders -- one per published file. Pure functions, easy to test.
# ---------------------------------------------------------------------------


def build_meta(inputs: PublishInputs) -> MetaPayload:
    pillars = []
    subdomains = []
    indicators = []

    for pillar in inputs.yaml_cfg.get("pillars", []):
        pkey = pillar["key"]
        plabel = pillar["label"]
        pcolor = _PILLAR_DISPLAY[pkey]["color"]
        prep = _PILLAR_DISPLAY[pkey]["repIndicator"]
        pillars.append({
            "key": pkey,
            "label": plabel,
            "color": pcolor,
            "repIndicator": prep,
        })

        for subdomain in pillar.get("subdomains", []):
            skey = subdomain["key"]
            slabel = subdomain["label"]
            spillar = pkey
            subdomains.append({
                "key": skey,
                "label": slabel,
                "pillar": spillar,
            })

            for indicator in subdomain.get("indicators", []):
                ikey = indicator["frontend_key"]
                ilabel = indicator["name"]
                isdg = ""
                if indicator["id"] is not None and indicator["id"].startswith("SDG"):
                    isdg = "SDG " + indicator["id"]
                else:
                    isdg = indicator["id"]
                
                isource = indicator["data_source"]
                iunit = indicator["unit_or_measure"]
                ipillar = pkey
                isubdomain = skey
                irawDir = _RAW_DIRECTIONS.get(ikey, "lower_is_better")
                iscoredDir = SCORING_DIRECTION
                # Additive (schemaVersion 1.1.0). False means the indicator
                # displays on its own card but its score is excluded from
                # subdomain/pillar aggregation (the mspi components; see
                # src/calculating/pillar_aggregate.py). Absent is true.
                iaggregate = bool(indicator.get("aggregate", True))

                indicators.append({
                    "key": ikey,
                    "label": ilabel,
                    "sdg": isdg,
                    "source": isource,
                    "unit": iunit,
                    "pillar": ipillar,
                    "subdomain": isubdomain,
                    "rawDirection": irawDir,
                    "scoredDirection": iscoredDir,
                    "aggregate": iaggregate,
                })

    return {
        "schemaVersion": CONTRACT_VERSION,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "pipelineRunId": inputs.pipeline_run_id,
        "scoringDirection": SCORING_DIRECTION,
        "years": inputs.years,
        "projections": disabled_projections_meta(),
        "regions": _REGIONS,
        "pillars": pillars,
        "subdomains": subdomains,
        "indicators": indicators,
    }


def build_countries(inputs: PublishInputs) -> CountriesPayload:
    # assumes country_code in pillarscores.csv is the ISO3

    countries = []
    wide = (
        inputs.pillar_scores.pivot_table(
            index = ["country_code", "year"],
            columns = "pillar_key",
            values = "pillar_score",
            aggfunc = "first",
        )
        .reset_index()
    ) 

    for pk in _PILLAR_KEYS:
        if pk not in wide.columns:
            wide[pk] = float("nan")

    for pk in _PILLAR_KEYS:
        wide[pk] = wide[pk].apply(lambda x: round(100.0 - x, 1) if pd.notna(x) else float("nan"))

    
    # Calculate overall mean of the 7 pillars, but only if all 7 pillars are present (non-null) for that country-year; otherwise overall is null.
    # def _overall(row):
    #   vals = [row[pk] for pk in _PILLAR_KEYS]
    #   if any(pd.isna(v) for v in vals):
    #       return float("nan")
    #   else:
    #       return round(float(sum(vals)) / len(vals), 1)

      
    # Pillars with no data at all are excluded from the null-check so they don't
    # blank out overall for every country. This set shrinks automatically as more
    # pillar data lands (e.g. when women/climate/ctx/pri are wired up).
    _GAPPED_PILLARS = {pk for pk in _PILLAR_KEYS if wide[pk].isna().all()}

    def _overall(row):
        v = _overall_of(row, _GAPPED_PILLARS)
        return float("nan") if v is None else v

      
    
    wide["overall"] = wide.apply(_overall, axis=1)

    codes = inputs.country_codes.copy()
    codes["id"] = codes["iso_numeric"].astype(int)
    codes_lookup = codes.set_index("iso3")

    status_by_iso3 = build_indicator_status(inputs.indicator_status)
    # Every indicator with a status model must label every published country.
    # A country the calc stage never saw is, under the scope rule, not an
    # IBRD / IDA / blend borrower, so it is out of scope rather than a gap.
    status_keys: set[str] = set()
    if status_by_iso3:
        for entry in status_by_iso3.values():
            status_keys.update(entry)

    for iso3, group in wide.groupby("country_code"):
        # Skip countries not in country_codes.csv
        if iso3 not in codes_lookup.index:
            continue
        
        meta = codes_lookup.loc[iso3]
        group = group.sort_values("year")

        # Snapshot each pillar at its OWN latest non-null year, not a single
        # cross-pillar latest row. Pillars are reported on different calendars
        # (e.g. HDI ends 2023 while WGI/poverty reach 2024); taking one row
        # would blank every pillar absent in that exact year.
        def _latest_valid(col: str) -> Optional[float]:
            s = group[col].dropna()
            return float(s.iloc[-1]) if len(s) else None

        snapshot = {pk: _latest_valid(pk) for pk in _PILLAR_KEYS}

        # Same rule as the per-row _overall above (data contract): null when a
        # required pillar is null, optional pillars (pri) never block.
        overall = _overall_of(snapshot, _GAPPED_PILLARS)

        year_to_overall = {
            int(row["year"]): (None if pd.isna(row["overall"]) else float(row["overall"]))
            for _, row in group.iterrows()
        }
        trend = [year_to_overall.get(y) for y in inputs.years]
    

        entry: dict[str, Any] = {
            "id": int(meta["id"]),
            "iso3": str(iso3),
            "name": str(meta["name"]),
            "region": str(meta["wb_region_code"]),
            "scores": snapshot,
            "overall": overall,
            "trend": trend,
        }
        if status_by_iso3 is not None:
            country_status = dict(status_by_iso3.get(str(iso3), {}))
            for key in status_keys:
                country_status.setdefault(
                    key, {"status": STATUS_OUT_OF_SCOPE, "missingComponents": []}
                )
            entry["indicatorStatus"] = country_status
        countries.append(entry)

    return sorted(countries, key=lambda x: x["name"])


def _prefer_aggregate_value(g: pd.DataFrame, col: str, aggregate_val: str) -> pd.DataFrame:
    if col not in g.columns:
        return g
    non_null = g[col].dropna()
    if aggregate_val in non_null.values:
        return g[g[col] == aggregate_val]
    return g

# SDG aggregate disaggregation rules
def _filter_for_composites(df: pd.DataFrame) -> pd.DataFrame:
    """
    Restrict to appropriate rows for composite calculation.

    Rule:
    - For each country/year/indicator, if aggregate codes (BOTHSEX, ALLAREA,
      _T, etc.) exist, use only those.
    - If an indicator is only reported for a single category (e.g. FEMALE
      only for SH_STA_MORT), keep that category; do not drop it just because
      BOTHSEX/ALLAREA are absent.
    """
    groups = []
    for _, g in df.groupby(
        ["country_code", "country_name", "year", "series_code"],
        dropna=False,
    ):
        # Prefer BOTHSEX when present; otherwise keep MALE/FEMALE/etc.
        g = _prefer_aggregate_value(g, "sex", "BOTHSEX")
        # Prefer ALLAREA when present; otherwise keep URBAN/RURAL/etc.
        g = _prefer_aggregate_value(g, "location", "ALLAREA")
        # Prefer _T for quantile and education_level when present.
        g = _prefer_aggregate_value(g, "quantile", "_T")
        g = _prefer_aggregate_value(g, "education_level", "_T")
        # Age: if ALLAGE exists for this indicator, prefer it; otherwise keep
        # the age bands that are present (e.g., <5Y for child indicators).
        age_values = g["age"].dropna().unique() if "age" in g.columns else []
        if "ALLAGE" in age_values:
            g = g[g["age"] == "ALLAGE"]
        groups.append(g)

    if not groups:
        return df.iloc[0:0]

    return pd.concat(groups, axis=0)


def build_timeseries(inputs: PublishInputs) -> TimeseriesPayload:
    from src.calculating.pillar_taxonomy import load_taxonomy
    taxonomy = load_taxonomy()
    series_to_key = {t.series_code: t.frontend_key for t in taxonomy if t.series_code}

    all_indicator_keys = [t.frontend_key for t in taxonomy]

    df = _filter_for_composites(inputs.indicator_scores).copy()
    df["pub_score"] = df["score"].apply(
        lambda x: round(100.0 - x, 1) if pd.notna(x) else float("nan")
    )

    df["frontend_key"] = df["series_code"].map(series_to_key)
    df = df.dropna(subset=["frontend_key"])
    lookup = (
        df.groupby(["country_code", "frontend_key", "year"])["pub_score"]
        .first()
    )


    valid_iso3s = (
        set(inputs.pillar_scores["country_code"].unique())
        & set(inputs.country_codes["iso3"].unique())
    )

    result: TimeseriesPayload = {}
    for iso3 in sorted(valid_iso3s):
        result[iso3] = {}
        for fkey in all_indicator_keys:
            arr = []
            for yr in inputs.years:
                try:
                    val = lookup.loc[(iso3, fkey, yr)]
                    arr.append(None if pd.isna(val) else float(val))
                except KeyError:
                    arr.append(None)
            result[iso3][fkey] = arr
    
    return result



# ---------------------------------------------------------------------------
# Projections (contract sections 2 and 8)
# ---------------------------------------------------------------------------


def disabled_projections_meta() -> Json:
    """meta.projections when forecasts are off or the forecast stage failed."""
    return {
        "enabled": False,
        "firstProjectedYear": None,
        "note": PROJECTIONS_DISABLED_NOTE,
        "lastObservedYear": None,
        "outlookYear": None,
        "horizonYears": None,
        "maxHorizon": None,
        "bandLevel": None,
        "materialChange": None,
        "likelyThreshold": None,
        "hitRateTolerance": None,
        "maxErrorVsNoChange": None,
        "model": None,
        "calibratedRunId": None,
        "confidence": None,
        "indicators": {},
    }


def _finite_or_none(v: Optional[float]) -> Optional[float]:
    if v is None or v != v or v in (float("inf"), float("-inf")):
        return None
    return float(v)


def _plain_number(v: float):
    """2.0 -> 2, so settings numbers read in meta as they are written in settings.yaml."""
    f = float(v)
    return int(f) if f.is_integer() else f


def build_projections_meta(run: Any) -> Json:
    """meta.projections for a finished forecast stage (``ForecastRun``)."""
    s = run.settings
    return {
        "enabled": True,
        "firstProjectedYear": run.last_observed_year + 1,
        "note": "",
        "lastObservedYear": run.last_observed_year,
        "outlookYear": run.outlook_year,
        "horizonYears": s.horizon_years,
        "maxHorizon": s.max_horizon,
        "bandLevel": _plain_number(s.band_level),
        "materialChange": _plain_number(s.material_change),
        "likelyThreshold": _plain_number(s.likely_threshold),
        "hitRateTolerance": _plain_number(s.hit_rate_tolerance),
        "maxErrorVsNoChange": _plain_number(s.max_error_vs_no_change),
        "model": s.model,
        "calibratedRunId": run.run_id,
        "confidence": {
            "minChance": _plain_number(s.confidence_min_chance),
            "steadyHighChance": _plain_number(s.confidence_steady_high_chance),
            "minGainVsNoChange": _plain_number(s.confidence_min_gain),
            "maxRange": _plain_number(s.confidence_max_range),
            "recentYears": s.confidence_recent_years,
            "cameTrue": {"yearsBefore": list(s.confidence_years_before), **run.came_true},
        },
        "indicators": {
            key: {
                "status": ind.status,
                "hitRate": _finite_or_none(ind.hit_rate),
                "errorVsNoChange": _finite_or_none(ind.error_vs_no_change),
                "checks": int(ind.checks),
                "failedTest": ind.failed_test,
                "trackRecord": ind.track_record,
            }
            for key, ind in run.indicators.items()
        },
    }


def build_projections(
    run: Any,
    meta: MetaPayload,
    countries: CountriesPayload,
    timeseries: TimeseriesPayload,
) -> Json:
    """projections.json: one record per iso3 in countries.json and indicator key
    in meta.indicators. A country the forecast stage did not see gets an
    ``unavailable`` (or ``held_back``) record with its last published score."""
    from src.forecasting.engine import public_record

    years = meta["years"]
    held = {k for k, v in meta["projections"]["indicators"].items() if v["status"] == "held_back"}
    series: dict[str, dict[str, Json]] = {}
    for c in countries:
        iso3 = c["iso3"]
        series[iso3] = {}
        for ind in meta["indicators"]:
            key = ind["key"]
            outcome = run.series.get((iso3, key))
            if outcome is not None:
                series[iso3][key] = public_record(outcome)
                continue
            arr = timeseries.get(iso3, {}).get(key) or []
            last = max((i for i, v in enumerate(arr) if v is not None), default=None)
            series[iso3][key] = {
                "status": "held_back" if key in held else "unavailable",
                "lastYear": years[last] if last is not None else None,
                "lastValue": arr[last] if last is not None else None,
                "years": None, "value": None, "lo": None, "hi": None, "p": None, "outlook": None,
                "confidence": None, "confidenceReasons": None,
            }
    return {"pipelineRunId": meta["pipelineRunId"], "outlookYear": run.outlook_year, "series": series}


# ---------------------------------------------------------------------------
# Validation -- enforce the data contract before upload.
# ---------------------------------------------------------------------------


def validate_payload(
    meta: MetaPayload,
    countries: CountriesPayload,
    timeseries: TimeseriesPayload,
    projections: Optional[Json] = None,
) -> None:
    """Contract section 7. When ``projections`` is given, also section 8
    "Validation"; a failure raises before anything is uploaded."""
    expected_indicators = {ind["key"] for ind in meta["indicators"]}
    num_years = len(meta["years"])

    # Check meta has 8 regions, 7 pillars, 17 subdomains, 32 indicators
    # (28 scored/aggregated + 4 mspi components published for display only,
    # schemaVersion 1.1.0).
    for field, expected in [("regions", 8), ("pillars", 7), ("subdomains", 17), ("indicators", 32)]:
        if len(meta[field]) != expected:
            raise ValueError(f"meta.{field}: expected {expected}, got {len(meta[field])}")

    # Check every country.region is in meta.regions[].code
    valid_regions = {r["code"] for r in meta["regions"]}

    for c in countries:
        if c["region"] not in valid_regions:
            raise ValueError(f"countries[{c['iso3']}].region = {c['region']!r} not in meta.regions")

    # Check set(timeseries.keys()) == set(c["iso3"] for c in countries)
    ts_iso3s = set(timeseries.keys())
    c_iso3s = {c["iso3"] for c in countries}
    if ts_iso3s != c_iso3s:
        missing_in_ts = c_iso3s - ts_iso3s
        extra_in_ts = ts_iso3s - c_iso3s
        raise ValueError(
            f"timeseries ISO3 keys do not match countries: "
            f"missing in timeseries: {missing_in_ts}, extra in timeseries: {extra_in_ts}"
        )
        
    # Check for every iso3 in timeseries: keys() == set(meta.indicators[*].key)
    for iso3, indicators_dict in timeseries.items():
        actual = set(indicators_dict.keys())

        if actual != expected_indicators:
            missing_indicators = expected_indicators - actual
            extra_indicators = actual - expected_indicators
            raise ValueError(
                f"timeseries[{iso3}] indicators keys do not match meta.indicators: "
                f"missing: {missing_indicators}, extra: {extra_indicators}"
            )
        for ind_key, arr in indicators_dict.items():
            if len(arr) != num_years:
                raise ValueError(
                    f"timeseries[{iso3}][{ind_key}] length={len(arr)}, expected {num_years}"
                )
    
    # Check all non-null numeric scores are in [0, 100]
    for c in countries:
        iso3 = c["iso3"]
        for pillar, val in c["scores"].items():
            if val is not None and not (0.0 <= val <= 100.0):
                raise ValueError(f"countries[{iso3}].scores[{pillar}] = {val} out of range [0, 100]")
    
        if c["overall"] is not None and not (0.0 <= c["overall"] <= 100.0):
            raise ValueError(f"countries[{iso3}].overall = {c['overall']} out of range [0, 100]")
        
        for i, v in enumerate(c["trend"]):
            if v is not None and not (0.0 <= v <= 100.0):
                raise ValueError(f"countries[{iso3}].trend[{i}] = {v} out of range [0, 100]")
   
    for iso3, indicators_dict in timeseries.items():
        for fkey, arr in indicators_dict.items():
            for i, v in enumerate(arr):
                if v is not None and not (0.0 <= v <= 100.0):
                    raise ValueError(f"timeseries[{iso3}][{fkey}][{i}] = {v} out of range [0, 100]")

    # Rule 6 (contract §3.1): indicatorStatus, where present, is internally
    # consistent and agrees with the published timeseries.
    for c in countries:
        status_map = c.get("indicatorStatus")
        if status_map is None:
            continue
        iso3 = c["iso3"]
        if not isinstance(status_map, dict):
            raise ValueError(f"countries[{iso3}].indicatorStatus must be an object")
        for key, entry in status_map.items():
            if key not in expected_indicators:
                raise ValueError(f"countries[{iso3}].indicatorStatus[{key}] is not a contract indicator")
            status = entry.get("status")
            missing = entry.get("missingComponents")
            if status not in STATUS_VALUES:
                raise ValueError(f"countries[{iso3}].indicatorStatus[{key}].status = {status!r} invalid")
            if not isinstance(missing, list) or any(not isinstance(m, str) or not m for m in missing):
                raise ValueError(f"countries[{iso3}].indicatorStatus[{key}].missingComponents must be a list of non-empty strings")
            if (status == STATUS_INCOMPLETE) != bool(missing):
                raise ValueError(
                    f"countries[{iso3}].indicatorStatus[{key}]: missingComponents must be non-empty "
                    f"exactly when status is {STATUS_INCOMPLETE!r}"
                )
            has_value = any(v is not None for v in timeseries[iso3].get(key, []))
            if status == STATUS_SCORED and not has_value:
                raise ValueError(f"countries[{iso3}].indicatorStatus[{key}] is scored but timeseries is all null")
            if status != STATUS_SCORED and has_value:
                raise ValueError(f"countries[{iso3}].indicatorStatus[{key}] is {status!r} but timeseries has values")

    # Rule 6 (contract section 7 item 6 and section 8 "Validation").
    enabled = (meta.get("projections") or {}).get("enabled") is True
    if projections is not None:
        from src.projections.validate import validate_projections

        validate_projections(meta, countries, timeseries, projections)
    elif enabled:
        raise ValueError("meta.projections.enabled is true but no projections.json is published")


# ---------------------------------------------------------------------------
# Upload
# ---------------------------------------------------------------------------


def publish(
    repo_root: Path,
    pipeline_run_id: str,
    target_container: str = DASHBOARD_CONTAINER_DEFAULT,
    prefix: str = PUBLISH_PREFIX_DEFAULT,
    *,
    dry_run: bool = False,
    upload_fn: Optional[Any] = None,
    forecast: Optional[Any] = None,
    validated_dir: Optional[Path] = None,
    output_dir: Optional[Path] = None,
) -> None:
    """Build, validate, and publish contract JSON.

    ``forecast`` is the forecast stage's ``ForecastRun``. With it,
    meta.projections is enabled and projections.json is published; without
    it (forecasts off or the stage failed), meta.projections is the disabled
    shape and projections.json is not uploaded.

    Every file is validated before the first upload. Atomicity: payload files
    (countries, timeseries, projections) upload first; ``meta.json`` is written
    LAST. projections.json is uploaded gzip-compressed with
    ``Content-Encoding: gzip``; a dry run writes plain JSON. Inject
    ``upload_fn`` in tests to record uploads.
    """
    load_dotenv()
    inputs = load_inputs(repo_root, pipeline_run_id, validated_dir=validated_dir)
    meta = build_meta(inputs)
    countries = build_countries(inputs)
    timeseries = build_timeseries(inputs)
    projections: Optional[Json] = None
    if forecast is not None:
        meta["projections"] = build_projections_meta(forecast)
        projections = build_projections(forecast, meta, countries, timeseries)
    validate_payload(meta, countries, timeseries, projections)

    def _dumps(obj: Any) -> bytes:
        return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")

    plain_files: list[tuple[str, bytes]] = [
        ("countries.json", _dumps(countries)),
        ("timeseries.json", _dumps(timeseries)),
    ]
    if projections is not None:
        plain_files.append(("projections.json", _dumps(projections)))
    meta_bytes = _dumps(meta)

    if dry_run and upload_fn is None:
        out = Path(output_dir) if output_dir else repo_root / "data" / "organized" / prefix
        out.mkdir(parents=True, exist_ok=True)
        # Mirror Azure order: payloads then meta last. A stale projections.json
        # from an earlier run must not sit beside a disabled meta.json.
        if projections is None and (out / "projections.json").exists():
            (out / "projections.json").unlink()
        for name, data in plain_files:
            (out / name).write_bytes(data)
        (out / "meta.json").write_bytes(meta_bytes)
        print(f"Dry run complete. Files written to {out} (meta.json last)")
        return

    # Azure upload. Validate credentials before attempting any upload,
    # unless a test injects upload_fn.
    if upload_fn is None:
        # Service principal when the AZURE_* triple is set, otherwise the
        # default chain (managed identity in the Container Apps Job).
        account_url = _account_url()
        if not account_url:
            raise EnvironmentError("Missing required env var: AZURE_STORAGE_ACCOUNT_URL")
        container = BlobServiceClient(
            account_url=account_url,
            credential=blob_credential(),
        ).get_container_client(target_container)
        upload_fn = azure_container_uploader(container)

    blob_settings = ContentSettings(
        content_type="application/json; charset=utf-8",
        cache_control="public, max-age=3600",
    )
    gzip_settings = ContentSettings(
        content_type="application/json; charset=utf-8",
        content_encoding="gzip",
        cache_control="public, max-age=3600",
    )
    payload_files: list[tuple[str, bytes, Any]] = []
    for name, data in plain_files:
        if name == "projections.json":
            payload_files.append((name, gzip.compress(data, mtime=0), gzip_settings))
        else:
            payload_files.append((name, data, blob_settings))

    written = upload_payloads_then_meta(
        upload_fn,
        prefix=prefix,
        payload_files=payload_files,
        meta_name="meta.json",
        meta_bytes=meta_bytes,
        payload_content_settings=blob_settings,
        meta_content_settings=blob_settings,
    )
    for blob_name in written:
        print(f"Uploaded {blob_name}")

    # Optional bookkeeping after readiness (meta). Not the ready marker.
    manifest = {
        "schemaVersion": CONTRACT_VERSION,
        "publishedAt": datetime.now(timezone.utc).isoformat(),
        "pipelineRunId": pipeline_run_id,
        "files": [prefix + name for name, _ in plain_files] + [prefix + "meta.json"],
    }
    manifest_data = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
    upload_fn(
        prefix + "manifest.json",
        manifest_data,
        ContentSettings(
            content_type="application/json; charset=utf-8",
            cache_control="no-cache",
        ),
    )
    print(f"Uploaded {prefix}manifest.json, publish complete (meta was readiness marker)")


if __name__ == "__main__":
    import sys, os
    sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

    from src.pipeline.utils import project_root

    # Usage:
    #   python -m src.upload.publish_dashboard            # dry run (default)
    #   python -m src.upload.publish_dashboard --azure    # upload to Azure Blob
    azure = "--azure" in sys.argv
    run_id = next((sys.argv[i + 1] for i, a in enumerate(sys.argv) if a == "--run-id" and i + 1 < len(sys.argv)), "manual-run")

    publish(
        repo_root=project_root(),
        pipeline_run_id=run_id,
        dry_run=not azure,
    )
