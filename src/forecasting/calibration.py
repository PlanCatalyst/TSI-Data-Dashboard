"""Backtest checks, calibration factors, the held-out test and the publish test.

A check is one held-out observation compared with the forecast made without
it: ``z = (actual - median) / sd`` at that horizon, plus the absolute error of
the model median and of the "no change" forecast (the last value before the
held-out observations).

Calibration factor ``k(indicator, h)`` is the ``band_level`` quantile of
``|z|`` divided by the normal quantile for the same two-sided level, so
``median +/- z_band * k * sd`` covers ``band_level`` of the checks. It is
per indicator when the indicator has at least ``calibration_min_checks``
checks at ``h``, otherwise pooled across indicators at ``h``.

Held-out test: countries are split into two halves (sorted iso3, alternate).
Factors fitted on one half are tested on the other, then the halves swap.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Mapping, Optional, Sequence

import numpy as np

from src.forecasting.config import ForecastSettings

# Floating point slack for the publish test, so a hit rate of exactly
# band_level +/- tolerance passes as the contract states.
_EPS = 1e-9

FAILED_HIT_RATE = "hit_rate"
FAILED_ERROR = "error_vs_no_change"
FAILED_INSUFFICIENT = "insufficient_checks"
FAILED_NARROWING = "range_narrows"


@dataclass(frozen=True)
class Check:
    iso3: str
    key: str
    horizon: int
    z: float
    err_model: float
    err_naive: float


@dataclass(frozen=True)
class Factor:
    k: float
    source: str  # "indicator", "pooled" or "none" (no checks at this horizon anywhere)
    checks: int


@dataclass(frozen=True)
class IndicatorTest:
    hit_rate: Optional[float]
    error_vs_no_change: Optional[float]
    checks: int


def _k(abs_z: np.ndarray, settings: ForecastSettings) -> float:
    return float(np.quantile(abs_z, settings.band_level)) / settings.z_band


def calibration_factors(
    checks: Iterable[Check],
    keys: Sequence[str],
    settings: ForecastSettings,
) -> dict[str, dict[int, Factor]]:
    """``{key: {h: Factor}}`` for every key and every horizon 1..max_horizon."""
    by_kh: dict[tuple[str, int], list[float]] = {}
    by_h: dict[int, list[float]] = {}
    for c in checks:
        az = abs(c.z)
        by_kh.setdefault((c.key, c.horizon), []).append(az)
        by_h.setdefault(c.horizon, []).append(az)

    pooled: dict[int, Factor] = {}
    for h in range(1, settings.max_horizon + 1):
        zs = by_h.get(h)
        if zs:
            pooled[h] = Factor(_k(np.asarray(zs), settings), "pooled", len(zs))
    # A horizon with no check anywhere borrows the nearest shorter horizon's
    # pooled factor; with no checks at all the band is the model's own (k=1).
    for h in range(1, settings.max_horizon + 1):
        if h not in pooled:
            earlier = [pooled[j] for j in range(h - 1, 0, -1) if j in pooled]
            pooled[h] = Factor(earlier[0].k, "pooled", 0) if earlier else Factor(1.0, "none", 0)

    out: dict[str, dict[int, Factor]] = {}
    for key in keys:
        out[key] = {}
        for h in range(1, settings.max_horizon + 1):
            zs = by_kh.get((key, h), [])
            if len(zs) >= settings.calibration_min_checks:
                out[key][h] = Factor(_k(np.asarray(zs), settings), "indicator", len(zs))
            else:
                out[key][h] = pooled[h]
    return out


def split_halves(iso3s: Iterable[str]) -> tuple[set[str], set[str]]:
    ordered = sorted(set(iso3s))
    return set(ordered[0::2]), set(ordered[1::2])


def held_out_test(
    checks: Sequence[Check],
    iso3s: Iterable[str],
    keys: Sequence[str],
    settings: ForecastSettings,
) -> dict[str, IndicatorTest]:
    """Per indicator: held-out hit rate, error vs no change and check count."""
    half_a, half_b = split_halves(iso3s)
    in_a = [c for c in checks if c.iso3 in half_a]
    in_b = [c for c in checks if c.iso3 in half_b]
    k_from_a = calibration_factors(in_a, keys, settings)
    k_from_b = calibration_factors(in_b, keys, settings)

    hits: dict[str, list[bool]] = {k: [] for k in keys}
    err_model: dict[str, float] = {k: 0.0 for k in keys}
    err_naive: dict[str, float] = {k: 0.0 for k in keys}
    for tested, factors in ((in_b, k_from_a), (in_a, k_from_b)):
        for c in tested:
            if c.key not in hits:
                continue
            k = factors[c.key][c.horizon].k
            hits[c.key].append(abs(c.z) <= settings.z_band * k)
            err_model[c.key] += c.err_model
            err_naive[c.key] += c.err_naive

    out: dict[str, IndicatorTest] = {}
    for key in keys:
        n = len(hits[key])
        if n == 0:
            out[key] = IndicatorTest(None, None, 0)
            continue
        hit_rate = round(sum(hits[key]) / n, 4)
        naive = err_naive[key]
        if naive > 0:
            evnc = round(err_model[key] / naive - 1.0, 4)
        else:
            # Every held-out value equalled the last value: any model error
            # is infinitely worse, no error is no worse.
            evnc = 0.0 if err_model[key] == 0 else float("inf")
        out[key] = IndicatorTest(hit_rate, evnc, n)
    return out


def narrowing_share(sds: Sequence[Sequence[float]], k: Mapping[int, float]) -> Optional[float]:
    """Share of series whose range is narrower at the last forecast year than at
    an earlier one. ``sds`` holds each series' standard deviations for horizons
    1, 2, ...; the range at horizon h is proportional to ``k[h] * sd``.

    A later year cannot be better known than an earlier one, so a narrowing
    range means the factors were fitted on an unusual period.
    """
    if not sds:
        return None
    narrowing = 0
    for sd in sds:
        widths = [k[h] * s for h, s in enumerate(sd, start=1)]
        narrowing += widths[-1] < max(widths) * (1 - _EPS)
    return narrowing / len(sds)


def publish_decision(
    test: IndicatorTest,
    settings: ForecastSettings,
    narrowing: Optional[float] = None,
) -> tuple[str, Optional[str]]:
    """``(status, failedTest)``. The first failed test is reported: hit rate,
    then error against no change, then the narrowing range."""
    if test.checks == 0 or test.hit_rate is None or test.error_vs_no_change is None:
        return "held_back", FAILED_INSUFFICIENT
    if abs(test.hit_rate - settings.band_level) > settings.hit_rate_tolerance + _EPS:
        return "held_back", FAILED_HIT_RATE
    if test.error_vs_no_change > settings.max_error_vs_no_change + _EPS:
        return "held_back", FAILED_ERROR
    if narrowing is not None and narrowing > settings.max_narrowing_share:
        return "held_back", FAILED_NARROWING
    return "forecast", None
