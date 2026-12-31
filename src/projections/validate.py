"""Pre-publish validation of ``projections.json`` (docs/data-contract.md section 8).

``validate_projections`` runs every check in the contract's section 8
"Validation" list. ``src.upload.publish_dashboard.validate_payload`` calls it
when projections are published, so a failure aborts the whole upload and the
previous ``/v1/`` snapshot stays live.

``validate_record`` checks one record on its own. The forecast stage runs it
on every record it builds, so a bad band fails the stage (and the run
publishes with projections disabled) before it reaches the publisher.
"""
from __future__ import annotations

import math
from typing import Any, Mapping, Optional

from src.forecasting.confidence import CHANCE_OF_LABEL, LEVELS, ConfidenceRules, assess_confidence
from src.projections.quality_gates import UX_UNAVAILABLE_COPY

STATUS_FORECAST = "forecast"
STATUS_UNAVAILABLE = "unavailable"
STATUS_HELD_BACK = "held_back"
RECORD_STATUSES = frozenset({STATUS_FORECAST, STATUS_UNAVAILABLE, STATUS_HELD_BACK})
OUTLOOK_LABELS = frozenset({"improving", "steady", "worsening", "uncertain"})
RECORD_KEYS = ("status", "lastYear", "lastValue", "years", "value", "lo", "hi", "p", "outlook",
               "confidence", "confidenceReasons")
CHANCE_KEYS = ("better", "steady", "worse")
NULL_UNLESS_FORECAST = ("years", "value", "lo", "hi", "p", "outlook", "confidence", "confidenceReasons")
SUM_TOLERANCE = 0.001

# meta.projections fields that must be non-null when enabled (contract section 7 item 6).
META_OUTLOOK_FIELDS = (
    "firstProjectedYear", "lastObservedYear", "outlookYear", "horizonYears", "maxHorizon",
    "bandLevel", "materialChange", "likelyThreshold", "hitRateTolerance",
    "maxErrorVsNoChange", "model", "calibratedRunId", "confidence", "indicators",
)


class ProjectionValidationError(ValueError):
    """A projections payload or record breaks contract section 8."""


def ux_copy_for_reason(reason: Optional[str]) -> str:
    """Every unavailable record shows the same copy, whichever gate fired."""
    return UX_UNAVAILABLE_COPY


def _fail(label: str, message: str) -> None:
    raise ProjectionValidationError(f"{label}: {message}")


