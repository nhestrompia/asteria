import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from research_dossier.models import (
    Candidate,
    CandidateSummary,
    CounterpartHypothesis,
    PaperEvidence,
    SourceFailure,
)


class FixtureNotFoundError(ValueError):
    pass


class FinkFixtureLoader:
    def __init__(self, fixture_dir: Path) -> None:
        self.fixture_dir = fixture_dir

    def _files(self) -> list[Path]:
        return sorted(self.fixture_dir.glob("*.json"))

    def _read(self, path: Path) -> dict[str, Any]:
        value = json.loads(path.read_text())
        if not isinstance(value, dict):
            raise ValueError(f"Fixture {path.name} must contain a JSON object")
        return value

    def list_candidates(self) -> list[CandidateSummary]:
        result: list[CandidateSummary] = []
        for path in self._files():
            data = self._read(path)
            candidate = self._candidate_from_data(data)
            result.append(
                CandidateSummary(
                    source_id=candidate.source_id,
                    ra_deg=candidate.ra_deg,
                    dec_deg=candidate.dec_deg,
                    observed_at=candidate.observed_at,
                    anomaly_score=candidate.anomaly_score,
                    fixture_name=path.name,
                )
            )
        return result

    def load(
        self, candidate_id: str
    ) -> tuple[Candidate, list[CounterpartHypothesis], list[PaperEvidence], list[SourceFailure]]:
        for path in self._files():
            data = self._read(path)
            candidate = self._candidate_from_data(data)
            if candidate.source_id != candidate_id and candidate.id != candidate_id:
                continue
            counterparts = [
                CounterpartHypothesis.model_validate(item) for item in data.get("counterparts", [])
            ]
            papers = [PaperEvidence.model_validate(item) for item in data.get("papers", [])]
            failures = [
                SourceFailure.model_validate(item) for item in data.get("source_failures", [])
            ]
            return candidate, counterparts, papers, failures
        raise FixtureNotFoundError(f"No cached Fink candidate named {candidate_id!r}")

    @staticmethod
    def _candidate_from_data(data: dict[str, Any]) -> Candidate:
        raw = data.get("candidate", data)
        source_id = raw.get("source_id") or raw.get("objectId") or raw.get("i:objectId")
        if not source_id:
            raise ValueError("Fixture is missing a Fink object identifier")
        observed_raw = raw.get("observed_at")
        if not observed_raw and raw.get("jd") is not None:
            from astropy.time import Time

            observed_raw = Time(float(raw["jd"]), format="jd").to_datetime(timezone=UTC).isoformat()
        if not observed_raw:
            raise ValueError(f"Candidate {source_id} is missing an observation epoch")
        observed_at = datetime.fromisoformat(str(observed_raw).replace("Z", "+00:00"))
        if observed_at.tzinfo is None:
            observed_at = observed_at.replace(tzinfo=UTC)
        return Candidate(
            id=f"fink:{source_id}",
            source_id=str(source_id),
            ra_deg=float(raw.get("ra_deg", raw.get("ra"))),
            dec_deg=float(raw.get("dec_deg", raw.get("dec"))),
            observed_at=observed_at,
            positional_uncertainty_arcsec=raw.get("positional_uncertainty_arcsec"),
            anomaly_score=raw.get("anomaly_score"),
            classifications=list(raw.get("classifications", [])),
            photometry=dict(raw.get("photometry", {})),
            metadata=dict(raw.get("metadata", {})),
        )
