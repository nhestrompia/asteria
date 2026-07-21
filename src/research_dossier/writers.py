import json
import math
import os
import re
from typing import Protocol

from research_dossier.ids import content_id
from research_dossier.models import (
    Candidate,
    CounterpartResolution,
    Dossier,
    EvidenceRecord,
    Finding,
    GeneratedSentence,
    PaperEvidence,
    ResolutionStatus,
)


class ResearchWriter(Protocol):
    def generate(
        self,
        candidate: Candidate,
        resolution: CounterpartResolution,
        papers: list[PaperEvidence],
        findings: list[Finding],
        evidence: list[EvidenceRecord],
    ) -> Dossier: ...


def _sentence(text: str, refs: list[str]) -> GeneratedSentence:
    return GeneratedSentence(
        id=content_id("claim", {"text": text, "refs": refs}), text=text, evidence_refs=refs
    )


class DeterministicResearchWriter:
    def generate(
        self,
        candidate: Candidate,
        resolution: CounterpartResolution,
        papers: list[PaperEvidence],
        findings: list[Finding],
        evidence: list[EvidenceRecord],
    ) -> Dossier:
        candidate_ref = f"evidence:{candidate.id}"
        summary = [
            _sentence(
                f"{candidate.source_id} is a cached Fink anomaly at right ascension "
                f"{candidate.ra_deg:.6f}° and declination {candidate.dec_deg:.6f}°.",
                [candidate_ref],
            )
        ]
        selected = next(
            (item for item in resolution.matches if item.id == resolution.selected_id), None
        )
        if resolution.status is ResolutionStatus.AMBIGUOUS:
            refs = [f"evidence:{item.id}" for item in resolution.matches if item.viable]
            summary.append(
                _sentence("The counterpart remains ambiguous and requires human resolution.", refs)
            )
        elif selected:
            summary.append(
                _sentence(
                    f"{selected.identifier} is the only viable counterpart after "
                    "deterministic positional matching.",
                    [f"evidence:{selected.id}"],
                )
            )
        else:
            summary.append(_sentence("No viable catalog counterpart was found.", [candidate_ref]))
        if papers:
            paper_count = len(papers)
            suffix = "s" if paper_count != 1 else ""
            summary.append(
                _sentence(
                    f"The literature search retained {paper_count} relevant paper{suffix}.",
                    [item.id for item in papers],
                )
            )
        for finding in findings:
            summary.append(_sentence(finding.explanation, [finding.id, *finding.evidence_refs]))
        question_refs = [finding.id for finding in findings] or [candidate_ref]
        open_questions = [
            _sentence(
                "Which additional observation would most efficiently reduce the "
                "remaining uncertainty?",
                question_refs,
            )
        ]
        followup = [
            _sentence(
                "Review the ranked counterparts and source measurements before "
                "scheduling follow-up observations.",
                question_refs,
            )
        ]
        return Dossier(summary=summary, open_questions=open_questions, suggested_followup=followup)


class OpenAIResearchWriter:
    def __init__(self, fallback: ResearchWriter | None = None) -> None:
        self.fallback = fallback or DeterministicResearchWriter()
        self.model = os.getenv("DOSSIER_OPENAI_MODEL", "gpt-5.6-terra")

    def generate(
        self,
        candidate: Candidate,
        resolution: CounterpartResolution,
        papers: list[PaperEvidence],
        findings: list[Finding],
        evidence: list[EvidenceRecord],
    ) -> Dossier:
        if not os.getenv("OPENAI_API_KEY"):
            return self.fallback.generate(candidate, resolution, papers, findings, evidence)
        from openai import OpenAI

        allowed = (
            {item.id for item in evidence}
            | {item.id for item in findings}
            | {item.id for item in papers}
        )
        payload = {
            "candidate": candidate.model_dump(mode="json"),
            "resolution": resolution.model_dump(mode="json"),
            "papers": [item.model_dump(mode="json") for item in papers],
            "findings": [item.model_dump(mode="json") for item in findings],
            "evidence": [item.model_dump(mode="json") for item in evidence],
        }
        schema = Dossier.model_json_schema()
        client = OpenAI()
        for attempt in range(2):
            response = client.responses.create(
                model=self.model,
                reasoning={"effort": "low"},
                input=[
                    {
                        "role": "system",
                        "content": (
                            "Explain only the supplied evidence. Never choose a counterpart, "
                            "alter a finding, or invent a measurement. Every sentence requires "
                            "existing evidence_refs."
                        ),
                    },
                    {"role": "user", "content": json.dumps(payload)},
                ],
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "dossier",
                        "strict": True,
                        "schema": schema,
                    }
                },
            )
            try:
                dossier = Dossier.model_validate_json(response.output_text).model_copy(
                    update={
                        "generation_mode": "openai",
                        "generation_metadata": {
                            "model": response.model,
                            "response_id": response.id,
                            "attempt": attempt + 1,
                        },
                    }
                )
                validate_dossier(dossier, allowed, evidence)
                return dossier
            except (ValueError, json.JSONDecodeError):
                continue
        fallback = self.fallback.generate(candidate, resolution, papers, findings, evidence)
        return fallback.model_copy(
            update={"generation_metadata": {"fallback_reason": "validation_failed"}}
        )


def validate_dossier(
    dossier: Dossier, allowed_refs: set[str], evidence: list[EvidenceRecord]
) -> None:
    numeric_evidence: list[float] = []

    def collect_numbers(value: object) -> None:
        if isinstance(value, bool):
            return
        if isinstance(value, int | float):
            numeric_evidence.append(float(value))
        elif isinstance(value, dict):
            for child in value.values():
                collect_numbers(child)
        elif isinstance(value, list):
            for child in value:
                collect_numbers(child)

    collect_numbers([item.model_dump(mode="json") for item in evidence])
    for sentence in [*dossier.summary, *dossier.open_questions, *dossier.suggested_followup]:
        if not sentence.evidence_refs or any(
            ref not in allowed_refs for ref in sentence.evidence_refs
        ):
            raise ValueError(f"Unsupported evidence reference in {sentence.id}")
        measurement_pattern = (
            r"(?<![A-Za-z0-9])[-+]?(?:\d+\.\d+|\d+(?=\s?"
            r"(?:°|arcsec|mas|mag|yr|years?|days?|%)))"
        )
        for number in re.findall(measurement_pattern, sentence.text):
            claim = float(number)
            supported = any(
                math.isclose(claim, value, rel_tol=1e-6, abs_tol=1e-9) for value in numeric_evidence
            )
            if not supported:
                raise ValueError(f"Unsupported numeric claim {number}")
