"""Calibration factors, held-out test and the per-indicator publish test."""
from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest
import yaml
from scipy.stats import norm

from src.forecasting.calibration import (
    Check,
    IndicatorTest,
    calibration_factors,
    held_out_test,
    narrowing_share,
    publish_decision,
    split_halves,
)
from src.forecasting.config import ForecastSettings
from src.pipeline.utils import project_root


@pytest.fixture()
def settings() -> ForecastSettings:
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    return ForecastSettings.from_config(cfg)


def _iso(i: int) -> str:
    return f"{chr(65 + i % 26)}{chr(65 + (i // 26) % 26)}{chr(65 + (i // 676) % 26)}"


def _checks(key, n, *, scale=1.0, horizon=1, seed=0, err_ratio=0.9):
    rng = np.random.default_rng(seed)
    z = rng.normal(0.0, scale, n)
    out = []
    for i, zi in enumerate(z):
        out.append(Check(
            iso3=_iso(i),
            key=key, horizon=horizon, z=float(zi),
            err_model=abs(float(zi)) * err_ratio, err_naive=abs(float(zi)),
        ))
    return out


def test_k_is_band_quantile_of_abs_z_over_normal_z(settings):
    checks = _checks("u5mr", 400, scale=1.7)
    k = calibration_factors(checks, ["u5mr"], settings)
    absz = np.abs([c.z for c in checks])
    expected = np.quantile(absz, settings.band_level) / norm.ppf(0.5 + settings.band_level / 2)
    assert k["u5mr"][1].k == pytest.approx(expected)
    assert k["u5mr"][1].source == "indicator"
    assert k["u5mr"][1].checks == 400


def test_k_pooled_when_indicator_has_too_few_checks(settings):
    many = _checks("u5mr", settings.calibration_min_checks + 50, scale=1.0, seed=1)
    few = _checks("mmr", settings.calibration_min_checks - 1, scale=3.0, seed=2)
    k = calibration_factors(many + few, ["u5mr", "mmr"], settings)
    pooled = np.quantile(np.abs([c.z for c in many + few]), settings.band_level) / settings.z_band
    assert k["mmr"][1].source == "pooled"
    assert k["mmr"][1].k == pytest.approx(pooled)
    assert k["u5mr"][1].source == "indicator"
    # A horizon with no checks at all still gets a factor (pooled fallback).
    assert k["u5mr"][settings.max_horizon].k > 0


def test_split_halves_alternates_sorted_iso3():
    a, b = split_halves(["KEN", "AFG", "BRA", "ZAF", "CAN"])
    assert a == {"AFG", "CAN", "ZAF"}
    assert b == {"BRA", "KEN"}


def test_held_out_hit_rate_near_band_level_when_errors_are_scaled_normal(settings):
    checks = []
    for h in range(1, settings.max_horizon + 1):
        checks += _checks("u5mr", 900, scale=2.0 * h, horizon=h, seed=h)
    iso3s = sorted({c.iso3 for c in checks})
    result = held_out_test(checks, iso3s, ["u5mr"], settings)["u5mr"]
    assert result.checks == len(checks)
    assert abs(result.hit_rate - settings.band_level) < 0.03
    assert result.error_vs_no_change == pytest.approx(-0.1, abs=1e-9)


def test_publish_decision_rules(settings):
    ok = IndicatorTest(hit_rate=0.79, error_vs_no_change=-0.05, checks=500)
    assert publish_decision(ok, settings) == ("forecast", None)
    low = replace(ok, hit_rate=0.61)
    assert publish_decision(low, settings) == ("held_back", "hit_rate")
    worse = replace(ok, error_vs_no_change=0.2)
    assert publish_decision(worse, settings) == ("held_back", "error_vs_no_change")
    both = IndicatorTest(hit_rate=0.5, error_vs_no_change=0.5, checks=10)
    assert publish_decision(both, settings) == ("held_back", "hit_rate")
    none = IndicatorTest(hit_rate=None, error_vs_no_change=None, checks=0)
    assert publish_decision(none, settings) == ("held_back", "insufficient_checks")
    # Edges of the tolerance pass (no floating point surprise at 0.75 / 0.85).
    assert publish_decision(replace(ok, hit_rate=0.75), settings)[0] == "forecast"
    assert publish_decision(replace(ok, hit_rate=0.85), settings)[0] == "forecast"
    assert publish_decision(replace(ok, error_vs_no_change=0.1), settings)[0] == "forecast"


def test_narrowing_share_compares_the_outlook_year_with_earlier_years():
    # Widths by horizon: k * sd.
    widening = [1.0, 1.4, 1.7]
    k = {1: 6.2, 2: 8.4, 3: 2.2, 4: 0.7}
    assert narrowing_share([widening, widening], k) == 1.0
    assert narrowing_share([widening, widening], {1: 1.0, 2: 1.0, 3: 1.0, 4: 1.0}) == 0.0
    # Narrower in the middle, widest at the outlook year: not narrowing.
    assert narrowing_share([widening], {1: 0.5, 2: 0.3, 3: 0.6, 4: 1.0}) == 0.0
    # One series runs to horizon 4, where its band is narrower.
    assert narrowing_share([widening, [1.0, 1.4, 1.7, 2.0]], {1: 1.0, 2: 1.0, 3: 1.0, 4: 0.8}) == 0.5
    assert narrowing_share([], k) is None


def test_indicator_whose_range_narrows_is_held_back(settings):
    ok = IndicatorTest(hit_rate=0.80, error_vs_no_change=-0.05, checks=500)
    assert publish_decision(ok, settings, narrowing=1.0) == ("held_back", "range_narrows")
    assert publish_decision(ok, settings, narrowing=0.51) == ("held_back", "range_narrows")
    assert publish_decision(ok, settings, narrowing=0.5) == ("forecast", None)
    assert publish_decision(ok, settings, narrowing=None) == ("forecast", None)
    # The two older tests are reported first.
    assert publish_decision(replace(ok, hit_rate=0.6), settings, narrowing=1.0) == ("held_back", "hit_rate")
