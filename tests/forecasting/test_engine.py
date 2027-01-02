"""Forecast engine on synthetic series: gates, horizons, bands, chances."""
from __future__ import annotations

import json
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest
import yaml

from src.forecasting.config import ForecastSettings
from src.forecasting import engine
from src.forecasting.engine import run_forecasts
from src.pipeline.utils import project_root
from src.projections.quality_gates import (
    REASON_BEYOND_MAX_HORIZON,
    REASON_INSUFFICIENT_OBSERVATIONS,
)
from tests.forecasting._synth import build_scored_frame, pick_countries, score_frame

YEARS = list(range(2000, 2025))
CODES = ["SH_DYN_MORT", "SH_TBS_INCD", "SH_ACS_UNHC_25", "EG_FEC_RNEW", "EG_ACS_ELEC", "GII_INDEX"]


def _settings(**overrides) -> ForecastSettings:
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    s = ForecastSettings.from_config(cfg)
    # Publish every indicator that has checks so series-level status is visible.
    base = replace(s, hit_rate_tolerance=1.0, max_error_vs_no_change=1e9, max_narrowing_share=1.0)
    return replace(base, **overrides)


def _run(scored, *, settings=None, below_benchmark="soft_floor", workers=1, log=None):
    countries = sorted(scored["country_code"].unique())
    return run_forecasts(
        scored,
        settings=settings or _settings(),
        years=YEARS,
        iso3s=countries,
        below_benchmark=below_benchmark,
        run_id="test-run",
        workers=workers,
        log=log or (lambda line: None),
    )


@pytest.fixture(scope="module")
def countries():
    return pick_countries(12)


@pytest.fixture(scope="module")
def scored(countries):
    return build_scored_frame(countries, YEARS, seed=21, codes=CODES)


@pytest.fixture(scope="module")
def base_run(scored):
    return _run(scored)


def test_seven_observations_is_unavailable_and_logged(countries, scored):
    iso3 = countries[0][0]
    keep = ~((scored["country_code"] == iso3) & (scored["series_code"] == "SH_DYN_MORT") & (scored["year"] < 2018))
    lines: list[str] = []
    run = _run(scored[keep].reset_index(drop=True), log=lines.append)
    out = run.series[(iso3, "u5mr")]
    assert out.status == "unavailable"
    assert out.reasons[0] == REASON_INSUFFICIENT_OBSERVATIONS
    assert out.years is None and out.value is None and out.p is None
    assert any(iso3 in ln and "u5mr" in ln and REASON_INSUFFICIENT_OBSERVATIONS in ln for ln in lines)


def test_last_observation_2020_is_unavailable_beyond_max_horizon(countries, scored):
    iso3 = countries[1][0]
    keep = ~((scored["country_code"] == iso3) & (scored["series_code"] == "SH_TBS_INCD") & (scored["year"] > 2020))
    run = _run(scored[keep].reset_index(drop=True))
    out = run.series[(iso3, "tb")]
    assert run.outlook_year == 2027
    assert out.status == "unavailable"
    assert REASON_BEYOND_MAX_HORIZON in out.reasons
    assert out.last_year == 2020


def test_pinned_score_with_rising_raw_value_gets_a_band(countries, scored):
    iso3 = countries[2][0]
    raw = scored.drop(columns=["score"]).copy()
    mask = (raw["country_code"] == iso3) & (raw["series_code"] == "SH_TBS_INCD")
    # TB incidence well under the 40 benchmark: the clamp rule pins need at 0
    # (published 100) every year, while the raw rate still rises.
    raw.loc[mask, "value"] = np.linspace(5.0, 15.0, mask.sum()) + np.random.default_rng(4).normal(0, 0.3, mask.sum())
    rescored = score_frame(raw, below_benchmark="clamp")
    assert (rescored.loc[mask, "score"] == 0.0).all()
    run = _run(rescored, below_benchmark="clamp")
    out = run.series[(iso3, "tb")]
    assert out.reasons == ()
    assert out.status == "forecast"
    assert out.last_value == 100.0
    assert out.lo is not None and len(out.lo) == len(out.years)
    assert all(lo <= v <= hi for lo, v, hi in zip(out.lo, out.value, out.hi))


def test_forecast_records_are_well_formed(base_run):
    forecasts = [o for o in base_run.series.values() if o.status == "forecast"]
    assert forecasts, "synthetic run produced no forecast records"
    s = base_run.settings
    for o in forecasts:
        assert o.years == list(range(o.last_year + 1, base_run.outlook_year + 1))
        assert s.horizon_years <= len(o.years) <= s.max_horizon
        for lo, v, hi in zip(o.lo, o.value, o.hi):
            assert 0.0 <= lo <= v <= hi <= 100.0
        total = o.p["better"] + o.p["steady"] + o.p["worse"]
        assert abs(total - 1.0) <= 0.001
        for share in o.p.values():
            assert share == round(share, 4)
        best = max(o.p, key=o.p.get)
        expected = {"better": "improving", "steady": "steady", "worse": "worsening"}[best] \
            if o.p[best] >= s.likely_threshold else "uncertain"
        assert o.outlook == expected
        # Each forecast year uses its own horizon's calibration factor.
        ind = base_run.indicators[o.key]
        assert o.k == [ind.k[h] for h in range(1, len(o.years) + 1)]


