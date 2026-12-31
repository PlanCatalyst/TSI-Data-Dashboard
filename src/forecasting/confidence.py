"""How much a forecast label can be relied on: High, Medium or Low.

The rules are in docs/data-contract.md section 8 (``confidence``). The forecast
engine uses them for every labelled forecast, ``confidence_backtest`` uses them
to count how often each level came true, and the publisher's validation works
every level out again from the published files.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping, Optional, Sequence

HIGH, MEDIUM, LOW = "high", "medium", "low"
LEVELS = (HIGH, MEDIUM, LOW)
DIRECTION_LABELS = frozenset({"improving", "worsening"})
CHANCE_OF_LABEL = {"improving": "better", "steady": "steady", "worsening": "worse"}

LOW_CHANCE = "low_chance"
SMALL_GAIN = "small_gain"
WIDE_RANGE = "wide_range"
RECENT_JUMP = "recent_jump"


@dataclass(frozen=True)
class ConfidenceRules:
    min_chance: float
    steady_high_chance: float
    min_gain_vs_no_change: float
    max_range: float
    recent_years: int

    @classmethod
    def from_settings(cls, s) -> "ConfidenceRules":
        """From a ``ForecastSettings``."""
        return cls(s.confidence_min_chance, s.confidence_steady_high_chance, s.confidence_min_gain,
                   s.confidence_max_range, s.confidence_recent_years)

    @classmethod
    def from_meta(cls, block: Mapping) -> "ConfidenceRules":
        """From ``meta.projections.confidence``."""
        return cls(block["minChance"], block["steadyHighChance"], block["minGainVsNoChange"],
                   block["maxRange"], block["recentYears"])


def largest_recent_change(history: Sequence[tuple[int, float]], recent_years: int) -> float:
    """Largest change between two consecutive published scores in the
    ``recent_years`` years before the last one. ``history`` is ``(year, score)``
    in year order."""
    if not history:
        return 0.0
    first = history[-1][0] - recent_years
    scores = [score for year, score in history if year >= first]
    return round(max((abs(b - a) for a, b in zip(scores, scores[1:])), default=0.0), 1)


def assess_confidence(
    label: Optional[str],
    *,
    chance: float,
    value: float,
    lo: float,
    hi: float,
    last_value: float,
    history: Sequence[tuple[int, float]],
    error_vs_no_change: Optional[float],
    rules: ConfidenceRules,
) -> tuple[Optional[str], Optional[list[str]]]:
    """``(level, reasons)``; ``(None, None)`` for Uncertain or no label.

    ``chance`` is the chance of ``label``; ``value``, ``lo`` and ``hi`` are the
    published scores at the outlook year. Scores have 1 decimal, so differences
    are rounded to 1 decimal before they are compared.
    """
    steady = label == "steady"
    if not steady and label not in DIRECTION_LABELS:
        return None, None
    reasons = []
    if chance < (rules.steady_high_chance if steady else rules.min_chance):
        reasons.append(LOW_CHANCE)
    if not steady and (error_vs_no_change is None or error_vs_no_change > -rules.min_gain_vs_no_change):
        reasons.append(SMALL_GAIN)
    if round(hi - lo, 1) > rules.max_range:
        reasons.append(WIDE_RANGE)
    if not steady and largest_recent_change(history, rules.recent_years) > round(abs(value - last_value), 1):
        reasons.append(RECENT_JUMP)

    if not reasons:
        return HIGH, reasons
    if steady:
        medium = reasons == [LOW_CHANCE] and chance >= rules.min_chance
    else:
        medium = len(reasons) == 1
    return (MEDIUM if medium else LOW), reasons
