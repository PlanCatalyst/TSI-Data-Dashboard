"""Forecast every published indicator series: gates, fits, backtest, bands, chances.

Input is the scored indicator frame (``Indicator_Scores_Full.csv``: one row per
country, series code and year with the raw ``value`` the scorer read and the
need-oriented ``score``). For every iso3 and every taxonomy key the engine:

1. runs the eligibility gates on the raw series (``assess_series``, with
   ``end_year`` = last published year) and the horizon check;
2. fits ARIMA(1,1,0) to the full series up to the outlook year, and to the
   series without its last ``backtest_holdout`` observations (the backtest);
3. turns backtest errors into calibration factors and the held-out publish
   test (``src.forecasting.calibration``);
4. scores the calibrated median and band with the series' frozen scorer, and
   draws seeded samples at the outlook year for the chances and label;
5. gives each label a confidence level, and repeats the forecasts of published
   indicators from past years to count how often each level came true.

Scores stay need-oriented inside the stage, except the published-orientation
values on each outcome (``value``, ``lo``, ``hi``, ``last_value``), which use
the same ``round(100 - x, 1)`` the publisher applies to history, so chances
compare the numbers a reader sees.
"""
from __future__ import annotations

import os
import time
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable, Optional, Sequence

import numpy as np
import pandas as pd

from src.calculating.factory import IndicatorScorerFactory
from src.calculating.pillar_taxonomy import load_taxonomy
from src.forecasting.calibration import (
    Check,
    Factor,
    calibration_factors,
    held_out_test,
    narrowing_share,
    publish_decision,
)
from src.forecasting.confidence import CHANCE_OF_LABEL, ConfidenceRules, assess_confidence
from src.forecasting.confidence_backtest import confidence_backtest
from src.forecasting.config import ForecastSettings
from src.forecasting.models import UnstableForecastFit, fit_arima_110
from src.forecasting.scoring import (
    FrozenScorer,
    chances,
    outlook_label,
    publish_orientation,
    rng_for,
)
from src.projections.quality_gates import (
    REASON_BEYOND_MAX_HORIZON,
    REASON_UNSTABLE_FIT,
    assess_series,
)

Log = Callable[[str], None]

STATUS_FORECAST = "forecast"
STATUS_UNAVAILABLE = "unavailable"
STATUS_HELD_BACK = "held_back"


@dataclass(frozen=True)
class SeriesOutcome:
    """One iso3 x indicator outcome.

    ``years``, ``value``, ``lo``, ``hi``, ``p``, ``outlook``, ``confidence`` and
    ``confidence_reasons`` are the public fields: set only when ``status`` is ``forecast``. The ``raw_*``, ``k`` and
    ``scored_*`` fields hold what was computed for every fitted series,
    including held-back ones, for the private archive and the track record.
    """

    iso3: str
    key: str
    series_code: Optional[str]
    status: str
    reasons: tuple[str, ...]
    last_year: Optional[int]
    last_value: Optional[float]
    years: Optional[list[int]] = None
    value: Optional[list[float]] = None
    lo: Optional[list[float]] = None
    hi: Optional[list[float]] = None
    p: Optional[dict[str, float]] = None
    outlook: Optional[str] = None
    confidence: Optional[str] = None
    confidence_reasons: Optional[list[str]] = None
    k: Optional[list[float]] = None
    raw_median: Optional[list[float]] = None
    raw_sd: Optional[list[float]] = None
    raw_lo: Optional[list[float]] = None
    raw_hi: Optional[list[float]] = None
    scored_years: Optional[list[int]] = None
    scored_value: Optional[list[float]] = None
    scored_lo: Optional[list[float]] = None
    scored_hi: Optional[list[float]] = None
    scored_p: Optional[dict[str, float]] = None
    scored_outlook: Optional[str] = None
    scored_confidence: Optional[str] = None
    scored_confidence_reasons: Optional[list[str]] = None

    @property
    def gate_code(self) -> Optional[str]:
        return ",".join(self.reasons) if self.reasons else None


@dataclass
class IndicatorOutcome:
    key: str
    series_code: Optional[str]
    status: str
    failed_test: Optional[str]
    hit_rate: Optional[float]
    error_vs_no_change: Optional[float]
    checks: int
    k: dict[int, float]
    factors: dict[int, Factor]
    narrowing_share: Optional[float] = None
    track_record: Optional[dict] = None


