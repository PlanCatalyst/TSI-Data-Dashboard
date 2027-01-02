"""Orchestrator: forecast stage isolation and refresh log order (dry run only)."""
from __future__ import annotations

import json

import pytest
import yaml

from src.pipeline import orchestrator as orch
from src.pipeline.utils import project_root
from tests.forecasting._synth import make_repo

DISABLED_NOTE = "Forecasts are not available in this release."


class _Noop:
    def __init__(self, *a, **k):
        pass

    def clean(self, *a, **k):
        return None

    def upload(self, *a, **k):
        return None


@pytest.fixture()
def repo(tmp_path, monkeypatch):
    make_repo(tmp_path, n_countries=8)
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    cfg["runtime"].update(run_forecasts=True, upload_azure=False, fetch_raw=False,
                          archive_raw=False, publish_dashboard=True)
    config_path = tmp_path / "settings.yaml"
    config_path.write_text(yaml.safe_dump(cfg))

    # Never touch real credentials or Azure from a test.
    for name in ("AZURE_STORAGE_ACCOUNT_URL", "AZURE_TENANT_ID", "AZURE_CLIENT_ID",
                 "AZURE_CLIENT_SECRET", "NDGAIN_BLOB_CONTAINER"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("PIPELINE_UPLOAD_AZURE", "false")
    monkeypatch.setenv("PIPELINE_FETCH_RAW", "false")
    monkeypatch.setattr(orch, "load_dotenv", lambda *a, **k: None)
    monkeypatch.setattr("src.upload.publish_dashboard.load_dotenv", lambda *a, **k: None)
    monkeypatch.setattr(orch, "project_root", lambda: tmp_path)
    monkeypatch.setattr(orch, "CleanData", _Noop)
    monkeypatch.setattr(orch, "UploadValidated", _Noop)
    monkeypatch.setattr(orch, "scoring_inputs", lambda runtime, root: (None, [], None))
    monkeypatch.setattr(orch, "run_validation", lambda *a, **k: None)
    return tmp_path, config_path


def _lines(capsys) -> list[str]:
    return [ln for ln in capsys.readouterr().out.splitlines() if ln.strip()]


def test_forecast_failure_still_publishes_history_with_projections_disabled(repo, capsys, monkeypatch):
    root, config_path = repo

    def boom(*a, **k):
        raise RuntimeError("forced failure")

    monkeypatch.setattr(orch, "run_forecast_stage", boom)
    code = orch.Orchestrator(config_path).run()
    lines = _lines(capsys)

    assert code == 0
    out = root / "data" / "organized" / "v1"
    for name in ("meta.json", "countries.json", "timeseries.json"):
        assert (out / name).exists()
    assert not (out / "projections.json").exists()
    meta = json.loads((out / "meta.json").read_text())
    proj = meta["projections"]
    assert proj["enabled"] is False
    assert proj["note"] == DISABLED_NOTE
    assert proj["indicators"] == {}
    assert all(v is None for k, v in proj.items() if k not in ("enabled", "note", "indicators"))
    assert any(ln.startswith("PIPELINE RUN COMPLETE") for ln in lines)
    assert lines[-1].startswith("forecasts not published: forecast")
    assert "forced failure" in lines[-1]


def test_projection_validation_failure_inside_stage_disables_forecasts(repo, capsys, monkeypatch):
    root, config_path = repo
    from src.projections.validate import ProjectionValidationError

    def bad_record(*a, **k):
        raise ProjectionValidationError("KEN/u5mr: lo above value")

    monkeypatch.setattr("src.forecasting.stage.validate_record", bad_record)
    code = orch.Orchestrator(config_path).run()
    lines = _lines(capsys)
    assert code == 0
    meta = json.loads((root / "data" / "organized" / "v1" / "meta.json").read_text())
    assert meta["projections"]["enabled"] is False
    assert lines[-1].startswith("forecasts not published: forecast projection validation")


def test_successful_run_prints_scorecard_before_completion_line(repo, capsys):
    root, config_path = repo
    code = orch.Orchestrator(config_path).run()
    lines = _lines(capsys)
    assert code == 0
    complete = next(i for i, ln in enumerate(lines) if ln.startswith("PIPELINE RUN COMPLETE"))
    header = next(i for i, ln in enumerate(lines) if ln.startswith("forecast scorecard"))
    assert header < complete
    assert lines[-1].startswith("PIPELINE RUN COMPLETE")

    out = root / "data" / "organized" / "v1"
    meta = json.loads((out / "meta.json").read_text())
    projections = json.loads((out / "projections.json").read_text())
    assert meta["projections"]["enabled"] is True
    assert projections["pipelineRunId"] == meta["pipelineRunId"]
    assert projections["outlookYear"] == meta["projections"]["outlookYear"]
    run_id = meta["pipelineRunId"]
    archive = root / "data" / "store" / run_id / "forecasts"
    assert (archive / "records.csv").exists() and (archive / "scorecard.csv").exists()


def test_run_forecasts_off_publishes_disabled_meta(repo, capsys, monkeypatch):
    root, config_path = repo
    monkeypatch.setenv("PIPELINE_RUN_FORECASTS", "false")
    code = orch.Orchestrator(config_path).run()
    lines = _lines(capsys)
    assert code == 0
    meta = json.loads((root / "data" / "organized" / "v1" / "meta.json").read_text())
    assert meta["projections"]["enabled"] is False
    assert meta["projections"]["note"] == DISABLED_NOTE
    assert lines[-1].startswith("PIPELINE RUN COMPLETE")


def test_refresh_job_leaves_the_forecast_switch_to_settings():
    """The job once set PIPELINE_RUN_FORECASTS=false while settings.yaml had
    forecasts on, so a refresh would have removed them from the site."""
    script = (project_root() / "infra/container-apps-job.sh").read_text()
    assert "PIPELINE_RUN_FORECASTS=" not in script
    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    assert cfg["runtime"]["run_forecasts"] is True
