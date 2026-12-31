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


# US prices rise 25% from each earlier year to 2024: KD stays at 1 billion while
# current-dollar GDP goes from 1 to 1.25 billion.
_US = [("USA", y, "NY.GDP.MKTP.KD", 1_000_000_000.0) for y in (2020, 2021, 2022, 2024)] + [
    ("USA", 2020, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    ("USA", 2021, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    ("USA", 2022, "NY.GDP.MKTP.CD", 1_000_000_000.0),
    ("USA", 2024, "NY.GDP.MKTP.CD", 1_250_000_000.0),
]


def _last_gdp_in(year, *extra):
    return _frame(
        ("SYR", 2015, "DC_TOF_AGRL", 20.0),
        ("SYR", 2015, "NY.GDP.MKTP.KD", 2_000_000_000.0),
        ("SYR", year, "NY.GDP.MKTP.KD", 1_000_000_000.0),
        ("SYR", year, "NY.GDP.MKTP.CD", 500_000_000.0),
        *extra,
    )


@pytest.mark.parametrize("year", [2021, 2022])
def test_recent_gdp_is_carried_to_the_price_year_with_us_price_growth(year):
    """GDP 2015 = 2/1 x 0.5 billion x 1.25 = 1.25 billion; 20 million / 1.25 billion."""
    assert _ratio(_last_gdp_in(year, *_US)) == pytest.approx(0.016)


def test_gdp_older_than_three_years_is_not_carried_forward():
    assert pd.isna(_ratio(_last_gdp_in(2020, *_US)))


def test_no_estimate_without_us_gdp():
    assert pd.isna(_ratio(_last_gdp_in(2022)))


def test_a_country_with_gdp_in_the_price_year_is_never_estimated():
    df = pd.concat([_two_price_years(), _frame(*_US)], ignore_index=True)
    assert _ratio(df) == pytest.approx(0.016)
    df.loc[df["country_code"] == "USA", "value"] *= 7.0
    assert _ratio(df) == pytest.approx(0.016)
