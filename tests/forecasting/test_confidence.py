"""Confidence level of a forecast label (docs/data-contract.md section 8)."""
from __future__ import annotations

from dataclasses import replace

import pytest

from src.forecasting.confidence import ConfidenceRules, assess_confidence, largest_recent_change

RULES = ConfidenceRules(min_chance=0.8, steady_high_chance=0.9, min_gain_vs_no_change=0.05,
                        max_range=10.0, recent_years=10)
# Rising 1 point a year for 12 years: the largest one-year change is 1 point.
HISTORY = [(2013 + i, 50.0 + i) for i in range(12)]
GOOD = dict(chance=0.85, value=65.0, lo=62.0, hi=68.0, last_value=61.0, history=HISTORY,
            error_vs_no_change=-0.12, rules=RULES)


def _assess(label="improving", **changes):
    return assess_confidence(label, **{**GOOD, **changes})


@pytest.mark.parametrize("label", ["improving", "worsening"])
def test_direction_passing_all_four_checks_is_high(label):
    assert _assess(label) == ("high", [])


@pytest.mark.parametrize("change,reason", [
    ({"chance": 0.7995}, "low_chance"),
    ({"error_vs_no_change": -0.0499}, "small_gain"),
    ({"error_vs_no_change": None}, "small_gain"),
    ({"lo": 59.9, "hi": 70.0}, "wide_range"),
    ({"history": HISTORY[:-1] + [(2024, 65.1)]}, "recent_jump"),
])
def test_direction_missing_one_check_is_medium(change, reason):
    assert _assess(**change) == ("medium", [reason])


def test_direction_missing_two_or_more_is_low_and_keeps_the_order():
    assert _assess(chance=0.7, error_vs_no_change=0.06) == ("low", ["low_chance", "small_gain"])
    level, reasons = _assess(chance=0.7, error_vs_no_change=0.06, lo=50.0, hi=70.0,
                             history=[(2020, 40.0), (2021, 61.0)])
    assert (level, reasons) == ("low", ["low_chance", "small_gain", "wide_range", "recent_jump"])


def test_exact_thresholds_pass():
    assert _assess(chance=0.8, error_vs_no_change=-0.05, lo=60.0, hi=70.0,
                   history=[(2023, 57.0), (2024, 61.0)]) == ("high", [])


def test_steady_uses_the_chance_and_the_range_only():
    steady = dict(error_vs_no_change=0.09, value=61.0, history=[(2023, 20.0), (2024, 61.0)])
    assert _assess("steady", chance=0.9, **steady) == ("high", [])
    assert _assess("steady", chance=0.8995, **steady) == ("medium", ["low_chance"])
    assert _assess("steady", chance=0.8, **steady) == ("medium", ["low_chance"])
    assert _assess("steady", chance=0.7995, **steady) == ("low", ["low_chance"])
    assert _assess("steady", chance=0.95, lo=50.0, hi=60.1, **steady) == ("low", ["wide_range"])
    assert _assess("steady", chance=0.85, lo=50.0, hi=60.1, **steady) == ("low", ["low_chance", "wide_range"])


def test_uncertain_and_missing_labels_have_no_level():
    assert _assess("uncertain", chance=0.5) == (None, None)
    assert _assess(None) == (None, None)


def test_largest_recent_change_looks_back_ten_years_only():
    # The 30-point change ended in 2013, before the 10 years up to 2024.
    old_jump = [(2012, 20.0), (2013, 50.0)] + [(y, 50.0) for y in range(2014, 2025)]
    assert largest_recent_change(old_jump, 10) == 0.0
    inside = [(2012, 20.0), (2013, 20.0), (2014, 20.0), (2015, 50.0), (2024, 50.0)]
    assert largest_recent_change(inside, 10) == 30.0
    assert largest_recent_change([(2024, 50.0)], 10) == 0.0


def test_a_change_equal_to_the_forecast_change_passes():
    # 61.3 - 57.3 is 4.000000000000000 plus a rounding error in floating point.
    assert _assess(last_value=61.3, value=65.3, history=[(2023, 57.3), (2024, 61.3)])[1] == []


def test_thresholds_come_from_the_rules():
    assert _assess(rules=replace(RULES, min_chance=0.9)) == ("medium", ["low_chance"])
    assert _assess(rules=replace(RULES, max_range=5.0)) == ("medium", ["wide_range"])
