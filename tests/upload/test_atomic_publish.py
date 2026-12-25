"""Atomic publish: payload files first, meta.json last."""

from __future__ import annotations

from pathlib import Path

import pytest

from src.upload.atomic import RecordingUploader, upload_payloads_then_meta


PREFIX = "v1/"


def _upload_pair(name: str, body: bytes = b"{}") -> tuple[str, bytes]:
    return name, body


def test_meta_written_last_on_success():
    fake = RecordingUploader()
    written = upload_payloads_then_meta(
        fake,
        prefix=PREFIX,
        payload_files=[
            _upload_pair("countries.json", b"[1]"),
            _upload_pair("timeseries.json", b"{2}"),
            _upload_pair("projections.json", b"[3]"),
        ],
        meta_name="meta.json",
        meta_bytes=b'{"ok":true}',
    )
    assert written == [
        "v1/countries.json",
        "v1/timeseries.json",
        "v1/projections.json",
        "v1/meta.json",
    ]
    assert fake.written == written
    assert fake.written[-1] == "v1/meta.json"
    assert "v1/meta.json" in fake.payloads


def test_meta_not_written_if_mid_payload_fails():
    fake = RecordingUploader(fail_on="v1/timeseries.json")
    with pytest.raises(RuntimeError, match="timeseries"):
        upload_payloads_then_meta(
            fake,
            prefix=PREFIX,
            payload_files=[
                _upload_pair("countries.json", b"[1]"),
                _upload_pair("timeseries.json", b"{2}"),
                _upload_pair("projections.json", b"[3]"),
            ],
            meta_name="meta.json",
            meta_bytes=b'{"ok":true}',
        )
    assert fake.written == ["v1/countries.json"]
    assert "v1/meta.json" not in fake.written
    assert "v1/projections.json" not in fake.written
    assert "v1/timeseries.json" not in fake.written


def test_meta_not_written_if_first_payload_fails():
    fake = RecordingUploader(fail_on="v1/countries.json")
    with pytest.raises(RuntimeError, match="countries"):
        upload_payloads_then_meta(
            fake,
            prefix=PREFIX,
            payload_files=[
                _upload_pair("countries.json"),
                _upload_pair("timeseries.json"),
            ],
            meta_name="meta.json",
            meta_bytes=b"{}",
        )
    assert fake.written == []
    assert "v1/meta.json" not in fake.written


def test_meta_not_written_if_projections_payload_fails():
    fake = RecordingUploader(fail_on="v1/projections.json")
    with pytest.raises(RuntimeError, match="projections"):
        upload_payloads_then_meta(
            fake,
            prefix=PREFIX,
            payload_files=[
                _upload_pair("countries.json"),
                _upload_pair("timeseries.json"),
                _upload_pair("projections.json"),
            ],
            meta_name="meta.json",
            meta_bytes=b"{}",
        )
    assert fake.written == ["v1/countries.json", "v1/timeseries.json"]
    assert "v1/meta.json" not in fake.written


def _mock_builders(monkeypatch, pd_mod, *, countries, timeseries):
    meta = {
        "schemaVersion": "1.2.0",
        "generatedAt": "2026-01-01T00:00:00+00:00",
        "pipelineRunId": "t",
        "scoringDirection": "higher_is_better",
        "years": [2020],
        "projections": pd_mod.disabled_projections_meta(),
        "regions": [],
        "pillars": [],
        "subdomains": [],
        "indicators": [],
    }
    monkeypatch.setattr(pd_mod, "load_dotenv", lambda *a, **k: None)
    monkeypatch.setattr(pd_mod, "load_inputs", lambda *a, **k: object())
    monkeypatch.setattr(pd_mod, "build_meta", lambda inputs: dict(meta))
    monkeypatch.setattr(pd_mod, "build_countries", lambda inputs: countries)
    monkeypatch.setattr(pd_mod, "build_timeseries", lambda inputs: timeseries)
    monkeypatch.setattr(pd_mod, "validate_payload", lambda *a, **k: None)
    monkeypatch.setattr(pd_mod, "build_projections_meta", lambda run: {"enabled": True})
    monkeypatch.setattr(
        pd_mod, "build_projections",
        lambda run, meta, countries, timeseries: {"pipelineRunId": "t", "outlookYear": 2023, "series": {}},
    )


def test_publish_meta_last_with_mocked_builders(monkeypatch):
    """publish() upload order without needing validated CSVs on disk."""
    from src.upload import publish_dashboard as pd_mod

    _mock_builders(monkeypatch, pd_mod, countries=[{"iso3": "KEN"}], timeseries={"KEN": {"uhc": [None]}})
    fake = RecordingUploader()
    pd_mod.publish(
        repo_root=Path("."),
        pipeline_run_id="mock-run",
        dry_run=False,
        forecast=object(),
        upload_fn=fake,
    )
    names = [w.split("/", 1)[-1] for w in fake.written if w.startswith("v1/")]
    # countries, timeseries, projections, meta, then optional manifest
    assert names[:4] == [
        "countries.json",
        "timeseries.json",
        "projections.json",
        "meta.json",
    ]


def test_publish_mid_fail_skips_meta_with_mocked_builders(monkeypatch):
    from src.upload import publish_dashboard as pd_mod

    _mock_builders(monkeypatch, pd_mod, countries=[], timeseries={})
    fake = RecordingUploader(fail_on="v1/timeseries.json")
    with pytest.raises(RuntimeError, match="timeseries"):
        pd_mod.publish(
            repo_root=Path("."),
            pipeline_run_id="mock-fail",
            dry_run=False,
            forecast=object(),
            upload_fn=fake,
        )
    assert fake.written == ["v1/countries.json"]
    assert not any(w.endswith("meta.json") for w in fake.written)


def test_publish_skips_meta_when_projections_upload_fails(monkeypatch):
    """If projections.json fails mid-publish, meta.json must not be written."""
    from src.upload import publish_dashboard as pd_mod

    _mock_builders(monkeypatch, pd_mod, countries=[], timeseries={})
    fake = RecordingUploader(fail_on="v1/projections.json")
    with pytest.raises(RuntimeError, match="projections"):
        pd_mod.publish(
            repo_root=Path("."),
            pipeline_run_id="mock-fail",
            dry_run=False,
            forecast=object(),
            upload_fn=fake,
        )
    assert fake.written == ["v1/countries.json", "v1/timeseries.json"]
    assert not any(w.endswith("meta.json") for w in fake.written)
