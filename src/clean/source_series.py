"""Stop the run when a fetched series is not the one that was reviewed.

Indicator names and units in ``indicators/indicators.yaml`` are written by
hand. ``indicators/source_series.yaml`` keeps the source's own description and
unit for every series the pipeline reads, as they were when the name and unit
were written. The clean stage compares each fetch with that file:

- UN SDG and World Bank rows carry a description (and a unit), compared
  exactly.
- The ND-GAIN, UNDP and WGI files carry none, so their values are compared
  with the reviewed scale.

A difference raises ``SourceSeriesError`` before anything is scored, so the
previous published snapshot stays live until the texts are reviewed.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Any, Iterable, Mapping

import pandas as pd
import yaml

from src.pipeline.utils import project_root

REVIEWED_FILE = "indicators/source_series.yaml"
Reviewed = Mapping[str, Mapping[str, Any]]


class SourceSeriesError(ValueError):
    """A fetched series differs from its entry in source_series.yaml."""


@lru_cache(maxsize=1)
def load_reviewed_series() -> dict[str, dict]:
    path = project_root() / REVIEWED_FILE
    return yaml.safe_load(path.read_text(encoding="utf-8"))["series"]


def _raise_if(problems: list[str]) -> None:
    if problems:
        raise SourceSeriesError(
            "; ".join(problems)
            + f". Compare each one with its name and unit in indicators/indicators.yaml, then update {REVIEWED_FILE}"
        )


def _text_of(record: Mapping[str, Any], source: str) -> tuple[str, str, str]:
    """``(series code, description, units)`` of one raw record."""
    if source == "unsdg":
        units = (record.get("attributes") or {}).get("Units") or ""
        return str(record.get("series")), str(record.get("seriesDescription") or ""), str(units)
    indicator = record.get("indicator") or {}
    return str(indicator.get("id")), str(indicator.get("value") or ""), str(record.get("unit") or "")


def check_source_text(records: Iterable[Mapping[str, Any]], source: str, reviewed: Reviewed) -> None:
    """Compare the description and unit on every raw record of ``source``."""
    expected = {code: e for code, e in reviewed.items() if e["source"] == source}
    found: dict[str, set[tuple[str, str]]] = {}
    for record in records:
        code, description, units = _text_of(record, source)
        if code in expected:
            found.setdefault(code, set()).add((description, units))

    problems = []
    for code, entry in expected.items():
        if code not in found:
            problems.append(f"{code} is not in the fetched data")
            continue
        for description, units in sorted(found[code]):
            if description != entry["description"]:
                problems.append(f"{code} is described as {description!r}, reviewed as {entry['description']!r}")
            if units != entry.get("units", ""):
                problems.append(f"{code} has units {units!r}, reviewed as {entry.get('units', '')!r}")
    _raise_if(problems)


def check_value_ranges(cleaned: pd.DataFrame, source: str, reviewed: Reviewed) -> None:
    """Compare the cleaned values of ``source`` with each series' scale.

    Values must lie inside the reviewed range, and the largest must be in its
    upper half: a 0 to 100 series sent as 0 to 1 stays inside the range.
    """
    problems = []
    for code, entry in reviewed.items():
        if entry["source"] != source:
            continue
        lo, hi = entry["range"]
        values = pd.to_numeric(cleaned.loc[cleaned["series_code"] == code, "value"], errors="coerce").dropna()
        if values.empty:
            problems.append(f"{code} is not in the fetched data")
        elif values.min() < lo or values.max() > hi or values.max() <= (lo + hi) / 2:
            problems.append(f"{code} has values from {values.min():g} to {values.max():g}, "
                            f"reviewed as a scale from {lo} to {hi}")
    _raise_if(problems)