@dataclass
class ForecastRun:
    run_id: str
    settings: ForecastSettings
    years: list[int]
    iso3s: list[str]
    last_observed_year: int
    outlook_year: int
    series: dict[tuple[str, str], SeriesOutcome]
    indicators: dict[str, IndicatorOutcome]
    came_true: dict[str, dict[str, dict]] = field(default_factory=dict)
    fits: int = 0
    failed_fits: int = 0
    convergence_warnings: int = 0
    seconds: float = 0.0
    checks: list[Check] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Fitting (module level so a process pool can pickle it)
# ---------------------------------------------------------------------------


def _fit_task(task: tuple[list[int], list[float], int]):
    years, values, steps = task
    try:
        res = fit_arima_110(years, values, steps=steps)
    except UnstableForecastFit as exc:
        return None, None, 0, str(exc)
    return res.median.tolist(), res.sd.tolist(), res.convergence_warnings, None


def _run_fits(tasks: list[tuple[list[int], list[float], int]], workers: int) -> list:
    if workers <= 1 or len(tasks) < 2:
        return [_fit_task(t) for t in tasks]
    chunk = max(1, len(tasks) // (workers * 8))
    with ProcessPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(_fit_task, tasks, chunksize=chunk))


# "<quota> <period>" in microseconds, or "max <period>" without a limit (cgroup v2).
CPU_QUOTA_FILE = Path("/sys/fs/cgroup/cpu.max")


