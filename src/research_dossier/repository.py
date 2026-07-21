from __future__ import annotations

import builtins
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Integer,
    String,
    create_engine,
    delete,
    event,
    func,
    select,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from research_dossier.ids import new_id
from research_dossier.models import (
    ArtifactReference,
    EvidenceRecord,
    Feedback,
    FeedbackJudgment,
    Investigation,
    InvestigationPage,
    InvestigationStatus,
)


class Base(DeclarativeBase):
    pass


class InvestigationRow(Base):
    __tablename__ = "investigations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    candidate_id: Mapped[str] = mapped_column(String(160), index=True)
    parent_id: Mapped[str | None] = mapped_column(ForeignKey("investigations.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(24), index=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    payload: Mapped[dict[str, object]] = mapped_column(JSON)


class FeedbackRow(Base):
    __tablename__ = "feedback"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(ForeignKey("investigations.id"), index=True)
    target_id: Mapped[str] = mapped_column(String(160), index=True)
    judgment: Mapped[str] = mapped_column(String(24))
    note: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    reviewer: Mapped[str] = mapped_column(String(160))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class StageRow(Base):
    __tablename__ = "stage_runs"

    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(ForeignKey("investigations.id"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(24), index=True)
    payload: Mapped[dict[str, object]] = mapped_column(JSON)


class ArtifactRow(Base):
    __tablename__ = "artifact_refs"

    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(ForeignKey("investigations.id"), index=True)
    kind: Mapped[str] = mapped_column(String(80), index=True)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    payload: Mapped[dict[str, object]] = mapped_column(JSON)


class SourceQueryRow(Base):
    __tablename__ = "source_queries"

    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(ForeignKey("investigations.id"), index=True)
    source: Mapped[str] = mapped_column(String(80), index=True)
    query: Mapped[str] = mapped_column(String(8000))
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    payload: Mapped[dict[str, object]] = mapped_column(JSON)


class EventRow(Base):
    __tablename__ = "events"

    id: Mapped[str] = mapped_column(String(160), primary_key=True)
    investigation_id: Mapped[str] = mapped_column(ForeignKey("investigations.id"), index=True)
    event_type: Mapped[str] = mapped_column(String(80), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    payload: Mapped[dict[str, object]] = mapped_column(JSON)


class InvestigationRepository(Protocol):
    def save(self, investigation: Investigation) -> Investigation: ...

    def get(self, investigation_id: str) -> Investigation: ...


class SQLiteInvestigationRepository:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.engine = create_engine(f"sqlite:///{path}", connect_args={"timeout": 5})

        @event.listens_for(self.engine, "connect")
        def configure_sqlite(dbapi_connection: object, _connection_record: object) -> None:
            cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(self.engine)

    def save(self, investigation: Investigation) -> Investigation:
        payload = investigation.model_dump(mode="json")
        with Session(self.engine) as session:
            row = session.get(InvestigationRow, investigation.id)
            previous_status = row.status if row is not None else None
            if row is None:
                row = InvestigationRow(
                    id=investigation.id,
                    candidate_id=investigation.candidate_id,
                    parent_id=investigation.parent_id,
                    status=investigation.status.value,
                    revision=investigation.revision,
                    created_at=investigation.created_at,
                    updated_at=investigation.updated_at,
                    payload=payload,
                )
                session.add(row)
            else:
                row.status = investigation.status.value
                row.updated_at = investigation.updated_at
                row.payload = payload
            session.execute(delete(StageRow).where(StageRow.investigation_id == investigation.id))
            session.execute(
                delete(ArtifactRow).where(ArtifactRow.investigation_id == investigation.id)
            )
            session.execute(
                delete(SourceQueryRow).where(SourceQueryRow.investigation_id == investigation.id)
            )
            session.add_all(
                [
                    StageRow(
                        id=f"{investigation.id}:{stage.name}",
                        investigation_id=investigation.id,
                        name=stage.name,
                        status=stage.status.value,
                        payload=stage.model_dump(mode="json"),
                    )
                    for stage in investigation.stages
                ]
            )
            session.add_all(
                [
                    ArtifactRow(
                        id=f"{investigation.id}:{artifact.id}",
                        investigation_id=investigation.id,
                        kind=artifact.kind,
                        sha256=artifact.sha256,
                        payload=artifact.model_dump(mode="json"),
                    )
                    for artifact in investigation.artifacts
                ]
            )
            session.add_all(
                [
                    SourceQueryRow(
                        id=f"{investigation.id}:{evidence.id}",
                        investigation_id=investigation.id,
                        source=evidence.source,
                        query=evidence.query or "",
                        retrieved_at=evidence.retrieved_at,
                        payload=evidence.model_dump(mode="json"),
                    )
                    for evidence in investigation.evidence
                    if evidence.kind == "source-query" and evidence.query
                ]
            )
            if previous_status != investigation.status.value:
                session.add(
                    EventRow(
                        id=new_id("event"),
                        investigation_id=investigation.id,
                        event_type="status.changed",
                        created_at=investigation.updated_at,
                        payload={"from": previous_status, "to": investigation.status.value},
                    )
                )
            session.commit()
        return investigation

    def get(self, investigation_id: str) -> Investigation:
        with Session(self.engine) as session:
            row = session.get(InvestigationRow, investigation_id)
            if row is None:
                raise KeyError(investigation_id)
            return Investigation.model_validate(row.payload)

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        status: str | None = None,
        candidate_id: str | None = None,
        search: str | None = None,
    ) -> InvestigationPage:
        statement = select(InvestigationRow)
        count_statement = select(func.count()).select_from(InvestigationRow)
        if status:
            statement = statement.where(InvestigationRow.status == status)
            count_statement = count_statement.where(InvestigationRow.status == status)
        if candidate_id:
            statement = statement.where(InvestigationRow.candidate_id == candidate_id)
            count_statement = count_statement.where(InvestigationRow.candidate_id == candidate_id)
        if search:
            term = f"%{search}%"
            statement = statement.where(InvestigationRow.candidate_id.ilike(term))
            count_statement = count_statement.where(InvestigationRow.candidate_id.ilike(term))
        statement = statement.order_by(InvestigationRow.created_at.desc())
        statement = statement.offset((page - 1) * page_size).limit(page_size)
        with Session(self.engine) as session:
            rows = session.scalars(statement).all()
            total = int(session.scalar(count_statement) or 0)
        return InvestigationPage(
            items=[Investigation.model_validate(row.payload) for row in rows],
            total=total,
            page=page,
            page_size=page_size,
        )

    def add_feedback(self, feedback: Feedback) -> Feedback:
        with Session(self.engine) as session:
            session.add(
                FeedbackRow(
                    id=feedback.id,
                    investigation_id=feedback.investigation_id,
                    target_id=feedback.target_id,
                    judgment=feedback.judgment.value,
                    note=feedback.note,
                    reviewer=feedback.reviewer,
                    created_at=feedback.created_at,
                )
            )
            session.commit()
        return feedback

    def create_feedback(
        self,
        investigation_id: str,
        target_id: str,
        judgment: FeedbackJudgment,
        note: str | None,
    ) -> Feedback:
        investigation = self.get(investigation_id)
        allowed_targets = (
            (
                {item.id for item in investigation.resolution.matches}
                if investigation.resolution
                else set()
            )
            | {item.id for item in investigation.findings}
            | {item.id for item in investigation.papers}
        )
        if target_id not in allowed_targets:
            raise ValueError(f"Unknown feedback target {target_id}")
        return self.add_feedback(
            Feedback(
                id=new_id("feedback"),
                investigation_id=investigation_id,
                target_id=target_id,
                judgment=judgment,
                note=note,
            )
        )

    def feedback_for(self, investigation_id: str) -> builtins.list[Feedback]:
        with Session(self.engine) as session:
            rows = session.scalars(
                select(FeedbackRow)
                .where(FeedbackRow.investigation_id == investigation_id)
                .order_by(FeedbackRow.created_at.desc())
            ).all()
        return [
            Feedback(
                id=row.id,
                investigation_id=row.investigation_id,
                target_id=row.target_id,
                judgment=FeedbackJudgment(row.judgment),
                note=row.note,
                reviewer=row.reviewer,
                created_at=row.created_at.replace(tzinfo=UTC)
                if row.created_at.tzinfo is None
                else row.created_at,
            )
            for row in rows
        ]

    def mark_running_interrupted(self) -> int:
        changed = 0
        with Session(self.engine) as session:
            rows = session.scalars(
                select(InvestigationRow).where(
                    InvestigationRow.status == InvestigationStatus.RUNNING.value
                )
            ).all()
            for row in rows:
                investigation = Investigation.model_validate(row.payload).model_copy(
                    update={
                        "status": InvestigationStatus.INTERRUPTED,
                        "updated_at": datetime.now(UTC),
                    }
                )
                row.status = InvestigationStatus.INTERRUPTED.value
                row.updated_at = investigation.updated_at
                row.payload = investigation.model_dump(mode="json")
                changed += 1
            session.commit()
        return changed

    def find_evidence(self, evidence_id: str) -> EvidenceRecord:
        page = self.list(page=1, page_size=10_000)
        for investigation in page.items:
            for evidence in investigation.evidence:
                if evidence.id == evidence_id:
                    return evidence
        raise KeyError(evidence_id)

    def find_artifact(self, sha256: str) -> ArtifactReference:
        page = self.list(page=1, page_size=10_000)
        for investigation in page.items:
            for artifact in investigation.artifacts:
                if artifact.sha256 == sha256:
                    return artifact
        raise KeyError(sha256)
