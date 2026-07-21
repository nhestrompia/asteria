from research_dossier.ids import content_id
from research_dossier.models import (
    CounterpartResolution,
    Finding,
    FindingSeverity,
    PaperEvidence,
    ResolutionStatus,
)

KNOWN_NATURES = {"star", "galaxy", "quasar", "solar_system"}


def _finding(
    rule_id: str,
    severity: FindingSeverity,
    title: str,
    explanation: str,
    evidence_refs: list[str],
    *,
    contradiction: bool = False,
) -> Finding:
    return Finding(
        id=content_id("finding", {"rule": rule_id, "refs": sorted(evidence_refs)}),
        rule_id=rule_id,
        severity=severity,
        title=title,
        explanation=explanation,
        evidence_refs=evidence_refs,
        contradiction=contradiction,
    )


def evaluate_rules(
    resolution: CounterpartResolution,
    papers: list[PaperEvidence],
    literature_query_succeeded: bool,
) -> list[Finding]:
    findings: list[Finding] = []
    viable = [item for item in resolution.matches if item.viable]
    viable_refs = [f"evidence:{item.id}" for item in viable]
    if resolution.status is ResolutionStatus.AMBIGUOUS:
        findings.append(
            _finding(
                "counterpart.ambiguous",
                FindingSeverity.BLOCKING,
                "Counterpart remains ambiguous",
                "No object-specific conclusion is permitted until a researcher "
                "selects a counterpart.",
                viable_refs,
            )
        )
    if len(viable) > 1:
        findings.append(
            _finding(
                "counterpart.multiple_viable",
                FindingSeverity.WARNING,
                "Multiple viable counterparts",
                f"{len(viable)} hypotheses fall inside their deterministic acceptance radii.",
                viable_refs,
            )
        )
    selected = next(
        (item for item in resolution.matches if item.id == resolution.selected_id), None
    )
    if selected:
        classifications = {
            value.lower()
            for value in [selected.classification, *selected.classifications]
            if value and value.lower() in KNOWN_NATURES
        }
        if not classifications:
            findings.append(
                _finding(
                    "classification.missing",
                    FindingSeverity.WARNING,
                    "Classification is missing",
                    "No usable nature classification was returned for the selected counterpart.",
                    [f"evidence:{selected.id}"],
                )
            )
        elif len(classifications) > 1:
            findings.append(
                _finding(
                    "classification.conflict",
                    FindingSeverity.WARNING,
                    "Catalog classifications conflict",
                    "The selected counterpart has mutually exclusive nature classifications.",
                    [f"evidence:{selected.id}"],
                    contradiction=True,
                )
            )
    if literature_query_succeeded and not papers:
        refs = [f"evidence:{resolution.selected_id}"] if resolution.selected_id else viable_refs
        findings.append(
            _finding(
                "literature.missing",
                FindingSeverity.INFO,
                "No relevant literature found",
                "The completed literature query returned no ranked papers.",
                refs or ["evidence:literature-query"],
            )
        )
    return findings