def default_workers() -> int:
    """One worker per CPU this process may use. ``os.cpu_count`` returns the
    host's CPUs inside a container, so the container's quota is read as well."""
    cpus = os.cpu_count() or 1
    try:
        quota, period = CPU_QUOTA_FILE.read_text().split()
        cpus = min(cpus, int(quota) // int(period))
    except (OSError, ValueError):  # no such file, or no limit set
        pass
    return max(1, cpus)


# ---------------------------------------------------------------------------
# Input series
# ---------------------------------------------------------------------------


def _published_rows(scored: pd.DataFrame, years: Sequence[int], iso3s: Iterable[str]) -> pd.DataFrame:
    """One row per (iso3, series_code, year) with a finite raw value and score,
    the same row the publisher reads for ``timeseries.json``."""
    df = scored[["country_code", "series_code", "year", "value", "score"]].copy()
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    df["score"] = pd.to_numeric(df["score"], errors="coerce")
    df = df.dropna(subset=["value", "score"])
    df["year"] = df["year"].astype(int)
    df = df[df["year"].isin(set(int(y) for y in years)) & df["country_code"].isin(set(iso3s))]
    return df.groupby(["country_code", "series_code", "year"], sort=True, as_index=False).first()


def _gate_and_horizon(obs_years: list[int], obs_values: list[float], *, end_year: int,
                      outlook_year: int, max_horizon: int) -> tuple[str, ...]:
    gate = assess_series(obs_years, obs_values, end_year=end_year)
    reasons = list(gate.reasons)
    if gate.last_year is not None and outlook_year - gate.last_year > max_horizon:
        reasons.append(REASON_BEYOND_MAX_HORIZON)
    return tuple(reasons)


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------


def run_forecasts(
    scored: pd.DataFrame,
    *,
    settings: ForecastSettings,
    years: Sequence[int],
    iso3s: Sequence[str],
    below_benchmark: str,
    run_id: str,
    workers: Optional[int] = None,
    log: Log = print,
) -> ForecastRun:
    """Forecast every taxonomy key for every iso3 in ``iso3s``.

    ``scored`` is never modified. ``years`` are the published years; the
    outlook year is ``max(years) + horizon_years``.
    """
    started = time.perf_counter()
    workers = default_workers() if workers is None else int(workers)
    years = [int(y) for y in years]
    iso3s = sorted(set(iso3s))
    last_observed = max(years)
    outlook_year = last_observed + settings.horizon_years
    taxonomy = [t for t in load_taxonomy()]
    keys = [t.frontend_key for t in taxonomy]
    factory = IndicatorScorerFactory(below_benchmark=below_benchmark)

    rows = _published_rows(scored, years, iso3s)
    by_series = {k: g for k, g in rows.groupby(["country_code", "series_code"], sort=True)}

    # Pass 1: gates, and fit tasks for the full series and the backtest.
    prepared: dict[tuple[str, str], dict] = {}
    tasks: list[tuple[list[int], list[float], int]] = []
    task_owner: list[tuple[tuple[str, str], str]] = []
    unavailable_log: dict[str, list[str]] = {}
    for t in taxonomy:
        for iso3 in iso3s:
            g = by_series.get((iso3, t.series_code)) if t.series_code else None
            obs_years = g["year"].tolist() if g is not None else []
            obs_values = g["value"].astype(float).tolist() if g is not None else []
            # Python's round, as the publisher uses; numpy's differs in the last digit on some scores.
            obs_scores = [round(100.0 - float(s), 1) for s in g["score"]] if g is not None else []
            last_year = int(obs_years[-1]) if obs_years else None
            last_value = obs_scores[-1] if obs_scores else None
            reasons = _gate_and_horizon(obs_years, obs_values, end_year=last_observed,
                                        outlook_year=outlook_year, max_horizon=settings.max_horizon)
            item = {"series_code": t.series_code, "years": obs_years, "values": obs_values, "scores": obs_scores,
                    "last_year": last_year, "last_value": last_value, "reasons": reasons}
            prepared[(iso3, t.frontend_key)] = item
            if reasons:
                unavailable_log.setdefault(t.frontend_key, []).append(f"{iso3} {','.join(reasons)}")
                continue
            tasks.append((obs_years, obs_values, outlook_year - last_year))
            task_owner.append(((iso3, t.frontend_key), "full"))
            # Backtest: drop the last backtest_holdout observations, gate the
            # truncated series with its own last year as end_year.
            cut = len(obs_years) - settings.backtest_holdout
            if cut <= 0:
                continue
            tr_years, tr_values = obs_years[:cut], obs_values[:cut]
            tr_gate = assess_series(tr_years, tr_values, end_year=int(tr_years[-1]))
            if not tr_gate.ok:
                continue
            item["holdout"] = list(zip(obs_years[cut:], obs_values[cut:]))
            item["holdout_origin"] = (int(tr_years[-1]), float(tr_values[-1]))
            tasks.append((tr_years, tr_values, settings.max_horizon))
            task_owner.append(((iso3, t.frontend_key), "backtest"))

    results = _run_fits(tasks, workers)

    fits = len(tasks)
    failed = 0
    conv = 0
    checks: list[Check] = []
    for (sid, kind), (median, sd, n_conv, err) in zip(task_owner, results):
        conv += n_conv
        item = prepared[sid]
        if err is not None:
            failed += 1
            if kind == "full":
                item["reasons"] = (REASON_UNSTABLE_FIT,)
                unavailable_log.setdefault(sid[1], []).append(f"{sid[0]} {REASON_UNSTABLE_FIT}")
            continue
        if kind == "full":
            item["fit"] = (np.asarray(median), np.asarray(sd))
            continue
        origin_year, origin_value = item["holdout_origin"]
        for year, actual in item["holdout"]:
            h = int(year) - origin_year
            if 1 <= h <= settings.max_horizon:
                m, s = median[h - 1], sd[h - 1]
                checks.append(Check(
                    iso3=sid[0], key=sid[1], horizon=h, z=(actual - m) / s,
                    err_model=abs(actual - m), err_naive=abs(actual - origin_value),
                ))

    # Calibration on all countries; publish test on held-out halves.
    factors = calibration_factors(checks, keys, settings)
    tests = held_out_test(checks, iso3s, keys, settings)
    indicators: dict[str, IndicatorOutcome] = {}
    for t in taxonomy:
        test = tests[t.frontend_key]
        k = {h: f.k for h, f in factors[t.frontend_key].items()}
        sds = [prepared[(iso3, t.frontend_key)]["fit"][1] for iso3 in iso3s
               if "fit" in prepared[(iso3, t.frontend_key)]]
        narrowing = narrowing_share(sds, k)
        status, failed_test = publish_decision(test, settings, narrowing)
        indicators[t.frontend_key] = IndicatorOutcome(
            key=t.frontend_key, series_code=t.series_code, status=status, failed_test=failed_test,
            hit_rate=test.hit_rate, error_vs_no_change=test.error_vs_no_change, checks=test.checks,
            k=k, factors=factors[t.frontend_key], narrowing_share=narrowing,
        )

    # Score bands and draws with each series code's frozen scorer.
    scorers: dict[str, FrozenScorer] = {}
    z_band = settings.z_band
    rules = ConfidenceRules.from_settings(settings)
    series: dict[tuple[str, str], SeriesOutcome] = {}
    for t in taxonomy:
        ind = indicators[t.frontend_key]
        for iso3 in iso3s:
            item = prepared[(iso3, t.frontend_key)]
            base = dict(iso3=iso3, key=t.frontend_key, series_code=t.series_code,
                        reasons=item["reasons"], last_year=item["last_year"],
                        last_value=item["last_value"])
            if "fit" not in item or item["reasons"]:
                status = STATUS_HELD_BACK if ind.status == STATUS_HELD_BACK else STATUS_UNAVAILABLE
                series[(iso3, t.frontend_key)] = SeriesOutcome(status=status, **base)
                continue
            if t.series_code not in scorers:
                reference = scored.loc[scored["series_code"] == t.series_code, ["value"]]
                scorers[t.series_code] = FrozenScorer(factory.for_series(t.series_code), reference)
            scorer = scorers[t.series_code]
            median, sd = item["fit"]
            steps = len(median)
            k = [ind.k[h] for h in range(1, steps + 1)]
            half = z_band * np.asarray(k) * sd
            raw_lo, raw_hi = median - half, median + half
            need = scorer.need(np.vstack([median, raw_lo, raw_hi]))
            pub = publish_orientation(need)
            value = pub[0]
            lo = np.minimum.reduce(pub)
            hi = np.maximum.reduce(pub)
            rng = rng_for(settings.seed, iso3, t.frontend_key)
            draws = rng.normal(median[-1], k[-1] * sd[-1], size=settings.draws)
            p = chances(publish_orientation(scorer.need(draws)), item["last_value"],
                        settings.material_change)
            label = outlook_label(p, settings.likely_threshold)
            confidence, reasons = assess_confidence(
                label, chance=p[CHANCE_OF_LABEL[label]] if label in CHANCE_OF_LABEL else 0.0,
                value=float(value[-1]), lo=float(lo[-1]), hi=float(hi[-1]),
                last_value=item["last_value"], history=list(zip(item["years"], item["scores"])),
                error_vs_no_change=ind.error_vs_no_change, rules=rules)
            f_years = list(range(item["last_year"] + 1, outlook_year + 1))
            scored_fields = dict(
                k=k, raw_median=median.tolist(), raw_sd=sd.tolist(),
                raw_lo=raw_lo.tolist(), raw_hi=raw_hi.tolist(), scored_years=f_years,
                scored_value=[float(v) for v in value], scored_lo=[float(v) for v in lo],
                scored_hi=[float(v) for v in hi], scored_p=p, scored_outlook=label,
                scored_confidence=confidence, scored_confidence_reasons=reasons,
            )
            if ind.status == STATUS_HELD_BACK:
                series[(iso3, t.frontend_key)] = SeriesOutcome(status=STATUS_HELD_BACK, **base,
                                                               **scored_fields)
            else:
                series[(iso3, t.frontend_key)] = SeriesOutcome(
                    status=STATUS_FORECAST, **base, **scored_fields,
                    years=f_years, value=scored_fields["scored_value"],
                    lo=scored_fields["scored_lo"], hi=scored_fields["scored_hi"],
                    p=p, outlook=label, confidence=confidence, confidence_reasons=reasons,
                )

    published = [k for k, i in indicators.items() if i.status == STATUS_FORECAST]
    came_true = confidence_backtest(
        {sid: (item["years"], item["values"], item["scores"]) for sid, item in prepared.items()},
        keys=published,
        scorers={t.frontend_key: scorers[t.series_code] for t in taxonomy if t.series_code in scorers},
        iso3s=iso3s, settings=settings, run_fits=lambda tasks: _run_fits(tasks, workers),
    )

    for key in keys:
        entries = unavailable_log.get(key)
        if entries:
            log(f"forecast unavailable {key} ({len(entries)}): " + "; ".join(entries))

    run = ForecastRun(
        run_id=run_id, settings=settings, years=years, iso3s=iso3s,
        last_observed_year=last_observed, outlook_year=outlook_year,
        series=series, indicators=indicators, came_true=came_true, fits=fits, failed_fits=failed,
        convergence_warnings=conv, seconds=time.perf_counter() - started, checks=checks,
    )
    log(f"forecast fits: {fits} ({failed} failed, {conv} convergence warnings) "
        f"in {run.seconds:.1f}s with {workers} worker(s)")
    return run


def public_record(o: SeriesOutcome) -> dict:
    """The contract section 8 record for one outcome (eleven keys, nulls where
    absent). The forecast stage validates these and the publisher writes them."""
    forecast = o.status == STATUS_FORECAST
    return {
        "status": o.status,
        "lastYear": o.last_year,
        "lastValue": o.last_value,
        "years": list(o.years) if forecast else None,
        "value": list(o.value) if forecast else None,
        "lo": list(o.lo) if forecast else None,
        "hi": list(o.hi) if forecast else None,
        "p": dict(o.p) if forecast else None,
        "outlook": o.outlook if forecast else None,
        "confidence": o.confidence if forecast else None,
        "confidenceReasons": o.confidence_reasons if forecast else None,
    }
