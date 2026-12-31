from __future__ import annotations

import pandas as pd
import pytest

from src.calculating import pipeline
from src.calculating.pipeline import _apply_agoda_gdp_normalization


def _frame(*recs):
    return pd.DataFrame(recs, columns=["country_code", "year", "series_code", "value"])


def test_agoda_converts_to_ratio_when_gdp_present():
    # price year 2024: KD[2024] == CD[2024], so KD[2015]/KD[2024]*CD[2024]
    # rebases to the same 1,000,000,000.0 figure used by the raw ratio below.
    df = _frame(
        ("KEN", 2015, "DC_TOF_AGRL", 20.0),
        ("KEN", 2015, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2024, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2024, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    )
    out = _apply_agoda_gdp_normalization(df)
    assert out.loc[out["series_code"] == "DC_TOF_AGRL", "value"].iloc[0] == 0.02


def test_agoda_missing_gdp_for_year_becomes_nan():
    df = _frame(
        ("KEN", 2015, "DC_TOF_AGRL", 20.0),
        ("KEN", 2016, "DC_TOF_AGRL", 27.1),
        ("KEN", 2015, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        # no 2016 NY.GDP.MKTP.KD row, so 2016 has no rebased GDP
        ("KEN", 2024, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2024, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    )
    out = _apply_agoda_gdp_normalization(df).query("series_code == 'DC_TOF_AGRL'").set_index("year")["value"]
    assert out[2015] == 0.02 and pd.isna(out[2016])


def test_agoda_missing_anchor_year_becomes_nan_for_every_year():
    # KD exists for the aid year but not for the 2024 price year, so the country
    # has no rebased GDP in any year (decided 2026-11-03).
    df = _frame(
        ("KEN", 2015, "DC_TOF_AGRL", 20.0),
        ("KEN", 2015, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2015, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    )
    out = _apply_agoda_gdp_normalization(df)
    assert pd.isna(out.loc[out["series_code"] == "DC_TOF_AGRL", "value"].iloc[0])


def test_agoda_zero_gdp_becomes_nan():
    df = _frame(("KEN", 2015, "DC_TOF_AGRL", 20.0), ("KEN", 2015, "NY.GDP.MKTP.CD", 0.0))
    out = _apply_agoda_gdp_normalization(df)
    assert pd.isna(out.loc[out["series_code"] == "DC_TOF_AGRL", "value"].iloc[0])


def test_agoda_with_no_gdp_at_all_becomes_nan():
    df = _frame(("KEN", 2015, "DC_TOF_AGRL", 20.0), ("KEN", 2015, "OTHER", 7.0))
    out = _apply_agoda_gdp_normalization(df)
    assert pd.isna(out.loc[out["series_code"] == "DC_TOF_AGRL", "value"].iloc[0])
    assert out.loc[out["series_code"] == "OTHER", "value"].iloc[0] == 7.0


def _two_price_years():
    return _frame(
        ("KEN", 2015, "DC_TOF_AGRL", 20.0),
        ("KEN", 2015, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2022, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2022, "NY.GDP.MKTP.CD", 1_000_000_000.0),
        ("KEN", 2024, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("KEN", 2024, "NY.GDP.MKTP.CD", 1_250_000_000.0),
    )


def _ratio(df):
    out = _apply_agoda_gdp_normalization(df)
    return out.loc[out["series_code"] == "DC_TOF_AGRL", "value"].iloc[0]


def test_agoda_divides_by_gdp_in_the_price_year_of_the_aid_series():
    """The source reports aid in constant 2024 dollars: 20 million / 1.25 billion."""
    assert _ratio(_two_price_years()) == pytest.approx(0.016)


def _reviewed_as(monkeypatch, description):
    monkeypatch.setattr(pipeline, "load_reviewed_series", lambda: {"DC_TOF_AGRL": {"description": description}})


def test_price_year_follows_the_reviewed_source_text(monkeypatch):
    _reviewed_as(monkeypatch, "Total official flows (millions of constant 2022 United States dollars)")
    assert _ratio(_two_price_years()) == pytest.approx(0.02)


def test_source_text_without_a_price_year_stops_the_run(monkeypatch):
    _reviewed_as(monkeypatch, "Total official flows (millions of United States dollars)")
    with pytest.raises(ValueError, match="price year"):
        _ratio(_two_price_years())
