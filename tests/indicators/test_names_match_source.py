"""indicators.yaml names and units agree with the reviewed source text.

meta.json publishes ``name`` and ``unit_or_measure`` to readers. The reviewed
source text is in ``indicators/source_series.yaml``, which the clean stage
compares with every fetch (tests/clean/test_source_series.py).
"""
from __future__ import annotations

import re

import pytest
import yaml

from src.calculating.pillar_taxonomy import load_taxonomy
from src.clean.source_series import load_reviewed_series
from src.pipeline.utils import project_root

# Text the published unit must contain for each source unit code.
UNIT_TEXT = {
    "PERCENT": "%",
    "PER_POP_U5": "%",
    "INDEX": "Index",
    "PER_1000_POP": "per 1,000",
    "PER_100000_POP": "per 100,000 population",
    "PER_1000_LIVE_BIRTHS": "per 1,000 live births",
    "PER_100000_LIVE_BIRTHS": "per 100,000 live births",
}
# Words that say nothing about what is measured.
COMMON = {
    "a", "aged", "an", "and", "at", "by", "for", "from", "in", "index", "level", "of", "on", "or",
    "per", "percentage", "population", "prevalence", "proportion", "rate", "ratio", "share", "the",
    "to", "total", "under", "using", "who", "with", "years", "their", "have",
}


def _entries():
    cfg = yaml.safe_load((project_root() / "indicators" / "indicators.yaml").read_text())
    by_key = {i["frontend_key"]: i for p in cfg["pillars"] for s in p["subdomains"] for i in s["indicators"]}
    reviewed = load_reviewed_series()
    return [(t.frontend_key, by_key[t.frontend_key], reviewed[t.series_code])
            for t in load_taxonomy() if t.series_code in reviewed]


ENTRIES = _entries()
WITH_TEXT = [e for e in ENTRIES if "description" in e[2]]
WITH_RANGE = [e for e in ENTRIES if "range" in e[2]]


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z]+", text.lower()))


def test_every_indicator_with_an_outside_source_is_compared():
    # The five mspi keys are computed in src/calculating/mspi.py.
    assert len(ENTRIES) == 27


@pytest.mark.parametrize("key,ind,src", WITH_TEXT, ids=[e[0] for e in WITH_TEXT])
def test_name_measures_what_the_source_measures(key, ind, src):
    name, text = _words(ind["name"]), _words(src["description"])
    text |= {w.replace("anaemia", "anemia") for w in text}
    # First 5 letters, so "stunting" matches "stunted".
    assert {w[:5] for w in name - COMMON} & {w[:5] for w in text - COMMON}, f"{key}: no measured word of {ind['name']!r} is in {src['description']!r}"
    assert ("not" in name) == ("not" in text), f"{key}: one of the two texts is negated"
    for word in ("rate", "ratio"):
        assert word not in name or word in text, f"{key}: the source does not call this a {word}"


@pytest.mark.parametrize("key,ind,src", WITH_TEXT, ids=[e[0] for e in WITH_TEXT])
def test_unit_matches_the_source_unit(key, ind, src):
    unit = ind["unit_or_measure"]
    assert unit.count("(") == unit.count(")"), f"{key}: unbalanced brackets in {unit!r}"
    if src.get("units") == "CON_USD_M":
        year = re.search(r"constant (\d{4})", src["description"]).group(1)
        assert f"constant {year}" in unit and "million" in unit.lower()
    elif "units" in src:
        assert UNIT_TEXT[src["units"]] in unit, f"{key}: {unit!r} does not say {UNIT_TEXT[src['units']]!r}"
    else:
        assert key == "popdens" and "per square km" in unit


@pytest.mark.parametrize("key,ind,src", WITH_RANGE, ids=[e[0] for e in WITH_RANGE])
def test_unit_states_the_scale_of_the_values(key, ind, src):
    lo, hi = src["range"]
    assert re.search(rf"\b{lo}\s?(-|to)\s?{hi}\b", ind["unit_or_measure"]), \
        f"{key}: {ind['unit_or_measure']!r} does not state {lo} to {hi}"
