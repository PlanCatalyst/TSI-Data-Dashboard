"""Score forecast raw values the way the published history is scored.

Forecasts are made in raw units and scored with the same scorer and
parameters as the history of that series code. Batch statistics (soft-floor
best, relative-gain maximum) are frozen from the historical batch, so a
forecast never changes a historical score and never depends on which other
forecasts are scored with it (``src.calculating.scorers.score_against``).

Scores here stay need-oriented (higher = more need). The flip to
``higher_is_better`` happens only in ``src/upload/publish_dashboard.py``.
"""
from __future__ import annotations

import hashlib

import numpy as np
import pandas as pd

from src.calculating.scorers import score_against


class FrozenScorer:
    """A scorer bound to one series code's historical batch."""

    def __init__(self, scorer, reference: pd.DataFrame) -> None:
        self._scorer = scorer
        self._reference = reference[["value"]].copy()
        ref_values = pd.to_numeric(self._reference["value"], errors="coerce").dropna()
        # Every raw indicator is measured on a non-negative scale. A forecast
        # below zero is read as zero; clipping is monotone, so quantiles
        # still map to quantiles.
        self._floor = 0.0 if len(ref_values) and float(ref_values.min()) >= 0.0 else None

    def need(self, values) -> np.ndarray:
        """Need-oriented scores in [0, 100] for raw values."""
        arr = np.asarray(values, dtype=float)
        if self._floor is not None:
            arr = np.maximum(arr, self._floor)
        out = score_against(self._scorer, self._reference, pd.DataFrame({"value": arr.ravel()}))
        return out.to_numpy(dtype=float).reshape(arr.shape)


def rng_for(seed: int, iso3: str, key: str) -> np.random.Generator:
    """Generator seeded from the run seed and a stable hash of the series, so
    draws do not depend on processing order or parallelism."""
    digest = hashlib.sha256(f"{iso3}|{key}".encode("utf-8")).digest()
    return np.random.default_rng([int(seed), int.from_bytes(digest[:8], "big")])


def chances(
    published_draws: np.ndarray,
    last_value: float,
    material_change: float,
) -> dict[str, float]:
    """Shares of draws at least ``material_change`` above / below ``last_value``.

    Draws are compared as published scores (1 decimal), the same numbers a
    reader compares. Shares are rounded to 4 decimals; with 2,000 draws every
    share is a multiple of 0.0005, so the three sum to exactly 1.
    """
    n = published_draws.size
    up = round(last_value + material_change, 1)
    down = round(last_value - material_change, 1)
    better = int(np.count_nonzero(published_draws >= up - 1e-9))
    worse = int(np.count_nonzero(published_draws <= down + 1e-9))
    steady = n - better - worse
    return {
        "better": round(better / n, 4),
        "steady": round(steady / n, 4),
        "worse": round(worse / n, 4),
    }


def outlook_label(p: dict[str, float], likely_threshold: float) -> str:
    if p["better"] >= likely_threshold:
        return "improving"
    if p["steady"] >= likely_threshold:
        return "steady"
    if p["worse"] >= likely_threshold:
        return "worsening"
    return "uncertain"


def publish_orientation(need: np.ndarray) -> np.ndarray:
    """Need to ``higher_is_better`` for draw comparisons inside the stage.

    Mirrors the publish boundary (``round(100 - x, 1)``) so chances compare
    against the same numbers the publisher writes. The published median and
    band are flipped again by the publisher from the need values.
    """
    return np.round(100.0 - need, 1)
