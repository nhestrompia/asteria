from research_dossier.models import (
    CounterpartHypothesis,
    CounterpartResolution,
    PaperEvidence,
    ResolutionStatus,
)
from research_dossier.rules import evaluate_rules


def test_ambiguous_resolution_emits_both_counterpart_findings() -> None:
    matches = [
        CounterpartHypothesis(
            id="counterpart:a",
            identifier="A",
            catalogs=["SIMBAD"],
            ra_deg=1,
            dec_deg=2,
            viable=True,
            separation_arcsec=0.3,
        ),
        CounterpartHypothesis(
            id="counterpart:b",
            identifier="B",
            catalogs=["Gaia DR3"],
            ra_deg=1,
            dec_deg=2,
            viable=True,
            separation_arcsec=0.5,
        ),
    ]
    resolution = CounterpartResolution(status=ResolutionStatus.AMBIGUOUS, matches=matches)

    findings = evaluate_rules(resolution, papers=[], literature_query_succeeded=True)

    assert {finding.rule_id for finding in findings} >= {
        "counterpart.ambiguous",
        "counterpart.multiple_viable",
        "literature.missing",
    }


def test_conflicting_classifications_are_flagged_as_a_contradiction() -> None:
    resolution = CounterpartResolution(
        status=ResolutionStatus.SELECTED,
        selected_id="counterpart:a",
        matches=[
            CounterpartHypothesis(
                id="counterpart:a",
                identifier="A",
                catalogs=["SIMBAD", "Gaia DR3"],
                ra_deg=1,
                dec_deg=2,
                viable=True,
                separation_arcsec=0.2,
                classifications=["star", "galaxy"],
            )
        ],
    )

    findings = evaluate_rules(
        resolution,
        papers=[PaperEvidence(id="paper:ads:demo", bibcode="demo", title="Demo", year=2020)],
        literature_query_succeeded=True,
    )

    conflict = next(item for item in findings if item.rule_id == "classification.conflict")
    assert conflict.contradiction is True
