"""Private forecast archive, scorecard and track record.

Each run writes three CSV files to ``<store>/<runId>/forecasts/`` (the run's
raw data store snapshot, docs/raw-data-store.md) and, when Azure is on, to the
private pipeline sources container under ``archive/forecasts/<runId>/``:

- ``records.csv``: every iso3 x indicator outcome with its gate codes, and one
  row per forecast year for fitted series (raw median, sd, factor, raw band,
  scored band in published orientation, chances and label).
- ``calibration.csv``: calibration factor per indicator and horizon, with its
  source (``indicator``, ``pooled`` or ``none``) and check count.
- ``scorecard.csv``: one row per indicator (``SCORECARD_COLUMNS``).

The frontend never reads these files (invariant 1).

Track record: the most recent earlier run in the store with a
``forecasts/records.csv`` is read, and its archived bands (score space,
published orientation) for years that now have a published score are
compared with that score. Per indicator: ``{hitRate, checks, previousRunId}``.
"""
from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Callable, Optional

import pandas as pd

from src.forecasting.engine import ForecastRun

Uploader = Callable[[str, bytes, object], None]
ARCHIVE_PREFIX = "archive/forecasts/"
FILES = ("records.csv", "calibration.csv", "scorecard.csv")

SCORECARD_COLUMNS = [
    "key", "series_code", "decision", "failed_test", "checks", "hit_rate",
    "error_vs_no_change", "k_by_horizon", "narrowing_share", "series_forecast", "series_unavailable",
    "track_hit_rate", "track_checks", "previous_run_id",
]

RECORD_COLUMNS = [
    "iso3", "key", "series_code", "status", "gate_code", "last_year", "last_value",
    "year", "horizon", "raw_median", "raw_sd", "k", "raw_lo", "raw_hi",
    "value", "lo", "hi", "p_better", "p_steady", "p_worse", "outlook",
    "confidence", "confidence_reasons",
]


def records_frame(run: ForecastRun) -> pd.DataFrame:
    rows = []
    for (iso3, key), o in sorted(run.series.items()):
        base = {"iso3": iso3, "key": key, "series_code": o.series_code, "status": o.status,
                "gate_code": o.gate_code, "last_year": o.last_year, "last_value": o.last_value}
        if o.scored_years is None:
            rows.append(base)
            continue
        p = o.scored_p or {}
        for i, year in enumerate(o.scored_years):
            last = i == len(o.scored_years) - 1
            rows.append({
                **base, "year": year, "horizon": i + 1,
                "raw_median": o.raw_median[i], "raw_sd": o.raw_sd[i], "k": o.k[i],
                "raw_lo": o.raw_lo[i], "raw_hi": o.raw_hi[i],
                "value": o.scored_value[i], "lo": o.scored_lo[i], "hi": o.scored_hi[i],
                "p_better": p.get("better") if last else None,
                "p_steady": p.get("steady") if last else None,
                "p_worse": p.get("worse") if last else None,
                "outlook": o.scored_outlook if last else None,
                "confidence": o.scored_confidence if last else None,
                "confidence_reasons": ",".join(o.scored_confidence_reasons or []) if last else None,
            })
    return pd.DataFrame(rows, columns=RECORD_COLUMNS)


def calibration_frame(run: ForecastRun) -> pd.DataFrame:
    rows = []
    for key, ind in run.indicators.items():
        for h, f in sorted(ind.factors.items()):
            rows.append({"key": key, "horizon": h, "k": round(f.k, 4), "source": f.source,
                         "checks": f.checks})
    return pd.DataFrame(rows, columns=["key", "horizon", "k", "source", "checks"])


def scorecard_frame(run: ForecastRun) -> pd.DataFrame:
    counts: dict[str, dict[str, int]] = {}
    for (_, key), o in run.series.items():
        c = counts.setdefault(key, {"forecast": 0, "unavailable": 0})
        if o.status == "forecast":
            c["forecast"] += 1
        elif o.reasons:
            c["unavailable"] += 1
    rows = []
    for key, ind in run.indicators.items():
        tr = ind.track_record or {}
        rows.append({
            "key": key, "series_code": ind.series_code, "decision": ind.status,
            "failed_test": ind.failed_test, "checks": ind.checks, "hit_rate": ind.hit_rate,
            "error_vs_no_change": ind.error_vs_no_change,
            "k_by_horizon": " ".join(f"h{h}={k:.3f}" for h, k in sorted(ind.k.items())),
            "narrowing_share": ind.narrowing_share,
            "series_forecast": counts.get(key, {}).get("forecast", 0),
            "series_unavailable": counts.get(key, {}).get("unavailable", 0),
            "track_hit_rate": tr.get("hitRate"), "track_checks": tr.get("checks"),
            "previous_run_id": tr.get("previousRunId"),
        })
    return pd.DataFrame(rows, columns=SCORECARD_COLUMNS)


