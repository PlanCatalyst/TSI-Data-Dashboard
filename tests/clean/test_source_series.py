"""Fetched series still carry the text and scale they were reviewed with."""
from __future__ import annotations

import pandas as pd
import pytest
import yaml

from src.clean.source_series import (
    SourceSeriesError,
    check_source_text,
    check_value_ranges,
    load_reviewed_series,
)
from src.pipeline.utils import project_root

REVIEWED = {
    "SN_STA_OVWGT": {
        "source": "unsdg",
        "description": "Proportion of children moderately or severely overweight (%)",
        "units": "PER_POP_U5",
    },
    "EN.POP.DNST": {
        "source": "worldbank",
        "description": "Population density (people per sq. km of land area)",
    },
    "GII_INDEX": {"source": "undp_hdr", "range": [0, 1]},
}


def _un(description="Proportion of children moderately or severely overweight (%)",
        units="PER_POP_U5", series="SN_STA_OVWGT"):
    return {"series": series, "seriesDescription": description, "attributes": {"Units": units},
            "geoAreaCode": "76", "value": "7.3"}


def _wb(text="Population density (people per sq. km of land area)"):
    return {"indicator": {"id": "EN.POP.DNST", "value": text}, "countryiso3code": "BRA", "value": 25.0}


def _values(*values, series="GII_INDEX"):
    return pd.DataFrame({"country_code": "BRA", "series_code": series, "value": list(values)})


def test_reviewed_text_and_units_pass():
    check_source_text([_un(), _un()], "unsdg", REVIEWED)
    check_source_text([_wb()], "worldbank", REVIEWED)


def test_unused_series_are_ignored():
    check_source_text([_un(), _un(description="Something else", series="SN_STA_OVWGTN")], "unsdg", REVIEWED)


def test_changed_description_fails_and_names_both_texts():
    with pytest.raises(SourceSeriesError) as err:
        check_source_text([_un(), _un(description="Prevalence of overweight, 2030 method (%)")], "unsdg", REVIEWED)
    message = str(err.value)
    assert "SN_STA_OVWGT" in message
    assert "Prevalence of overweight, 2030 method (%)" in message
    assert "Proportion of children moderately or severely overweight (%)" in message
    assert "indicators/source_series.yaml" in message


def test_changed_units_fail():
    with pytest.raises(SourceSeriesError, match="NUM_TH"):
        check_source_text([_un(units="NUM_TH")], "unsdg", REVIEWED)


def test_series_absent_from_the_fetch_fails():
    with pytest.raises(SourceSeriesError, match="SN_STA_OVWGT.*not in the fetched data"):
        check_source_text([_un(series="SN_STA_OVWGT_30")], "unsdg", REVIEWED)


def test_changed_world_bank_text_fails():
    with pytest.raises(SourceSeriesError, match="per sq. mile"):
        check_source_text([_wb("Population density (people per sq. mile)")], "worldbank", REVIEWED)


def test_values_on_the_reviewed_scale_pass():
    check_value_ranges(_values(0.003, 0.41, 0.84, None), "undp_hdr", REVIEWED)


@pytest.mark.parametrize("values", [(3.0, 41.0, 84.0), (-0.2, 0.4, 0.8), (0.003, 0.0084)])
def test_values_on_another_scale_fail(values):
    with pytest.raises(SourceSeriesError, match="GII_INDEX"):
        check_value_ranges(_values(*values), "undp_hdr", REVIEWED)


def test_a_series_with_no_values_fails():
    with pytest.raises(SourceSeriesError, match="GII_INDEX.*not in the fetched data"):
        check_value_ranges(_values(0.5, series="HDI_INDEX"), "undp_hdr", REVIEWED)


def test_every_series_the_pipeline_reads_is_reviewed():
    from src.calculating.pillar_taxonomy import SDG_ID_TO_SERIES_CODE

    cfg = yaml.safe_load((project_root() / "src/config/settings.yaml").read_text())
    by_source: dict[str, set[str]] = {}
    for code, entry in load_reviewed_series().items():
        by_source.setdefault(entry["source"], set()).add(code)
    assert by_source["unsdg"] == {SDG_ID_TO_SERIES_CODE[i["code"]] for i in cfg["unsdg"]["indicators"]}
    assert by_source["worldbank"] == {i["code"] for i in cfg["worldbank"]["indicators"]}
    for source in ("undp_hdr", "wb_wgi"):
        assert by_source[source] == {i["series_code"] for f in cfg[source]["files"] for i in f["indicators"]}
    assert by_source["ndgain"] == {"ND_GAIN_VULN"}


def test_clean_stage_stops_on_a_changed_description(monkeypatch):
    from src.clean.clean_data import CleanData

    records = [_un(description="Proportion of children wasted (%)")]
    monkeypatch.setattr("src.clean.clean_data.load_reviewed_series", lambda: REVIEWED)
    cleaner = CleanData(project_root() / "src/config/settings.yaml")
    with pytest.raises(SourceSeriesError, match="Proportion of children wasted"):
        cleaner.clean({"unsdg": records, "worldbank": [], "ndgain": []})
