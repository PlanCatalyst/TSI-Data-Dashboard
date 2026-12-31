from __future__ import annotations

import re
from pathlib import Path
from typing import Iterable, Optional

import numpy as np
import pandas as pd

from src.calculating.dimensions import select_dimensions
from src.calculating.factory import IndicatorScorerFactory
from src.calculating.mspi import append_mspi_rows, mspi_country_status
from src.calculating.pillar_aggregate import compute_pillar_scores, compute_subdomain_scores
from src.calculating.pillar_aggregate import compute_pillar_scores, compute_subdomain_scores
from src.calculating.pillar_taxonomy import series_code_to_filename
from src.clean.source_series import load_reviewed_series
from src.utils.country_identity import resolve as _resolve_iso3

# World Bank series used only as a join helper for SDG 2.a.2 (agoda) scoring.
_GDP_SERIES_CODE = "NY.GDP.MKTP.CD"
_GDP_CONSTANT_SERIES_CODE = "NY.GDP.MKTP.KD"
_AGODA_SERIES_CODE = "DC_TOF_AGRL"
# Oldest GDP, in years before the price year, that is carried forward to it. The
# same limit as the oldest last observation a forecast accepts.
_MAX_PRICE_YEAR_GAP = 3

# settings.yaml runtime.interim_data key for the World Bank country metadata
# (lending type / IDS scope), and the sidecar the publisher reads.
COUNTRY_METADATA_KEY = "wb_country_metadata"
INDICATOR_STATUS_FILENAME = "indicator_status.csv"


def _load_interim_frames(paths: Iterable[Path]) -> pd.DataFrame:
    """Load and concatenate one or more cleaned interim CSVs.

    Non-SDG sources (UNDP HDR, OWID, ...) write the same minimum schema
    (country_code, country_name, year, value, indicator, series_code) but
    may not have every UN SDG column. Missing columns are filled with NA so
    the downstream groupby on series_code still works.
    """
    frames: list[pd.DataFrame] = []
    for p in paths:
        if p is None:
            continue
        path = Path(p)
        if not path.exists():
            continue
        frames.append(pd.read_csv(path))
    if not frames:
        raise FileNotFoundError("No interim CSVs found for scoring")
    return pd.concat(frames, ignore_index=True, sort=False)


def _aid_price_year() -> int:
    """The year whose dollars the aid series is in, read from its reviewed text.

    The source moves this year from time to time. The clean stage stops when
    the text changes, so updating the reviewed text also moves the GDP basis.
    """
    text = load_reviewed_series()[_AGODA_SERIES_CODE]["description"]
    match = re.search(r"constant (\d{4})", text)
    if match is None:
        raise ValueError(f"{_AGODA_SERIES_CODE}: no price year in the reviewed text {text!r}")
    return int(match.group(1))


def _gdp_values(df: pd.DataFrame, series_code: str, name: str) -> pd.DataFrame:
    return (
        df.loc[df["series_code"] == series_code, ["country_code", "year", "value"]]
        .dropna(subset=["value"])
        .drop_duplicates(["country_code", "year"])
        .rename(columns={"value": name})
        .astype({name: float})
    )


def _rebased_gdp(df: pd.DataFrame, price_year: int) -> pd.DataFrame:
    """GDP at every available year, expressed in ``price_year`` dollars.

    Aid (DC_TOF_AGRL) is reported in constant dollars of that year; GDP in
    current dollars mixes price levels across years, so the ratio moved with
    inflation rather than with the real aid share. This rebases GDP onto the
    same constant-dollar basis: take the constant-dollar GDP series
    (NY.GDP.MKTP.KD) for every year and scale it by the country's
    current-dollar to constant-dollar ratio in the price year, so the price
    year matches its own current-dollar GDP and every other year inherits the
    same price basis.

    A country with no GDP in the price year uses the ratio of its latest year
    with both series, at most ``_MAX_PRICE_YEAR_GAP`` years earlier, multiplied
    by US price growth from that year to the price year. Without such a year
    the country gets no rebased GDP for any year.
    """
    kd = _gdp_values(df, _GDP_CONSTANT_SERIES_CODE, "_kd")
    cd = _gdp_values(df, _GDP_SERIES_CODE, "_cd")

    ratios = kd.merge(cd, on=["country_code", "year"])
    ratios = ratios[(ratios["_kd"] > 0) & ratios["year"].between(price_year - _MAX_PRICE_YEAR_GAP, price_year)]
    ratios["_ratio"] = ratios["_cd"] / ratios["_kd"]
    us = ratios.loc[ratios["country_code"] == "USA"].set_index("year")["_ratio"]

    latest = ratios.sort_values("year").drop_duplicates("country_code", keep="last")
    growth = latest["year"].map(us.get(price_year, np.nan) / us).where(latest["year"] != price_year, 1.0)
    latest = latest.assign(_ratio=latest["_ratio"] * growth)

    basis = kd.merge(latest[["country_code", "_ratio"]], on="country_code")
    basis["_gdp"] = basis["_kd"] * basis["_ratio"]
    return basis.loc[basis["_gdp"].notna(), ["country_code", "year", "_gdp"]]