def scorecard_table(run: ForecastRun) -> list[str]:
    """Lines for the refresh log. The first line starts with ``forecast scorecard``."""
    s = run.settings
    published = sum(1 for i in run.indicators.values() if i.status == "forecast")
    lines = [
        f"forecast scorecard: run {run.run_id}, outlook {run.last_observed_year} to "
        f"{run.outlook_year}, {published} of {len(run.indicators)} indicators published "
        f"(band {s.band_level:.0%}, pass {s.band_level - s.hit_rate_tolerance:.0%} to "
        f"{s.band_level + s.hit_rate_tolerance:.0%}, error vs no change at most "
        f"{s.max_error_vs_no_change:+.0%})",
        f"  {'key':<10} {'decision':<10} {'failed test':<20} {'checks':>6} {'hit rate':>8} "
        f"{'vs no chg':>9} {'track':>6}",
    ]

    def pct(v, signed=False):
        if v is None:
            return "-"
        return f"{v:+.1%}" if signed else f"{v:.1%}"

    for key, ind in run.indicators.items():
        tr = ind.track_record
        lines.append(
            f"  {key:<10} {ind.status:<10} {ind.failed_test or '-':<20} {ind.checks:>6} "
            f"{pct(ind.hit_rate):>8} {pct(ind.error_vs_no_change, True):>9} "
            f"{pct(tr['hitRate']) if tr else '-':>6}"
        )
    for group, levels in run.came_true.items():
        cells = ", ".join(f"{level} {pct(c['share'])} of {c['checks']}" for level, c in levels.items())
        lines.append(f"  labels that came true, {group}: {cells}")
    return lines


# ---------------------------------------------------------------------------
# Track record
# ---------------------------------------------------------------------------


def previous_run_dir(store_root: Path, run_id: str) -> Optional[Path]:
    """The latest run folder before ``run_id`` (run ids sort by time) that has
    an archived ``forecasts/records.csv``."""
    if not store_root.exists():
        return None
    earlier = sorted(
        d for d in store_root.iterdir()
        if d.is_dir() and d.name < run_id and (d / "forecasts" / "records.csv").exists()
    )
    return earlier[-1] if earlier else None


def track_records(
    run: ForecastRun,
    store_root: Path,
    published: dict[tuple[str, str, int], float],
) -> dict[str, Optional[dict]]:
    """``{key: {hitRate, checks, previousRunId} or None}``.

    ``published`` maps ``(iso3, key, year)`` to the score published now
    (``higher_is_better``, 1 decimal).
    """
    out: dict[str, Optional[dict]] = {key: None for key in run.indicators}
    prev = previous_run_dir(store_root, run.run_id)
    if prev is None:
        return out
    old = pd.read_csv(prev / "forecasts" / "records.csv")
    old = old.dropna(subset=["year", "lo", "hi"])
    hits: dict[str, list[bool]] = {}
    for r in old.itertuples(index=False):
        actual = published.get((r.iso3, r.key, int(r.year)))
        if actual is None or r.key not in out:
            continue
        hits.setdefault(r.key, []).append(float(r.lo) <= actual <= float(r.hi))
    for key, h in hits.items():
        out[key] = {"hitRate": round(sum(h) / len(h), 4), "checks": len(h),
                    "previousRunId": prev.name}
    return out


# ---------------------------------------------------------------------------
# Write and upload
# ---------------------------------------------------------------------------


def _csv_bytes(df: pd.DataFrame) -> bytes:
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8")


def archive_files(run: ForecastRun) -> dict[str, bytes]:
    return {
        "records.csv": _csv_bytes(records_frame(run)),
        "calibration.csv": _csv_bytes(calibration_frame(run)),
        "scorecard.csv": _csv_bytes(scorecard_frame(run)),
    }


def write_archive(run: ForecastRun, store_root: Path, files: dict[str, bytes]) -> Path:
    folder = store_root / run.run_id / "forecasts"
    folder.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        (folder / name).write_bytes(data)
    return folder


def azure_archive_uploader(cfg: dict) -> Optional[Uploader]:
    """Uploader for the private pipeline sources container (the ND-GAIN
    sources container), or None when Azure or the container is not set."""
    from src.upload.azure_credential import account_url, azure_configured, blob_credential

    blob_cfg = ((cfg or {}).get("ndgain") or {}).get("blob") or {}
    container = os.getenv("NDGAIN_BLOB_CONTAINER") or blob_cfg.get("container") or ""
    if not container or not azure_configured():
        return None
    from azure.storage.blob import BlobServiceClient, ContentSettings

    client = BlobServiceClient(account_url(), credential=blob_credential()).get_container_client(container)

    def _upload(name: str, data: bytes, settings=None) -> None:
        client.get_blob_client(name).upload_blob(
            data, overwrite=True,
            content_settings=settings or ContentSettings(content_type="text/csv; charset=utf-8"),
        )

    return _upload


def upload_archive(run_id: str, files: dict[str, bytes], uploader: Uploader) -> list[str]:
    names = []
    for name, data in files.items():
        blob = f"{ARCHIVE_PREFIX}{run_id}/{name}"
        uploader(blob, data, None)
        names.append(blob)
    return names
