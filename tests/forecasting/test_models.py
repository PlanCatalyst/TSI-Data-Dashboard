"""ARIMA(1,1,0) wrapper: no constant, standard errors, failure handling."""
from __future__ import annotations

import numpy as np
import pytest

from src.forecasting.config import ForecastSettings
from src.forecasting.models import MODEL_NAME, UnstableForecastFit, fit_arima_110
from src.pipeline.utils import project_root

import yaml


def _settings_cfg() -> dict:
    return yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())


def test_settings_read_every_value_from_forecast_block():
    cfg = _settings_cfg()
    s = ForecastSettings.from_config(cfg)
    block = cfg["forecast"]
    assert s.horizon_years == block["horizon_years"]
    assert s.max_horizon == block["max_horizon"]
    assert s.band_level == block["band_level"]
    assert s.draws == block["draws"]
    assert s.seed == block["seed"]
    assert s.model == MODEL_NAME
    # z for the two-sided band comes from band_level, not a typed constant.
    assert s.z_band == pytest.approx(1.2815515655446004)


def test_settings_missing_key_raises():
    cfg = _settings_cfg()
    del cfg["forecast"]["draws"]
    with pytest.raises(KeyError, match="draws"):
        ForecastSettings.from_config(cfg)


def test_fit_has_no_constant_or_drift_term():
    rng = np.random.default_rng(3)
    years = list(range(2000, 2025))
    values = np.cumsum(rng.normal(0.5, 1.0, len(years))) + 50
    fit = fit_arima_110(years, values, steps=4)
    assert set(fit.param_names) == {"ar.L1", "sigma2"}
    assert fit.median.shape == (4,) and fit.sd.shape == (4,)
    # Predictive spread grows with the horizon.
    assert np.all(np.diff(fit.sd) > 0)


def test_fit_handles_gaps_and_is_scale_equivariant():
    rng = np.random.default_rng(5)
    years = [y for y in range(2000, 2025) if y not in (2004, 2011)]
    values = np.cumsum(rng.normal(0.2, 1.0, len(years))) + 30
    a = fit_arima_110(years, values, steps=3)
    b = fit_arima_110(years, values * 1000.0, steps=3)
    np.testing.assert_allclose(a.median * 1000.0, b.median, rtol=1e-4)
    np.testing.assert_allclose(a.sd * 1000.0, b.sd, rtol=1e-3)


def test_non_finite_input_or_flat_series_raises_unstable():
    with pytest.raises(UnstableForecastFit):
        fit_arima_110([2000, 2001, 2002], [1.0, float("inf"), 2.0], steps=2)
    with pytest.raises(UnstableForecastFit):
        fit_arima_110(list(range(2000, 2012)), [5.0] * 12, steps=2)
