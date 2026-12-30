"""Forecast stage on the real local scored data.

Reads ``<TSI_REAL_DATA_DIR>/interim/validated/`` (default: this repo's
``data/``). Skips when the scored CSVs are absent, as in CI. Never writes to
the data folder: the archive and the payload go to a temporary folder.
"""
from __future__ import annotations

import gzip
import json
import os
from pathlib import Path

import pandas as pd
import pytest
import yaml

from src.pipeline.utils import project_root

DATA_DIR = Path(os.getenv("TSI_REAL_DATA_DIR") or (project_root() / "data"))
VALIDATED = DATA_DIR / "interim" / "validated"

pytestmark = pytest.mark.skipif(
    not (VALIDATED / "Indicator_Scores_Full.csv").exists()
    or not (VALIDATED / "pillarscores.csv").exists(),
    reason=f"real scored data not present under {VALIDATED} (set TSI_REAL_DATA_DIR)",
)


@pytest.fixture(scope="module")
def real(tmp_path_factory):
    from src.forecasting.stage import run_forecast_stage
    from src.upload.publish_dashboard import publish

    out = tmp_path_factory.mktemp("real")
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    run = run_forecast_stage(cfg, project_root(), "real-data-test", validated_dir=VALIDATED,
                             store_root=out / "store", log=lambda s: None)
    publish(repo_root=project_root(), pipeline_run_id="real-data-test", dry_run=True,
            forecast=run, validated_dir=VALIDATED, output_dir=out / "v1")
    raw = (out / "v1" / "projections.json").read_bytes()
    meta = json.loads((out / "v1" / "meta.json").read_text())
    scorecard = pd.read_csv(out / "store" / "real-data-test" / "forecasts" / "scorecard.csv")
    return run, raw, meta, scorecard


def test_payload_size_budget(real):
    _, raw, _, _ = real
    assert len(raw) < 1_300_000
    assert len(gzip.compress(raw, mtime=0)) < 300_000


def test_published_indicators_have_hit_rate_in_band(real):
    _, _, meta, scorecard = real
    tol = meta["projections"]["hitRateTolerance"]
    band = meta["projections"]["bandLevel"]
    published = scorecard[scorecard["decision"] == "forecast"]
    assert len(published) > 0
    for row in published.itertuples(index=False):
        assert band - tol - 1e-9 <= row.hit_rate <= band + tol + 1e-9, row.key


def test_maternal_mortality_held_back_when_out_of_band(real):
    _, _, meta, scorecard = real
    row = scorecard.set_index("key").loc["mmr"]
    entry = meta["projections"]["indicators"]["mmr"]
    if abs(row["hit_rate"] - 0.8) > 0.05 + 1e-9:
        assert row["decision"] == "held_back"
        assert row["failed_test"] == "hit_rate"
        assert entry["status"] == "held_back" and entry["failedTest"] == "hit_rate"
    else:
        assert row["decision"] in ("forecast", "held_back")


def test_chances_sum_to_one_for_every_published_series(real):
    _, raw, _, _ = real
    payload = json.loads(raw)
    n = 0
    for recs in payload["series"].values():
        for rec in recs.values():
            if rec["status"] == "forecast":
                n += 1
                assert abs(sum(rec["p"].values()) - 1.0) <= 0.001
    assert n > 0
