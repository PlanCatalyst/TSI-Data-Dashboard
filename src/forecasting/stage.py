"""The forecast stage: runs after data validation and before publish.

Phases, each named in the failure line when it raises:
``read`` (scored inputs), ``fit`` (gates, fits, backtest, calibration, test,
scoring), ``projection validation`` (every record against contract section
8), ``track record`` and ``archive`` (private files and upload).

A failure raises ``ForecastStageError``; the orchestrator then publishes the
historical files with projections disabled and ends the log with
``forecasts not published: forecast <phase> <reason>``.
"""
from __future__ import annotations

from pathlib import Path
from typing import Callable, Optional

import pandas as pd

from src.calculating.pillar_taxonomy import load_taxonomy
from src.forecasting import archive
from src.forecasting.config import ForecastSettings
from src.forecasting.engine import ForecastRun, public_record, run_forecasts
from src.projections.validate import validate_record

Log = Callable[[str], None]


class ForecastStageError(RuntimeError):
    def __init__(self, phase: str, reason: str) -> None:
        super().__init__(f"{phase} {reason}")
        self.phase = phase
        self.reason = reason


def _published_scope(repo_root: Path, validated_dir: Path) -> tuple[list[int], list[str]]:
    """Published years and iso3 set, read the same way the publisher reads them."""
    pillars = pd.read_csv(validated_dir / "pillarscores.csv", usecols=["country_code", "year"])
    codes = pd.read_csv(repo_root / "indicators" / "country_codes.csv", usecols=["iso3"])
    years = sorted(int(y) for y in pillars["year"].unique())
    iso3s = sorted(set(pillars["country_code"].unique()) & set(codes["iso3"].unique()))
    return years, iso3s


def _published_scores(run: ForecastRun, scored: pd.DataFrame) -> dict[tuple[str, str, int], float]:
    to_key = {t.series_code: t.frontend_key for t in load_taxonomy() if t.series_code}
    df = scored[["country_code", "series_code", "year", "value", "score"]].copy()
    df["score"] = pd.to_numeric(df["score"], errors="coerce")
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    df = df.dropna(subset=["score", "value"])
    df = df[df["series_code"].isin(to_key) & df["country_code"].isin(set(run.iso3s))]
    df = df[df["year"].astype(int).isin(set(run.years))]
    first = df.groupby(["country_code", "series_code", "year"], as_index=False).first()
    return {
        (r.country_code, to_key[r.series_code], int(r.year)): round(100.0 - float(r.score), 1)
        for r in first.itertuples(index=False)
    }


def run_forecast_stage(
    cfg: dict,
    repo_root: Path,
    run_id: str,
    *,
    validated_dir: Optional[Path] = None,
    store_root: Optional[Path] = None,
    workers: Optional[int] = None,
    upload_archive: bool = False,
    uploader: Optional[archive.Uploader] = None,
    log: Log = print,
) -> ForecastRun:
    repo_root = Path(repo_root)
    paths = cfg.get("paths") or {}
    validated_dir = Path(validated_dir) if validated_dir else repo_root / (
        paths.get("data_interim_validated") or "data/interim/validated/")
    store_root = Path(store_root) if store_root else repo_root / (paths.get("data_store") or "data/store/")
    below_benchmark = (cfg.get("scoring") or {}).get("below_benchmark", "clamp")

    try:
        settings = ForecastSettings.from_config(cfg)
        years, iso3s = _published_scope(repo_root, validated_dir)
        scored = pd.read_csv(validated_dir / "Indicator_Scores_Full.csv", low_memory=False)
    except Exception as exc:  # noqa: BLE001  every failure is reported with its phase
        raise ForecastStageError("read", f"{type(exc).__name__}: {exc}") from exc

    try:
        run = run_forecasts(scored, settings=settings, years=years, iso3s=iso3s,
                            below_benchmark=below_benchmark, run_id=run_id,
                            workers=workers, log=log)
    except Exception as exc:  # noqa: BLE001
        raise ForecastStageError("fit", f"{type(exc).__name__}: {exc}") from exc

    try:
        for (iso3, key), outcome in run.series.items():
            validate_record(public_record(outcome), outlook_year=run.outlook_year,
                            likely_threshold=settings.likely_threshold, label=f"{iso3}/{key}")
    except Exception as exc:  # noqa: BLE001
        raise ForecastStageError("projection validation", str(exc)) from exc

    try:
        tracks = archive.track_records(run, store_root, _published_scores(run, scored))
        for key, rec in tracks.items():
            run.indicators[key].track_record = rec
    except Exception as exc:  # noqa: BLE001
        raise ForecastStageError("track record", f"{type(exc).__name__}: {exc}") from exc

    try:
        files = archive.archive_files(run)
        folder = archive.write_archive(run, store_root, files)
        log(f"forecast archive: {folder}")
        if upload_archive:
            up = uploader or archive.azure_archive_uploader(cfg)
            if up is None:
                log("forecast archive upload skipped: no private sources container configured")
            else:
                for name in archive.upload_archive(run_id, files, up):
                    log(f"forecast archive uploaded: {name}")
    except Exception as exc:  # noqa: BLE001
        raise ForecastStageError("archive", f"{type(exc).__name__}: {exc}") from exc

    return run
