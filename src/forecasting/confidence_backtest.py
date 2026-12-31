"""How often each confidence level came true, measured on past years.

Each series of a published indicator is cut 3, 6 and 9 years before its last
observation (``confidence_years_before``) and forecast ``horizon_years`` ahead
from there. The label and its confidence level are worked out as they would
have been, and the label is compared with the change that followed.

The calibration factor and the error against "no change" come from the other
half of the countries at the same cut, so no forecast is judged with numbers
fitted on its own result.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from typing import Callable, Iterable, Mapping, Sequence

import numpy as np

from src.forecasting.calibration import split_halves
from src.forecasting.confidence import (
    CHANCE_OF_LABEL,
    DIRECTION_LABELS,
    LEVELS,
    ConfidenceRules,
    assess_confidence,
)
from src.forecasting.config import ForecastSettings
from src.forecasting.scoring import chances, outlook_label, publish_orientation, rng_for
from src.projections.quality_gates import assess_series

MIN_OBSERVATIONS_BEFORE_CUT = 5
MIN_CHECKS_IN_OTHER_HALF = 10


def _actual_label(change: float, material_change: float) -> str:
    if change >= material_change:
        return "improving"
    if change <= -material_change:
        return "worsening"
    return "steady"


def confidence_backtest(
    series: Mapping[tuple[str, str], tuple[Sequence[int], Sequence[float], Sequence[float]]],
    *,
    keys: Iterable[str],
    scorers: Mapping[str, object],
    iso3s: Iterable[str],
    settings: ForecastSettings,
    run_fits: Callable[[list], list],
) -> dict[str, dict[str, dict]]:
    """``{all|direction|steady: {high|medium|low: {share, checks}}}``.

    ``series`` maps ``(iso3, key)`` to observed years, raw values and published
    scores. ``scorers`` maps a key to its ``FrozenScorer``.
    """
    keys = set(keys)
    horizon = settings.horizon_years
    half_a, _ = split_halves(iso3s)
    cases, tasks = [], []
    for (iso3, key), (years, values, scores) in sorted(series.items()):
        if key not in keys or not years:
            continue
        observed = dict(zip(years, zip(values, scores)))
        for back in settings.confidence_years_before:
            origin = years[-1] - back
            n = sum(y <= origin for y in years)
            if n < MIN_OBSERVATIONS_BEFORE_CUT or years[n - 1] != origin or origin + horizon not in observed:
                continue
            if not assess_series(years[:n], values[:n], end_year=origin).ok:
                continue
            cases.append(dict(iso3=iso3, key=key, back=back, origin=origin, last_raw=values[n - 1],
                              observed=observed, history=list(zip(years[:n], scores[:n]))))
            tasks.append((list(years[:n]), list(values[:n]), horizon))

    fitted = []
    abs_z: dict[tuple, list[float]] = defaultdict(list)
    err_model: Counter = Counter()
    err_naive: Counter = Counter()
    for case, (median, sd, _, error) in zip(cases, run_fits(tasks)):
        if error is not None:
            continue
        fitted.append((case, median, sd))
        group = (case["key"], case["back"], case["iso3"] in half_a)
        for h in range(1, horizon + 1):
            if case["origin"] + h in case["observed"]:
                actual = case["observed"][case["origin"] + h][0]
                err_model[group] += abs(actual - median[h - 1])
                err_naive[group] += abs(actual - case["last_raw"])
        actual = case["observed"][case["origin"] + horizon][0]
        abs_z[group].append(abs(actual - median[-1]) / sd[-1])

    rules = ConfidenceRules.from_settings(settings)
    right: Counter = Counter()
    checks: Counter = Counter()
    for case, median, sd in fitted:
        other = (case["key"], case["back"], case["iso3"] not in half_a)
        if len(abs_z[other]) < MIN_CHECKS_IN_OTHER_HALF or err_naive[other] == 0:
            continue
        k = float(np.quantile(abs_z[other], settings.band_level)) / settings.z_band
        scorer = scorers[case["key"]]
        last_value = case["history"][-1][1]
        draws = rng_for(settings.seed, case["iso3"], case["key"]).normal(
            median[-1], k * sd[-1], size=settings.draws)
        p = chances(publish_orientation(scorer.need(draws)), last_value, settings.material_change)
        label = outlook_label(p, settings.likely_threshold)
        if label == "uncertain":
            continue
        half_width = settings.z_band * k * sd[-1]
        band = publish_orientation(scorer.need(
            np.array([median[-1], median[-1] - half_width, median[-1] + half_width])))
        level, _ = assess_confidence(
            label, chance=p[CHANCE_OF_LABEL[label]], value=float(band[0]), lo=float(band.min()),
            hi=float(band.max()), last_value=last_value, history=case["history"],
            error_vs_no_change=err_model[other] / err_naive[other] - 1.0, rules=rules)
        change = round(case["observed"][case["origin"] + horizon][1] - last_value, 1)
        group = "direction" if label in DIRECTION_LABELS else "steady"
        for g in ("all", group):
            checks[g, level] += 1
            right[g, level] += label == _actual_label(change, settings.material_change)

    return {
        g: {level: {"share": round(right[g, level] / checks[g, level], 4) if checks[g, level] else None,
                    "checks": checks[g, level]} for level in LEVELS}
        for g in ("all", "direction", "steady")
    }