def _apply_agoda_gdp_normalization(df: pd.DataFrame) -> pd.DataFrame:
    """Convert SDG 2.a.2 ag flows (millions USD) to ag-flow/GDP ratio.

    GoalRatioScorer(goal=0.02) expects the 2%-of-GDP target on a unitless ratio.
    Raw USD millions saturated every country to score 0 (issue #3). GDP is
    rebased onto the constant-dollar basis of the aid series before dividing (see
    _rebased_gdp). Rows with no usable GDP for the country-year become NaN,
    never raw USD.
    """
    if "series_code" not in df.columns or _AGODA_SERIES_CODE not in df["series_code"].values:
        return df

    gdp = _rebased_gdp(df, _aid_price_year())
    work = df.copy()
    agoda_mask = work["series_code"] == _AGODA_SERIES_CODE
    if gdp.empty:
        work.loc[agoda_mask, "value"] = np.nan
        return work
    agoda = work.loc[agoda_mask, ["country_code", "year", "value"]].merge(
        gdp, on=["country_code", "year"], how="left"
    )
    valid = (
        agoda["value"].notna()
        & agoda["_gdp"].notna()
        & (agoda["_gdp"].astype(float) > 0)
    )
    agoda["value"] = agoda["value"].astype(float)
    agoda.loc[valid, "value"] = (
        agoda.loc[valid, "value"] * 1_000_000.0
    ) / agoda.loc[valid, "_gdp"].astype(float)
    agoda.loc[~valid, "value"] = np.nan
    work.loc[agoda_mask, "value"] = agoda["value"].values
    return work


def scoring_inputs(
    runtime_cfg: dict, repo_root: Path
) -> tuple[Optional[Path], list[Path], Optional[Path]]:
    """Resolve ``runtime.interim_data`` into scoring-stage inputs.

    Returns ``(unsdg_csv, extra_interim_csvs, country_metadata_csv)``. The
    country metadata is a scope input for the status sidecar, not a scoreable
    series, so it is kept out of the concatenated interim frame.
    """
    interim_data = (runtime_cfg or {}).get("interim_data") or {}
    unsdg_rel = interim_data.get("unsdg")
    metadata_rel = interim_data.get(COUNTRY_METADATA_KEY)
    extras = [
        repo_root / rel
        for key, rel in interim_data.items()
        if key not in ("unsdg", COUNTRY_METADATA_KEY) and rel
    ]
    return (
        (repo_root / unsdg_rel) if unsdg_rel else None,
        extras,
        (repo_root / metadata_rel) if metadata_rel else None,
    )


def load_harmonized_interim(
    interim_path: Path, extra_paths: Optional[Iterable[Path]] = None
) -> pd.DataFrame:
    """Load every interim CSV and harmonise ``country_code`` to ISO3.

    Shared by scoring and by the mspi status derivation, which needs the
    unscored component series that ``score_indicators`` later drops.
    """
    df = _load_interim_frames([interim_path, *(extra_paths or [])])

    # Harmonize the join key to ISO3 across all sources BEFORE aggregation.
    # UN SDG cleaned rows carry UN M49 numeric codes (e.g. "4"); UNDP HDR /
    # ND-GAIN / WGI carry ISO3 ("AFG"). Pillar aggregation groups by
    # country_code and the publisher joins on ISO3, so without this, the
    # SDG-derived pillars (health/ag/si) never match the ISO3-keyed
    # country_codes.csv and silently drop out of the published payload.
    # resolve() passes ISO3 through and maps M49/name -> ISO3; unresolvable
    # codes (regional aggregates) become NaN and are dropped downstream.
    if "country_code" in df.columns:
        code_map = {c: _resolve_iso3(c) for c in df["country_code"].unique()}
        df["country_code"] = df["country_code"].map(code_map)
        df = df.dropna(subset=["country_code"])
    return df


def derive_indicator_status(
    harmonized: pd.DataFrame, country_metadata_csv: Optional[Path]
) -> pd.DataFrame:
    """Country-level indicator status sidecar (contract §3.1). Only mspi today."""
    meta = None
    if country_metadata_csv is not None and Path(country_metadata_csv).exists():
        meta = pd.read_csv(country_metadata_csv)
    return mspi_country_status(harmonized, meta)


