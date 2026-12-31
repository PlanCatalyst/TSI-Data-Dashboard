"""Forecast stage end to end on a synthetic repo: archive, scorecard, track record."""
from __future__ import annotations

import pandas as pd
import pytest
import yaml

from src.forecasting.archive import SCORECARD_COLUMNS
from src.forecasting.stage import run_forecast_stage
from src.pipeline.utils import project_root
from tests.forecasting._synth import (
    build_scored_frame,
    pick_countries,
    score_frame,
    write_repo,
)

N_COUNTRIES = 10


def _cfg() -> dict:
    return yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())


@pytest.fixture(scope="module")
def two_repos(tmp_path_factory):
    """An earlier refresh that ends in 2021 and a later one that ends in 2024."""
    countries = pick_countries(N_COUNTRIES)
    full_years = list(range(2000, 2025))
    full = build_scored_frame(countries, full_years, seed=3)
    early_raw = full[full["year"] <= 2021].drop(columns=["score"]).reset_index(drop=True)
    early = score_frame(early_raw)
    early_root = tmp_path_factory.mktemp("early")
    late_root = tmp_path_factory.mktemp("late")
    write_repo(early_root, early, countries, list(range(2000, 2022)))
    write_repo(late_root, full, countries, full_years)
    store = tmp_path_factory.mktemp("store")
    return early_root, late_root, store


@pytest.fixture(scope="module")
def runs(two_repos):
    early_root, late_root, store = two_repos
    uploads: list[str] = []

    def uploader(name, data, settings=None):
        uploads.append(name)

    first = run_forecast_stage(_cfg(), early_root, "20260101T000000Z", store_root=store,
                               workers=2, log=lambda s: None)
    second = run_forecast_stage(_cfg(), late_root, "20260701T000000Z", store_root=store,
                                workers=2, upload_archive=True, uploader=uploader,
                                log=lambda s: None)
    return first, second, store, uploads


def test_archive_folder_holds_records_calibration_and_scorecard(runs):
    first, second, store, _ = runs
    folder = store / "20260701T000000Z" / "forecasts"
    assert (folder / "records.csv").exists()
    assert (folder / "calibration.csv").exists()
    assert (folder / "scorecard.csv").exists()
    records = pd.read_csv(folder / "records.csv")
    assert {"iso3", "key", "status", "gate_code", "year", "raw_median", "raw_sd", "k",
            "raw_lo", "raw_hi", "value", "lo", "hi", "confidence", "confidence_reasons"} <= set(records.columns)
    # Gate codes are kept in the private archive.
    assert records.loc[records["status"] == "unavailable", "gate_code"].notna().all()
    scorecard = pd.read_csv(folder / "scorecard.csv")
    assert list(scorecard.columns) == SCORECARD_COLUMNS
    assert len(scorecard) == 32
    assert "narrowing_share" in scorecard.columns
    calibration = pd.read_csv(folder / "calibration.csv")
    assert set(calibration["horizon"]) == set(range(1, second.settings.max_horizon + 1))


def test_archive_uploaded_under_private_prefix(runs):
    *_, uploads = runs
    assert sorted(uploads) == [
        "archive/forecasts/20260701T000000Z/calibration.csv",
        "archive/forecasts/20260701T000000Z/records.csv",
        "archive/forecasts/20260701T000000Z/scorecard.csv",
    ]


def test_track_record_null_first_run_then_compares_previous_bands(runs):
    first, second, _, _ = runs
    assert all(ind.track_record is None for ind in first.indicators.values())
    tracked = {k: ind.track_record for k, ind in second.indicators.items() if ind.track_record}
    assert tracked, "second run found no earlier forecasts to compare"
    for rec in tracked.values():
        assert rec["previousRunId"] == "20260101T000000Z"
        assert rec["checks"] > 0
        assert 0.0 <= rec["hitRate"] <= 1.0


def test_outlook_year_follows_last_published_year(runs):
    first, second, _, _ = runs
    assert (first.last_observed_year, first.outlook_year) == (2021, 2024)
    assert (second.last_observed_year, second.outlook_year) == (2024, 2027)
