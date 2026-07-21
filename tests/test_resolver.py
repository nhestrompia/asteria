from datetime import UTC, datetime

import pytest

from research_dossier.models import Candidate, CounterpartHypothesis, ResolutionStatus
from research_dossier.resolver import merge_hypotheses, resolve_counterparts


def candidate() -> Candidate:
    return Candidate(
        id="fink:ZTF23demo001",
        source_id="ZTF23demo001",
        ra_deg=150.0,
        dec_deg=2.0,
        observed_at=datetime(2023, 7, 12, tzinfo=UTC),
    )


def test_unique_viable_counterpart_is_selected() -> None:
    result = resolve_counterparts(
        candidate(),
        [
            CounterpartHypothesis(
                id="counterpart:near",
                identifier="Gaia DR3 1",
                catalogs=["Gaia DR3"],
                ra_deg=150.0001,
                dec_deg=2.0,
                positional_uncertainty_arcsec=0.1,
                classification="star",
            ),
            CounterpartHypothesis(
                id="counterpart:far",
                identifier="Gaia DR3 2",
                catalogs=["Gaia DR3"],
                ra_deg=150.01,
                dec_deg=2.0,
                positional_uncertainty_arcsec=0.1,
                classification="galaxy",
            ),
        ],
    )

    assert result.status is ResolutionStatus.SELECTED
    assert result.selected_id == "counterpart:near"
    assert result.matches[0].viable is True
    assert result.matches[0].separation_arcsec == pytest.approx(0.3598, abs=0.001)


def test_multiple_viable_counterparts_are_not_preselected() -> None:
    result = resolve_counterparts(
        candidate(),
        [
            CounterpartHypothesis(
                id="counterpart:a",
                identifier="A",
                catalogs=["SIMBAD"],
                ra_deg=150.0001,
                dec_deg=2.0,
            ),
            CounterpartHypothesis(
                id="counterpart:b",
                identifier="B",
                catalogs=["Gaia DR3"],
                ra_deg=149.9998,
                dec_deg=2.0,
            ),
        ],
    )

    assert result.status is ResolutionStatus.AMBIGUOUS
    assert result.selected_id is None
    assert [match.id for match in result.matches] == ["counterpart:a", "counterpart:b"]


def test_rows_from_different_catalogs_merge_into_one_hypothesis() -> None:
    merged = merge_hypotheses(
        [
            CounterpartHypothesis(
                id="counterpart:simbad",
                identifier="HD 123",
                catalogs=["SIMBAD"],
                ra_deg=150.0,
                dec_deg=2.0,
                classification="star",
                identifiers=["HD 123"],
            ),
            CounterpartHypothesis(
                id="counterpart:gaia",
                identifier="Gaia DR3 42",
                catalogs=["Gaia DR3"],
                ra_deg=150.00001,
                dec_deg=2.0,
                identifiers=["Gaia DR3 42"],
            ),
        ]
    )

    assert len(merged) == 1
    assert merged[0].identifier == "HD 123"
    assert merged[0].catalogs == ["Gaia DR3", "SIMBAD"]
    assert merged[0].classification == "star"