def _number(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _label_for(p: Mapping[str, float], likely_threshold: float) -> str:
    if p["better"] >= likely_threshold:
        return "improving"
    if p["steady"] >= likely_threshold:
        return "steady"
    if p["worse"] >= likely_threshold:
        return "worsening"
    return "uncertain"


def validate_record(
    rec: Mapping[str, Any],
    *,
    outlook_year: int,
    likely_threshold: float,
    label: str = "record",
) -> None:
    """Contract section 8 Validation items 3 to 5 for one record."""
    if not isinstance(rec, Mapping):
        _fail(label, "record is not an object")
    keys = set(rec)
    if keys != set(RECORD_KEYS):
        _fail(label, f"keys {sorted(keys)} differ from {list(RECORD_KEYS)}")
    status = rec["status"]
    if status not in RECORD_STATUSES:
        _fail(label, f"status {status!r} is not one of {sorted(RECORD_STATUSES)}")

    last_year, last_value = rec["lastYear"], rec["lastValue"]
    if (last_year is None) != (last_value is None):
        _fail(label, "lastYear and lastValue must both be null or both be set")
    if last_value is not None and not (_number(last_value) and 0.0 <= last_value <= 100.0):
        _fail(label, f"lastValue {last_value!r} is not a score in [0, 100]")

    if status != STATUS_FORECAST:
        for k in NULL_UNLESS_FORECAST:
            if rec[k] is not None:
                _fail(label, f"{status} record has non-null {k}")
        return

    if last_year is None:
        _fail(label, "forecast record has no lastYear")
    years = rec["years"]
    if not isinstance(years, list) or not years:
        _fail(label, "forecast record has empty or null years")
    if years != list(range(int(last_year) + 1, int(outlook_year) + 1)):
        _fail(label, f"years {years} do not run from lastYear + 1 to outlookYear {outlook_year}")
    arrays = {}
    for k in ("value", "lo", "hi"):
        arr = rec[k]
        if not isinstance(arr, list):
            _fail(label, f"forecast record has null {k}")
        if len(arr) != len(years):
            _fail(label, f"{k} has length {len(arr)}, years has {len(years)}")
        for i, v in enumerate(arr):
            if not _number(v):
                _fail(label, f"{k}[{i}] is {v!r}, not a number")
            if not 0.0 <= v <= 100.0:
                _fail(label, f"{k}[{i}] = {v} is outside [0, 100]")
        arrays[k] = arr
    for i, (lo, v, hi) in enumerate(zip(arrays["lo"], arrays["value"], arrays["hi"])):
        if not lo <= v <= hi:
            _fail(label, f"position {i}: lo {lo}, value {v}, hi {hi} are not in order")

    p = rec["p"]
    if not isinstance(p, Mapping) or set(p) != set(CHANCE_KEYS):
        _fail(label, f"p must have exactly {list(CHANCE_KEYS)}")
    for k in CHANCE_KEYS:
        if not _number(p[k]) or not 0.0 <= p[k] <= 1.0:
            _fail(label, f"p.{k} = {p[k]!r} is not in [0, 1]")
    if abs(sum(p[k] for k in CHANCE_KEYS) - 1.0) > SUM_TOLERANCE:
        _fail(label, f"p sums to {sum(p[k] for k in CHANCE_KEYS)}, not 1")
    outlook = rec["outlook"]
    if outlook not in OUTLOOK_LABELS:
        _fail(label, f"outlook {outlook!r} is not one of {sorted(OUTLOOK_LABELS)}")
    expected = _label_for(p, likely_threshold)
    if outlook != expected:
        _fail(label, f"outlook {outlook!r} disagrees with p and likelyThreshold ({expected!r})")
    level, reasons = rec["confidence"], rec["confidenceReasons"]
    if outlook == "uncertain":
        if level is not None or reasons is not None:
            _fail(label, "an uncertain outlook has a confidence level")
    elif level not in LEVELS or not isinstance(reasons, list):
        _fail(label, f"confidence {level!r} with reasons {reasons!r} is not a level with a list")


def _last_published(arr: list, years: list[int]) -> tuple[Optional[int], Optional[float]]:
    for i in range(len(arr) - 1, -1, -1):
        if arr[i] is not None:
            return int(years[i]), arr[i]
    return None, None


def validate_projections(
    meta: Mapping[str, Any],
    countries: list[Mapping[str, Any]],
    timeseries: Mapping[str, Mapping[str, list]],
    payload: Mapping[str, Any],
) -> None:
    """Every check in contract section 8 "Validation", plus section 7 item 6."""
    proj = meta.get("projections") or {}
    if proj.get("enabled") is not True:
        _fail("meta.projections", "projections.json is published but enabled is not true")
    for f in META_OUTLOOK_FIELDS:
        if proj.get(f) is None:
            _fail("meta.projections", f"{f} is null while enabled")

    if payload.get("pipelineRunId") != meta.get("pipelineRunId"):
        _fail("projections", "pipelineRunId differs from meta.pipelineRunId")
    outlook_year = proj["outlookYear"]
    if payload.get("outlookYear") != outlook_year:
        _fail("projections", "outlookYear differs from meta.projections.outlookYear")

    series = payload.get("series")
    if not isinstance(series, Mapping):
        _fail("projections", "series is not an object")
    iso3s = {c["iso3"] for c in countries}
    if set(series) != iso3s:
        _fail("projections.series", f"iso3 keys differ from countries.json "
              f"(missing {sorted(iso3s - set(series))[:5]}, extra {sorted(set(series) - iso3s)[:5]})")
    keys = [i["key"] for i in meta["indicators"]]
    meta_inds = proj["indicators"]
    if set(meta_inds) != set(keys):
        _fail("meta.projections.indicators", "keys differ from meta.indicators")
    years = list(meta["years"])
    threshold = proj["likelyThreshold"]
    rules = ConfidenceRules.from_meta(proj["confidence"])

    for iso3, recs in series.items():
        if not isinstance(recs, Mapping) or set(recs) != set(keys):
            _fail(f"projections.series[{iso3}]", "indicator keys differ from meta.indicators")
        for key, rec in recs.items():
            label = f"{iso3}/{key}"
            validate_record(rec, outlook_year=outlook_year, likely_threshold=threshold, label=label)
            held = meta_inds[key].get("status") == STATUS_HELD_BACK
            if (rec["status"] == STATUS_HELD_BACK) != held:
                _fail(label, f"status {rec['status']!r} disagrees with meta.projections.indicators "
                      f"status {meta_inds[key].get('status')!r}")
            arr = (timeseries.get(iso3) or {}).get(key)
            if arr is None:
                _fail(label, "no timeseries.json entry to compare lastYear and lastValue with")
            last_year, last_value = _last_published(arr, years)
            if rec["lastYear"] != last_year or rec["lastValue"] != last_value:
                _fail(label, f"lastYear/lastValue {rec['lastYear']}/{rec['lastValue']} differ from "
                      f"the last published score {last_year}/{last_value}")
            if rec["status"] == STATUS_FORECAST and rec["outlook"] != "uncertain":
                expected = assess_confidence(
                    rec["outlook"], chance=rec["p"][CHANCE_OF_LABEL[rec["outlook"]]],
                    value=rec["value"][-1], lo=rec["lo"][-1], hi=rec["hi"][-1], last_value=last_value,
                    history=[(y, v) for y, v in zip(years, arr) if v is not None],
                    error_vs_no_change=meta_inds[key].get("errorVsNoChange"), rules=rules)
                if (rec["confidence"], rec["confidenceReasons"]) != expected:
                    _fail(label, f"confidence {rec['confidence']!r} {rec['confidenceReasons']!r} differs from "
                          f"the level worked out from the record {expected!r}")
