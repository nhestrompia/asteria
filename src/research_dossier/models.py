from __future__ import annotations

from datetime import UTC, datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


def utc_now() -> datetime:
    return datetime.now(UTC)


class FrozenModel(BaseModel):
    model_config = ConfigDict(frozen=True)


class InvestigationStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETE = "complete"
    PARTIAL = "partial"
    BLOCKED = "blocked"
    FAILED = "failed"
    INTERRUPTED = "interrupted"


class StageStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETE = "complete"
    PARTIAL = "partial"
    BLOCKED = "blocked"
    FAILED = "failed"
    SKIPPED = "skipped"


class ResolutionStatus(StrEnum):
    SELECTED = "selected"
    AMBIGUOUS = "ambiguous"
    NONE = "none"


class FindingSeverity(StrEnum):
    INFO = "info"
    WARNING = "warning"
    BLOCKING = "blocking"


class FeedbackJudgment(StrEnum):
    SUPPORT = "support"
    REJECT = "reject"
    UNCERTAIN = "uncertain"


class Candidate(FrozenModel):
    id: str
    source_id: str
    ra_deg: float
    dec_deg: float
    observed_at: datetime
    positional_uncertainty_arcsec: float | None = None
    anomaly_score: float | None = None
    classifications: list[str] = Field(default_factory=list)
    photometry: dict[str, Any] = Field(default_factory=dict)
    metadata: dict[str, Any] = Field(default_factory=dict)


class CandidateSummary(FrozenModel):
    source_id: str
    ra_deg: float
    dec_deg: float
    observed_at: datetime
    anomaly_score: float | None = None
    fixture_name: str


class CounterpartHypothesis(FrozenModel):
    id: str
    identifier: str
    catalogs: list[str]
    ra_deg: float
    dec_deg: float
    reference_epoch: float | None = None
    pmra_mas_per_year: float | None = None
    pmdec_mas_per_year: float | None = None
    positional_uncertainty_arcsec: float | None = None
    propagated_ra_deg: float | None = None
    propagated_dec_deg: float | None = None
    separation_arcsec: float | None = None
    normalized_separation: float | None = None
    acceptance_radius_arcsec: float | None = None
    viable: bool = False
    classification: str | None = None
    classifications: list[str] = Field(default_factory=list)
    identifiers: list[str] = Field(default_factory=list)
    measurements: dict[str, Any] = Field(default_factory=dict)
    evidence_refs: list[str] = Field(default_factory=list)


class CounterpartResolution(FrozenModel):
    status: ResolutionStatus
    matches: list[CounterpartHypothesis]
    selected_id: str | None = None
    human_selected: bool = False


class PaperEvidence(FrozenModel):
    id: str
    bibcode: str
    title: str
    authors: list[str] = Field(default_factory=list)
    year: int | None = None
    abstract: str | None = None
    citation_count: int | None = None
    relevance_score: float = 0
    relevance_reasons: list[str] = Field(default_factory=list)
    evidence_refs: list[str] = Field(default_factory=list)


class EvidenceRecord(FrozenModel):
    id: str
    kind: str
    source: str
    title: str
    value: Any
    normalized_value: Any | None = None
    unit: str | None = None
    release: str | None = None
    query: str | None = None
    retrieved_at: datetime = Field(default_factory=utc_now)
    raw_artifact_hash: str | None = None
    related_claims: list[str] = Field(default_factory=list)


class SourceFailure(FrozenModel):
    source: str
    stage: str
    message: str
    retryable: bool = True
    occurred_at: datetime = Field(default_factory=utc_now)


class SourceSnapshot(FrozenModel):
    source: str
    query: str
    release: str
    retrieved_at: datetime = Field(default_factory=utc_now)
    records: list[dict[str, Any]] = Field(default_factory=list)
    raw_content: bytes
    media_type: str
    suffix: str


class Finding(FrozenModel):
    id: str
    rule_id: str
    severity: FindingSeverity
    title: str
    explanation: str
    evidence_refs: list[str]
    contradiction: bool = False


class GeneratedSentence(FrozenModel):
    id: str
    text: str
    evidence_refs: list[str] = Field(min_length=1)


class Dossier(FrozenModel):
    summary: list[GeneratedSentence]
    open_questions: list[GeneratedSentence] = Field(default_factory=list)
    suggested_followup: list[GeneratedSentence] = Field(default_factory=list)
    generation_mode: str = "deterministic"
    generation_metadata: dict[str, Any] = Field(default_factory=dict)


class StageRun(FrozenModel):
    id: str
    name: str
    label: str
    status: StageStatus = StageStatus.PENDING
    detail: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None


class ArtifactReference(FrozenModel):
    id: str
    kind: str
    media_type: str
    sha256: str
    path: str
    created_at: datetime = Field(default_factory=utc_now)


class InvestigationOptions(FrozenModel):
    offline: bool = False
    refresh: bool = False
    use_llm: bool = True
    selected_counterpart_id: str | None = None


class Investigation(FrozenModel):
    id: str
    candidate_id: str
    status: InvestigationStatus
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
    parent_id: str | None = None
    revision: int = 1
    options: InvestigationOptions = Field(default_factory=InvestigationOptions)
    candidate: Candidate | None = None
    stages: list[StageRun] = Field(default_factory=list)
    resolution: CounterpartResolution | None = None
    papers: list[PaperEvidence] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)
    evidence: list[EvidenceRecord] = Field(default_factory=list)
    source_failures: list[SourceFailure] = Field(default_factory=list)
    dossier: Dossier | None = None
    artifacts: list[ArtifactReference] = Field(default_factory=list)
    error: str | None = None


class Feedback(FrozenModel):
    id: str
    investigation_id: str
    target_id: str
    judgment: FeedbackJudgment
    note: str | None = None
    reviewer: str = "local researcher"
    created_at: datetime = Field(default_factory=utc_now)


class InvestigationPage(FrozenModel):
    items: list[Investigation]
    total: int
    page: int
    page_size: int
