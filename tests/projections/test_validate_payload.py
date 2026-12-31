"""Section 8 projections.json validation (docs/data-contract.md)."""
from __future__ import annotations

import copy

import pytest

from src.projections.quality_gates import UX_UNAVAILABLE_COPY
from src.projections.validate import (
    ProjectionValidationError,
    ux_copy_for_reason,
    validate_projections,
    validate_record,
)

RUN = "run-1"
YEARS = [2020, 2021, 2022, 2023, 2024]


def _meta():
    return {
        "pipelineRunId": RUN,
        "years": YEARS,
        "indicators": [{"key": "u5mr"}, {"key": "mmr"}],
        "projections": {
            "enabled": True,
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
            "calibratedRunId": RUN,
            "confidence": {
                "minChance": 0.8, "steadyHighChance": 0.9, "minGainVsNoChange": 0.05,
                "maxRange": 10, "recentYears": 10,
                "cameTrue": {
                    "yearsBefore": [3, 6, 9],
                    **{g: {lv: {"share": 0.8, "checks": 10} for lv in ("high", "medium", "low")}
                       for g in ("all", "direction", "steady")},
                },
            },
            "indicators": {
                "u5mr": {"status": "forecast", "hitRate": 0.79, "errorVsNoChange": -0.06,
                         "checks": 100, "failedTest": None, "trackRecord": None},
                "mmr": {"status": "held_back", "hitRate": 0.61, "errorVsNoChange": 0.02,
                        "checks": 90, "failedTest": "hit_rate", "trackRecord": None},
            },
        },
    }


def _countries():
    return [{"iso3": "KEN"}, {"iso3": "TZA"}]


def _timeseries():
    return {
        "KEN": {"u5mr": [55.0, 57.0, 58.5, 60.0, 61.2], "mmr": [40.0, 41.0, 44.0, 48.5, None]},
        "TZA": {"u5mr": [50.0, 51.0, None, 52.0, None], "mmr": [None] * 5},
    }


def _forecast():
    return {
        "status": "forecast", "lastYear": 2024, "lastValue": 61.2,
        "years": [2025, 2026, 2027],
        "value": [62.0, 62.7, 63.3], "lo": [60.9, 60.8, 60.6], "hi": [63.1, 64.6, 66.0],
        "p": {"better": 0.7135, "steady": 0.241, "worse": 0.0455},
        "outlook": "improving",
        # The chance is below 80%. The other three checks pass: error 6% below
        # no change, range 5.4 points, largest change 2.0 against 2.1.
        "confidence": "medium", "confidenceReasons": ["low_chance"],
    }


def _empty(status, last_year, last_value):
    return {"status": status, "lastYear": last_year, "lastValue": last_value,
            "years": None, "value": None, "lo": None, "hi": None, "p": None, "outlook": None,
            "confidence": None, "confidenceReasons": None}


def _payload():
    return {
        "pipelineRunId": RUN,
        "outlookYear": 2027,
        "series": {
            "KEN": {"u5mr": _forecast(), "mmr": _empty("held_back", 2023, 48.5)},
            "TZA": {"u5mr": _empty("unavailable", 2023, 52.0), "mmr": _empty("held_back", None, None)},
        },
    }


def _check(payload=None, meta=None):
    validate_projections(meta or _meta(), _countries(), _timeseries(), payload or _payload())


def test_valid_payload_passes():
    _check()


def test_ux_copy_is_shared_for_every_reason():
    assert ux_copy_for_reason("beyond_max_horizon") == UX_UNAVAILABLE_COPY
    assert ux_copy_for_reason(None) == UX_UNAVAILABLE_COPY


def _mutate(fn):
    payload = _payload()
    fn(payload)
    with pytest.raises(ProjectionValidationError):
        _check(payload)


def test_rejects_lo_above_value():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"]["lo"].__setitem__(0, 62.5))


def test_rejects_forecast_with_null_band():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("lo", None))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"]["hi"].__setitem__(1, None))


def test_rejects_unavailable_record_with_numeric_value():
    _mutate(lambda p: p["series"]["TZA"]["u5mr"].__setitem__("value", [50.0, 50.0, 50.0]))


def test_rejects_run_id_and_outlook_year_mismatch():
    _mutate(lambda p: p.__setitem__("pipelineRunId", "other-run"))
    _mutate(lambda p: p.__setitem__("outlookYear", 2028))


def test_rejects_missing_or_extra_keys():
    _mutate(lambda p: p["series"].pop("TZA"))
    _mutate(lambda p: p["series"]["KEN"].pop("mmr"))
    _mutate(lambda p: p["series"]["KEN"].__setitem__("uhc", _empty("unavailable", None, None)))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].pop("outlook"))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("status", "maybe"))


def test_rejects_bad_forecast_years():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("years", [2026, 2027, 2028]))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("years", [2025, 2027, 2027]))


def test_rejects_out_of_range_and_mismatched_lengths():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"]["hi"].__setitem__(2, 100.5))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"]["value"].pop())


def test_rejects_chances_that_do_not_sum_or_disagree_with_label():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"]["p"].__setitem__("worse", 0.2))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("outlook", "steady"))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("outlook", "uncertain"))


def test_rejects_confidence_that_disagrees_with_the_record():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("confidence", "high"))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("confidenceReasons", ["wide_range"]))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("confidence", None))
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].pop("confidenceReasons"))
    _mutate(lambda p: p["series"]["TZA"]["u5mr"].__setitem__("confidence", "low"))


def test_confidence_follows_the_thresholds_in_meta():
    meta = _meta()
    meta["projections"]["confidence"]["minChance"] = 0.7
    payload = _payload()
    with pytest.raises(ProjectionValidationError, match="KEN/u5mr"):
        _check(payload, meta)
    payload["series"]["KEN"]["u5mr"].update(confidence="high", confidenceReasons=[])
    _check(payload, meta)


def test_rejects_held_back_inconsistent_with_meta():
    _mutate(lambda p: p["series"]["TZA"].__setitem__("mmr", _empty("unavailable", None, None)))
    _mutate(lambda p: p["series"]["TZA"].__setitem__("u5mr", _empty("held_back", 2023, 52.0)))


def test_rejects_last_value_that_differs_from_timeseries():
    _mutate(lambda p: p["series"]["KEN"]["u5mr"].__setitem__("lastValue", 61.3))
    _mutate(lambda p: p["series"]["TZA"]["u5mr"].__setitem__("lastYear", 2021))


def test_rejects_enabled_meta_with_a_null_outlook_field():
    meta = _meta()
    meta["projections"]["outlookYear"] = None
    with pytest.raises(ProjectionValidationError):
        _check(meta=meta)


def test_validate_record_checks_a_single_forecast_record():
    rec = _forecast()
    validate_record(rec, outlook_year=2027, likely_threshold=0.66, label="KEN/u5mr")
    bad = copy.deepcopy(rec)
    bad["hi"][0] = 61.0
    with pytest.raises(ProjectionValidationError, match="KEN/u5mr"):
        validate_record(bad, outlook_year=2027, likely_threshold=0.66, label="KEN/u5mr")