def score_indicators(
    interim_path: Path,
    extra_paths: Optional[Iterable[Path]] = None,
    harmonized: Optional[pd.DataFrame] = None,
    below_benchmark: str = "clamp",
) -> pd.DataFrame:
    df = (
        harmonized.copy()
        if harmonized is not None
        else load_harmonized_interim(interim_path, extra_paths)
    )

    df = _apply_agoda_gdp_normalization(df)
    df = append_mspi_rows(df)
    # One row per (country, year, series) before anything is scored (DQ-02).
    df = select_dimensions(df)

    # Only score rows whose series_code is one the factory knows about.
    # Component-only rows (e.g. ND-GAIN per-indicator scores written for
    # transparency) carry a NaN series_code and would otherwise fall through
    # to the default SimpleDirectionalScorer with nonsensical results.
    known = set(IndicatorScorerFactory()._scorers.keys())  # noqa: SLF001
    if "series_code" in df.columns:
        df = df[df["series_code"].isin(known)].copy()
    else:
        # No series_code column at all - nothing to score.
        df = df.iloc[0:0].copy()

    factory = IndicatorScorerFactory(below_benchmark=below_benchmark)
    scores = []

    for series_code, group in df.groupby("series_code", dropna=False):
        try:
            scorer = factory.for_series(series_code)
        except KeyError:
            # Leave indicators without explicit scoring rules unchanged.
            scores.append(pd.Series(index=group.index, data=pd.NA, dtype="float"))
            continue

        scores.append(scorer.score(group))

    df["score"] = pd.concat(scores).sort_index()
    # Flag rows where a valid value was pushed down to 0.0
    df["floored_to_zero"] = df["score"].eq(0.0) & df["value"].notna()
    return df


def write_indicator_files(scored_df: pd.DataFrame, validated_dir: Path) -> None:
    indicators_dir = validated_dir / "indicatorscores"
    indicators_dir.mkdir(parents=True, exist_ok=True)
    filename_map = series_code_to_filename()

    for series_code, group in scored_df.groupby("series_code", dropna=False):
        filename = filename_map.get(series_code)
        if not filename:
            continue
        out_path = indicators_dir / filename
        group.to_csv(out_path, index=False)


def run_pipeline(
    interim_csv: Path,
    validated_dir: Path,
    extra_interim_csvs: Optional[Iterable[Path]] = None,
    country_metadata_csv: Optional[Path] = None,
    below_benchmark: str = "clamp",
) -> None:
    validated_dir.mkdir(parents=True, exist_ok=True)

    harmonized = load_harmonized_interim(interim_csv, extra_interim_csvs)
    scored_df = score_indicators(interim_csv, harmonized=harmonized, below_benchmark=below_benchmark)

    # Phase 1 – full indicator scores with all disaggregations.
    scored_path = validated_dir / "Indicator_Scores_Full.csv"
    scored_df.to_csv(scored_path, index=False)

    # Country-level indicator status sidecar (contract §3.1). Written only
    # when the scope input exists so the publisher can tell "no status model"
    # from "status model, every country out of scope".
    if country_metadata_csv is not None and Path(country_metadata_csv).exists():
        status_df = derive_indicator_status(harmonized, country_metadata_csv)
        status_df.to_csv(validated_dir / INDICATOR_STATUS_FILENAME, index=False)

    # Per-indicator files.
    write_indicator_files(scored_df, validated_dir)

    # Phase 2 - pillar-oriented aggregation for the frontend taxonomy.
    # Emitted in pipeline ("higher = more need") orientation; the publish step
    # inverts before sending JSON. See indicators/SCORING_AUDIT.md.
    subdomain_scores = compute_subdomain_scores(scored_df)
    pillar_scores = compute_pillar_scores(subdomain_scores)

    subdomain_scores = subdomain_scores.sort_values(
        by=["country_name", "year", "pillar_key", "subdomain_key"],
        kind="mergesort",
    )
    pillar_scores = pillar_scores.sort_values(
        by=["country_name", "year", "pillar_key"],
        kind="mergesort",
    )

    subdomain_scores.to_csv(validated_dir / "subdomainscores.csv", index=False)
    pillar_scores.to_csv(validated_dir / "pillarscores.csv", index=False)


if __name__ == "__main__":
    import yaml

    repo_root = Path(__file__).resolve().parents[2]
    settings_path = repo_root / "src" / "config" / "settings.yaml"
    with open(settings_path, encoding="utf-8") as f:
        cfg = yaml.safe_load(f) or {}
    paths = cfg.get("paths") or {}
    runtime = cfg.get("runtime") or {}
    interim_data = runtime.get("interim_data") or {}
    unsdg_rel = interim_data.get("unsdg")
    validated_rel = paths.get("data_interim_validated", "data/interim/validated/")
    if not unsdg_rel:
        raise ValueError("settings.yaml missing runtime.interim_data.unsdg")
    interim_csv = repo_root / unsdg_rel
    validated_dir = repo_root / validated_rel
    _, extras, metadata_csv = scoring_inputs(runtime, repo_root)
    below_benchmark = (cfg.get("scoring") or {}).get("below_benchmark", "clamp")
    run_pipeline(
        interim_csv,
        validated_dir,
        extra_interim_csvs=extras,
        country_metadata_csv=metadata_csv,
        below_benchmark=below_benchmark,
    )
