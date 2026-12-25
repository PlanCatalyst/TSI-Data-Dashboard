"""The single forecast model: ARIMA(1,1,0), no constant, maximum likelihood.

One fit per country and series, in raw units. Missing years inside the
series stay as NaN and the state-space likelihood skips them. The series is
standardised before fitting and the output scaled back: the model has no
constant, so this changes nothing mathematically but keeps the optimiser
stable on series measured in thousands or in thousandths.
"""
from __future__ import annotations

import warnings
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from statsmodels.tools.sm_exceptions import ConvergenceWarning
from statsmodels.tsa.arima.model import ARIMA

MODEL_NAME = "arima_1_1_0"
ORDER = (1, 1, 0)


class UnstableForecastFit(RuntimeError):
    """The fit failed or its forecast is not finite (gate code ``unstable_fit``)."""


@dataclass(frozen=True)
class FitResult:
    """Predictive median and standard deviation for horizons 1..steps."""

    median: np.ndarray
    sd: np.ndarray
    param_names: tuple[str, ...]
    convergence_warnings: int


def fit_arima_110(years: Sequence[int], values: Sequence[float], *, steps: int) -> FitResult:
    """Fit ARIMA(1,1,0) without a constant and forecast ``steps`` years past the
    last observation. Raises ``UnstableForecastFit`` on any failure."""
    if steps < 1:
        raise ValueError("steps must be at least 1")
    ys = np.asarray([int(y) for y in years], dtype=int)
    vs = np.asarray(values, dtype=float)
    if ys.size != vs.size or ys.size < 3:
        raise UnstableForecastFit("series too short to fit")
    if not np.all(np.isfinite(vs)):
        raise UnstableForecastFit("series has non-finite values")
    order = np.argsort(ys, kind="stable")
    ys, vs = ys[order], vs[order]
    if np.any(np.diff(ys) <= 0):
        raise UnstableForecastFit("duplicate years in series")

    centre = float(np.mean(vs))
    scale = float(np.std(vs))
    if not np.isfinite(scale) or scale <= 0.0:
        raise UnstableForecastFit("series has no variation")

    endog = np.full(int(ys[-1] - ys[0]) + 1, np.nan)
    endog[ys - ys[0]] = (vs - centre) / scale

    n_conv = 0
    try:
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            # trend="n": with d=1 a "t" trend would be a drift term; "n" has none.
            result = ARIMA(endog, order=ORDER, trend="n").fit(method="statespace")
            pred = result.get_forecast(steps=steps)
            median = np.asarray(pred.predicted_mean, dtype=float) * scale + centre
            sd = np.asarray(pred.se_mean, dtype=float) * scale
        n_conv = sum(1 for w in caught if issubclass(w.category, ConvergenceWarning))
    except Exception as exc:  # statsmodels raises many numerical error types
        raise UnstableForecastFit(f"{type(exc).__name__}: {exc}") from exc

    if median.shape != (steps,) or sd.shape != (steps,):
        raise UnstableForecastFit("forecast shape mismatch")
    if not (np.all(np.isfinite(median)) and np.all(np.isfinite(sd)) and np.all(sd > 0)):
        raise UnstableForecastFit("non-finite forecast or standard deviation")
    return FitResult(
        median=median,
        sd=sd,
        param_names=tuple(result.param_names),
        convergence_warnings=n_conv,
    )
