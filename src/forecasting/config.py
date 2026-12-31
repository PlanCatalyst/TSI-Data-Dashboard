"""Forecast settings, read from the ``forecast:`` block of settings.yaml.

Every method number the About page shows comes from here through
``meta.projections``, so nothing below has a default: a missing key fails
the stage instead of publishing a number nobody chose.
"""
from dataclasses import dataclass, fields

from scipy.stats import norm


@dataclass(frozen=True)
class ForecastSettings:
    horizon_years: int
    max_horizon: int
    model: str
    band_level: float
    calibration_min_checks: int
    backtest_holdout: int
    material_change: float
    draws: int
    seed: int
    likely_threshold: float
    hit_rate_tolerance: float
    max_error_vs_no_change: float
    max_narrowing_share: float
    confidence_min_chance: float
    confidence_steady_high_chance: float
    confidence_min_gain: float
    confidence_max_range: float
    confidence_recent_years: int
    confidence_years_before: tuple

    @property
    def z_band(self) -> float:
        """Normal quantile for a two-sided band at ``band_level``."""
        return float(norm.ppf(0.5 + self.band_level / 2.0))

    @classmethod
    def from_config(cls, cfg: dict) -> "ForecastSettings":
        block = (cfg or {}).get("forecast")
        if not isinstance(block, dict):
            raise KeyError("settings.yaml has no forecast: block")
        names = [f.name for f in fields(cls)]
        missing = [n for n in names if n not in block]
        if missing:
            raise KeyError(f"settings.yaml forecast: block is missing {', '.join(missing)}")
        values = {}
        for f in fields(cls):
            raw = block[f.name]
            values[f.name] = f.type(raw)
        settings = cls(**values)
        if not 0.0 < settings.band_level < 1.0:
            raise ValueError("forecast.band_level must be between 0 and 1")
        if settings.horizon_years < 1 or settings.max_horizon < settings.horizon_years:
            raise ValueError("forecast.max_horizon must be at least horizon_years, which must be at least 1")
        if not settings.confidence_min_chance <= settings.confidence_steady_high_chance:
            raise ValueError("forecast.confidence_steady_high_chance must be at least confidence_min_chance")
        if min(settings.confidence_years_before, default=0) < settings.horizon_years:
            raise ValueError("forecast.confidence_years_before must each be at least horizon_years")
        return settings
