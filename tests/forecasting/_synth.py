"""Synthetic inputs for forecast-stage tests.

Builds a small repo layout under a temporary folder: ``indicators/`` copied
from the real repo, and ``data/interim/validated/`` with pillar scores and an
``Indicator_Scores_Full.csv`` whose raw values are random walks scored with
the real scorer factory. No real data is read.
"""
from __future__ import annotations

import shutil
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd

from src.calculating.factory import IndicatorScorerFactory
from src.calculating.pillar_taxonomy import load_taxonomy

REPO_ROOT = Path(__file__).resolve().parents[2]
REGIONS = {"afe", "afw", "eap", "eca", "lcr", "mna", "sar", "nam"}
PILLARS = ["health", "ag", "si", "women", "climate", "ctx", "pri"]

# (low, high) of the starting raw level per series code. Everything else
# starts between 20 and 80.
_LEVELS = {
    "SH_TBS_INCD": (20.0, 400.0),
    "SH_STA_MALR": (2.0, 200.0),
    "SH_STA_MORT": (20.0, 900.0),
    "SH_DYN_MORT": (5.0, 150.0),
    "SP_DYN_ADKL": (5.0, 150.0),
    "GII_INDEX": (0.1, 0.7),
    "ND_GAIN_VULN": (0.3, 0.6),
    "MPI_INDEX": (0.01, 0.5),
    "DC_TOF_AGRL": (0.001, 0.05),
    "EN.POP.DNST": (5.0, 400.0),
    "SH_STA_WASHARI": (5.0, 200.0),
}


def series_codes() -> dict[str, str]:
    """series_code -> frontend key for every published indicator."""
    return {t.series_code: t.frontend_key for t in load_taxonomy() if t.series_code}


def pick_countries(n: int) -> list[tuple[str, str]]:
    codes = pd.read_csv(REPO_ROOT / "indicators" / "country_codes.csv")
    codes = codes[codes["wb_region_code"].isin(REGIONS)].sort_values("iso3")
    return [(r.iso3, r.name) for r in codes.head(n).itertuples(index=False)]


def random_walk(rng: np.random.Generator, years: list[int], code: str) -> np.ndarray:
    lo, hi = _LEVELS.get(code, (20.0, 80.0))
    level = rng.uniform(lo, hi)
    drift = rng.normal(0.0, 0.02)
    steps = rng.normal(drift, 0.04, size=len(years))
    values = level * np.exp(np.cumsum(steps))
    if hi <= 100.0 and lo >= 1.0:
        values = np.clip(values, 0.5, 99.5)
    return values


def score_frame(raw: pd.DataFrame, below_benchmark: str = "soft_floor") -> pd.DataFrame:
    """Score a raw frame per series_code the same way score_indicators does."""
    factory = IndicatorScorerFactory(below_benchmark=below_benchmark)
    out = raw.copy()
    parts = []
    for code, group in out.groupby("series_code", dropna=False):
        parts.append(factory.for_series(code).score(group))
    out["score"] = pd.concat(parts).sort_index()
    return out


def build_scored_frame(
    countries: list[tuple[str, str]],
    years: list[int],
    *,
    seed: int = 7,
    codes: Optional[list[str]] = None,
    gap_share: float = 0.05,
    below_benchmark: str = "soft_floor",
) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    code_list = codes or sorted(series_codes())
    rows = []
    for iso3, name in countries:
        for code in code_list:
            values = random_walk(rng, years, code)
            keep = rng.random(len(years)) >= gap_share
            keep[-1] = True
            for year, value, k in zip(years, values, keep):
                if k:
                    rows.append({
                        "country_code": iso3, "country_name": name, "year": year,
                        "value": float(value), "indicator": code, "series_code": code,
                    })
    raw = pd.DataFrame(rows)
    return score_frame(raw, below_benchmark)


def write_repo(
    root: Path,
    scored: pd.DataFrame,
    countries: list[tuple[str, str]],
    years: list[int],
) -> Path:
    """Write indicators/ and data/interim/validated/ under ``root``."""
    shutil.copytree(REPO_ROOT / "indicators", root / "indicators", dirs_exist_ok=True)
    validated = root / "data" / "interim" / "validated"
    validated.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(11)
    pillar_rows = []
    sub_rows = []
    for iso3, name in countries:
        for year in years:
            for pk in PILLARS:
                score = float(rng.uniform(10, 90))
                pillar_rows.append({
                    "country_code": iso3, "country_name": name, "year": year,
                    "pillar_key": pk, "pillar_score": score,
                    "subdomain_count": 1, "basket_size": 1,
                })
                sub_rows.append({
                    "country_code": iso3, "country_name": name, "year": year,
                    "pillar_key": pk, "subdomain_key": pk, "subdomain_score": score,
                    "indicator_count": 1, "basket_size": 1,
                })
    pd.DataFrame(pillar_rows).to_csv(validated / "pillarscores.csv", index=False)
    pd.DataFrame(sub_rows).to_csv(validated / "subdomainscores.csv", index=False)
    scored.to_csv(validated / "Indicator_Scores_Full.csv", index=False)
    return validated


def make_repo(
    root: Path,
    *,
    n_countries: int = 16,
    years: Optional[list[int]] = None,
    seed: int = 7,
) -> tuple[Path, pd.DataFrame]:
    years = years or list(range(2000, 2025))
    countries = pick_countries(n_countries)
    scored = build_scored_frame(countries, years, seed=seed)
    validated = write_repo(root, scored, countries, years)
    return validated, scored