def test_every_labelled_forecast_has_a_confidence_level(base_run):
    levels = set()
    for o in base_run.series.values():
        if o.status != "forecast" or o.outlook == "uncertain":
            assert o.confidence is None and o.confidence_reasons is None
            continue
        levels.add(o.confidence)
        assert o.confidence in ("high", "medium", "low")
        assert (o.confidence == "high") == (o.confidence_reasons == [])
        if o.hi[-1] - o.lo[-1] > 10.05:
            assert "wide_range" in o.confidence_reasons
    assert len(levels) > 1, "synthetic run gave every label the same level"


def test_came_true_record_counts_only_published_indicators():
    # 24 countries: each half needs at least 10 to judge the other.
    many = build_scored_frame(pick_countries(24), YEARS, seed=5, codes=["SH_DYN_MORT", "SH_ACS_UNHC_25"])
    record = _run(many).came_true
    assert set(record) == {"all", "direction", "steady"}
    for group in record.values():
        assert list(group) == ["high", "medium", "low"]
        for cell in group.values():
            assert (cell["share"] is None) == (cell["checks"] == 0)
            assert cell["share"] is None or 0.0 <= cell["share"] <= 1.0
    for level in ("high", "medium", "low"):
        assert record["all"][level]["checks"] == \
            record["direction"][level]["checks"] + record["steady"][level]["checks"]
    assert sum(c["checks"] for c in record["all"].values()) > 0
    none_published = _run(many, settings=_settings(hit_rate_tolerance=0.0, max_error_vs_no_change=-10.0))
    assert all(c["checks"] == 0 for c in none_published.came_true["all"].values())


def test_indicator_whose_range_narrows_is_held_back_for_every_country(scored):
    run = _run(scored, settings=_settings(max_narrowing_share=-1.0))
    fitted = [i for i in run.indicators.values() if i.checks]
    assert fitted and {i.failed_test for i in fitted} == {"range_narrows"}
    assert {o.status for o in run.series.values()} == {"held_back"}


def test_last_value_matches_published_history(base_run, scored):
    for (iso3, key), o in base_run.series.items():
        if o.last_year is None:
            continue
        row = scored[(scored["country_code"] == iso3) & (scored["year"] == o.last_year)
                     & (scored["series_code"] == o.series_code)]
        assert o.last_value == round(100.0 - float(row["score"].iloc[0]), 1)


def test_last_value_rounds_the_way_the_publisher_does(countries, scored):
    """100 - 0.35 is 99.7 with round(); numpy's rounding gives 99.6."""
    iso3 = countries[2][0]
    changed = scored.copy()
    last = (changed["country_code"] == iso3) & (changed["series_code"] == "SH_DYN_MORT") & (changed["year"] == YEARS[-1])
    assert last.sum() == 1
    changed.loc[last, "score"] = 0.35
    out = _run(changed).series[(iso3, "u5mr")]
    assert out.last_value == round(100.0 - 0.35, 1)


def _probabilities(run) -> str:
    return json.dumps(
        {f"{i}|{k}": o.p for (i, k), o in sorted(run.series.items())}, sort_keys=True
    )


def test_rerun_gives_byte_identical_probabilities(scored, base_run):
    again = _run(scored)
    assert _probabilities(again) == _probabilities(base_run)


def test_parallel_fits_give_identical_probabilities(scored, base_run):
    parallel = _run(scored, workers=2)
    assert _probabilities(parallel) == _probabilities(base_run)


def test_forecast_scoring_leaves_history_unchanged(scored):
    before = scored.copy(deep=True)
    _run(scored)
    pd.testing.assert_frame_equal(scored, before)


def test_held_back_indicator_marks_every_record(scored):
    strict = _settings(hit_rate_tolerance=0.0, max_error_vs_no_change=-10.0)
    run = _run(scored, settings=strict)
    for key, ind in run.indicators.items():
        assert ind.status == "held_back"
        assert ind.failed_test in ("hit_rate", "error_vs_no_change", "insufficient_checks")
    assert {o.status for o in run.series.values()} == {"held_back"}
    # Held-back series still carry their computed band for the private archive.
    assert any(o.raw_median is not None for o in run.series.values())


def test_indicator_without_any_data_is_held_back_insufficient_checks(base_run):
    # mmr is not in the synthetic frame at all.
    ind = base_run.indicators["mmr"]
    assert ind.checks == 0
    assert ind.status == "held_back" and ind.failed_test == "insufficient_checks"
    assert ind.hit_rate is None and ind.error_vs_no_change is None


@pytest.mark.parametrize("cpu_max, expected", [
    ("100000 100000", 1),   # docker run --cpus=1
    ("250000 100000", 2),   # 2.5 CPUs: whole workers only
    ("50000 100000", 1),    # never below one
    ("2000000 100000", 10), # quota above the machine
    ("max 100000", 10),     # no quota
    (None, 10),             # no cgroup v2 file, as on macOS
])
def test_default_workers_respects_the_container_cpu_quota(tmp_path, monkeypatch, cpu_max, expected):
    quota_file = tmp_path / "cpu.max"
    if cpu_max is not None:
        quota_file.write_text(cpu_max + "\n")
    monkeypatch.setattr(engine, "CPU_QUOTA_FILE", quota_file)
    monkeypatch.setattr(engine.os, "cpu_count", lambda: 10)
    assert engine.default_workers() == expected
