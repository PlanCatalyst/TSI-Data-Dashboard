"""publish(): meta.projections, projections.json shape, gzip upload, validation gate."""
from __future__ import annotations

import copy
import gzip
import json
from dataclasses import replace

import pytest
import yaml

from src.forecasting.stage import run_forecast_stage
from src.pipeline.utils import project_root
from src.projections.validate import ProjectionValidationError
from src.upload import publish_dashboard as pd_mod
from tests.forecasting._synth import make_repo

RUN_ID = "20261214T000000Z"
DISABLED_NOTE = "Forecasts are not available in this release."
OUTLOOK_FIELDS = [
    "enabled", "firstProjectedYear", "note", "lastObservedYear", "outlookYear",
    "horizonYears", "maxHorizon", "bandLevel", "materialChange", "likelyThreshold",
    "hitRateTolerance", "maxErrorVsNoChange", "model", "calibratedRunId", "confidence", "indicators",
]


class Recorder:
    def __init__(self):
        self.written: list[str] = []
        self.data: dict[str, bytes] = {}
        self.settings: dict[str, object] = {}

    def __call__(self, name, data, settings=None):
        self.written.append(name)
        self.data[name] = data
        self.settings[name] = settings


@pytest.fixture(scope="module")
def repo_and_run(tmp_path_factory):
    root = tmp_path_factory.mktemp("repo")
    make_repo(root, n_countries=10)
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    run = run_forecast_stage(cfg, root, RUN_ID, store_root=root / "store", workers=2,
                             log=lambda s: None)
    return root, run


@pytest.fixture(autouse=True)
def _no_env(monkeypatch):
    monkeypatch.setattr(pd_mod, "load_dotenv", lambda *a, **k: None)


def _publish(root, run, fake):
    return pd_mod.publish(repo_root=root, pipeline_run_id=RUN_ID, dry_run=False,
                          upload_fn=fake, forecast=run)


def test_projections_uploaded_gzip_before_meta(repo_and_run):
    root, run = repo_and_run
    fake = Recorder()
    _publish(root, run, fake)
    names = [w for w in fake.written if not w.endswith("manifest.json")]
    assert names == ["v1/countries.json", "v1/timeseries.json", "v1/projections.json", "v1/meta.json"]
    settings = fake.settings["v1/projections.json"]
    assert settings.content_encoding == "gzip"
    assert settings.content_type == "application/json; charset=utf-8"
    payload = json.loads(gzip.decompress(fake.data["v1/projections.json"]))
    meta = json.loads(fake.data["v1/meta.json"])
    assert payload["pipelineRunId"] == meta["pipelineRunId"] == RUN_ID
    assert payload["outlookYear"] == meta["projections"]["outlookYear"]


def test_meta_projections_has_every_contract_field(repo_and_run):
    root, run = repo_and_run
    fake = Recorder()
    _publish(root, run, fake)
    meta = json.loads(fake.data["v1/meta.json"])
    assert meta["schemaVersion"] == "1.3.0"
    proj = meta["projections"]
    assert list(proj) == OUTLOOK_FIELDS
    assert proj["enabled"] is True and proj["note"] == ""
    assert proj["lastObservedYear"] == meta["years"][-1]
    assert proj["firstProjectedYear"] == proj["lastObservedYear"] + 1
    assert proj["outlookYear"] == proj["lastObservedYear"] + proj["horizonYears"]
    assert proj["calibratedRunId"] == RUN_ID
    assert set(proj["indicators"]) == {i["key"] for i in meta["indicators"]}
    for entry in proj["indicators"].values():
        assert list(entry) == ["status", "hitRate", "errorVsNoChange", "checks", "failedTest", "trackRecord"]


def test_meta_confidence_has_the_settings_and_the_record(repo_and_run):
    root, run = repo_and_run
    fake = Recorder()
    _publish(root, run, fake)
    conf = json.loads(fake.data["v1/meta.json"])["projections"]["confidence"]
    block = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())["forecast"]
    assert conf["minChance"] == block["confidence_min_chance"]
    assert conf["steadyHighChance"] == block["confidence_steady_high_chance"]
    assert conf["minGainVsNoChange"] == block["confidence_min_gain"]
    assert conf["maxRange"] == block["confidence_max_range"]
    assert conf["recentYears"] == block["confidence_recent_years"]
    assert conf["cameTrue"] == {"yearsBefore": block["confidence_years_before"], **run.came_true}


def test_held_back_records_match_meta(repo_and_run):
    root, run = repo_and_run
    fake = Recorder()
    _publish(root, run, fake)
    meta = json.loads(fake.data["v1/meta.json"])
    payload = json.loads(gzip.decompress(fake.data["v1/projections.json"]))
    timeseries = json.loads(fake.data["v1/timeseries.json"])
    for iso3, recs in payload["series"].items():
        for key, rec in recs.items():
            held = meta["projections"]["indicators"][key]["status"] == "held_back"
            assert (rec["status"] == "held_back") == held
            arr = timeseries[iso3][key]
            last = max((i for i, v in enumerate(arr) if v is not None), default=None)
            if last is None:
                assert rec["lastYear"] is None and rec["lastValue"] is None
            else:
                assert rec["lastYear"] == meta["years"][last]
                assert rec["lastValue"] == arr[last]


def test_invalid_projection_record_aborts_whole_upload(repo_and_run):
    root, run = repo_and_run
    key = next(k for k, o in run.series.items() if o.status == "forecast")
    bad = copy.copy(run)
    broken = replace(run.series[key], lo=[v + 5.0 for v in run.series[key].value])
    bad.series = {**run.series, key: broken}
    fake = Recorder()
    with pytest.raises(ProjectionValidationError):
        _publish(root, bad, fake)
    assert fake.written == []


def test_no_forecast_publishes_disabled_meta_and_no_projections(repo_and_run):
    root, _ = repo_and_run
    fake = Recorder()
    pd_mod.publish(repo_root=root, pipeline_run_id=RUN_ID, dry_run=False, upload_fn=fake)
    assert not any(w.endswith("projections.json") for w in fake.written)
    proj = json.loads(fake.data["v1/meta.json"])["projections"]
    assert list(proj) == OUTLOOK_FIELDS
    assert proj["enabled"] is False and proj["note"] == DISABLED_NOTE
    assert proj["indicators"] == {}
    assert all(proj[f] is None for f in OUTLOOK_FIELDS if f not in ("enabled", "note", "indicators"))


def test_dry_run_writes_plain_json_projections(repo_and_run, tmp_path):
    root, run = repo_and_run
    pd_mod.publish(repo_root=root, pipeline_run_id=RUN_ID, dry_run=True, forecast=run,
                   output_dir=tmp_path)
    payload = json.loads((tmp_path / "projections.json").read_text())
    meta = json.loads((tmp_path / "meta.json").read_text())
    assert payload["pipelineRunId"] == meta["pipelineRunId"]
    assert meta["projections"]["enabled"] is True
