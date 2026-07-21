from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from research_dossier.artifacts import FileArtifactStore
from research_dossier.engine import InvestigationEngine
from research_dossier.models import (
    CandidateSummary,
    EvidenceRecord,
    Feedback,
    FeedbackJudgment,
    Investigation,
    InvestigationOptions,
    InvestigationPage,
)
from research_dossier.repository import SQLiteInvestigationRepository
from research_dossier.settings import Settings


class StartInvestigationRequest(BaseModel):
    candidate_id: str
    options: InvestigationOptions = Field(default_factory=InvestigationOptions)


class RetryRequest(BaseModel):
    refresh: bool = False


class ResolveRequest(BaseModel):
    counterpart_id: str


class FeedbackRequest(BaseModel):
    target_id: str
    judgment: FeedbackJudgment
    note: str | None = Field(default=None, max_length=2000)


class Container:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.repository = SQLiteInvestigationRepository(settings.database_path)
        self.artifacts = FileArtifactStore(settings.artifact_dir)
        self.engine = InvestigationEngine(
            fixture_dir=settings.fixture_dir,
            repository=self.repository,
            artifact_store=self.artifacts,
            source_cache_dir=settings.data_dir / "source-cache",
        )
        self.tasks: set[asyncio.Task[object]] = set()

    def schedule(self, investigation_id: str) -> None:
        task = asyncio.create_task(asyncio.to_thread(self.engine.execute, investigation_id))
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    container = Container(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        container.repository.mark_running_interrupted()
        yield

    app = FastAPI(
        title="Research Dossier",
        version="0.1.0",
        description="Local evidence-backed astronomy investigations",
        lifespan=lifespan,
    )
    app.state.container = container
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/candidates", response_model=list[CandidateSummary])
    def candidates() -> list[CandidateSummary]:
        return container.engine.loader.list_candidates()

    @app.get("/api/investigations", response_model=InvestigationPage)
    def investigations(
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=25, ge=1, le=100),
        run_status: str | None = Query(default=None, alias="status"),
        candidate_id: str | None = None,
        search: str | None = None,
    ) -> InvestigationPage:
        return container.repository.list(
            page=page,
            page_size=page_size,
            status=run_status,
            candidate_id=candidate_id,
            search=search,
        )

    @app.post(
        "/api/investigations",
        response_model=Investigation,
        status_code=status.HTTP_202_ACCEPTED,
    )
    async def start_investigation(request: StartInvestigationRequest) -> Investigation:
        try:
            investigation = container.engine.start(request.candidate_id, request.options)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        container.schedule(investigation.id)
        return investigation

    @app.get("/api/investigations/{investigation_id}", response_model=Investigation)
    def investigation(investigation_id: str) -> Investigation:
        try:
            return container.repository.get(investigation_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc

    @app.post(
        "/api/investigations/{investigation_id}/retry",
        response_model=Investigation,
        status_code=status.HTTP_202_ACCEPTED,
    )
    async def retry(investigation_id: str, request: RetryRequest) -> Investigation:
        try:
            parent = container.repository.get(investigation_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc
        if parent.status.value not in {"failed", "interrupted"}:
            raise HTTPException(
                status_code=409,
                detail="Only failed or interrupted investigations can be retried",
            )
        options = parent.options.model_copy(update={"refresh": request.refresh})
        child = container.engine.start(parent.candidate_id, options, parent_id=parent.id)
        container.schedule(child.id)
        return child

    @app.post(
        "/api/investigations/{investigation_id}/resolve",
        response_model=Investigation,
        status_code=status.HTTP_202_ACCEPTED,
    )
    async def resolve(investigation_id: str, request: ResolveRequest) -> Investigation:
        try:
            parent = container.repository.get(investigation_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc
        match_ids = {item.id for item in parent.resolution.matches} if parent.resolution else set()
        if request.counterpart_id not in match_ids:
            raise HTTPException(
                status_code=422, detail="Counterpart is not part of this investigation"
            )
        options = parent.options.model_copy(
            update={"selected_counterpart_id": request.counterpart_id}
        )
        child = container.engine.start(parent.candidate_id, options, parent_id=parent.id)
        container.repository.create_feedback(
            parent.id,
            request.counterpart_id,
            FeedbackJudgment.SUPPORT,
            "Selected to resolve an ambiguous counterpart",
        )
        container.schedule(child.id)
        return child

    @app.post(
        "/api/investigations/{investigation_id}/feedback",
        response_model=Feedback,
        status_code=status.HTTP_201_CREATED,
    )
    def feedback(investigation_id: str, request: FeedbackRequest) -> Feedback:
        try:
            return container.repository.create_feedback(
                investigation_id,
                request.target_id,
                request.judgment,
                request.note,
            )
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.get("/api/investigations/{investigation_id}/feedback", response_model=list[Feedback])
    def feedback_history(investigation_id: str) -> list[Feedback]:
        try:
            container.repository.get(investigation_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc
        return container.repository.feedback_for(investigation_id)

    @app.get("/api/evidence/{evidence_id:path}", response_model=EvidenceRecord)
    def evidence(evidence_id: str) -> EvidenceRecord:
        try:
            return container.repository.find_evidence(evidence_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Evidence not found") from exc

    @app.get("/api/artifacts/{sha256}")
    def raw_artifact(sha256: str) -> FileResponse:
        try:
            reference = container.repository.find_artifact(sha256)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Artifact not found") from exc
        return FileResponse(
            container.artifacts.resolve(reference),
            media_type=reference.media_type,
            filename=container.artifacts.resolve(reference).name,
        )

    @app.get("/api/investigations/{investigation_id}/export")
    def export(
        investigation_id: str,
        export_format: Literal["json", "markdown"] = Query(default="markdown", alias="format"),
    ) -> FileResponse:
        try:
            item = container.repository.get(investigation_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Investigation not found") from exc
        reference = next(
            (artifact for artifact in item.artifacts if artifact.kind == export_format), None
        )
        if reference is None:
            raise HTTPException(status_code=409, detail="Validated export is not available")
        suffix = "json" if export_format == "json" else "md"
        return FileResponse(
            container.artifacts.resolve(reference),
            media_type=reference.media_type,
            filename=f"{item.candidate_id}-revision-{item.revision}.{suffix}",
        )

    web_dist = settings.web_dist_dir.resolve()
    if (web_dist / "assets").exists():
        app.mount("/assets", StaticFiles(directory=web_dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False, response_model=None)
    def web_app(path: str) -> FileResponse | dict[str, str]:
        index = web_dist / "index.html"
        requested = (web_dist / path).resolve()
        if path and requested.is_relative_to(web_dist) and requested.is_file():
            return FileResponse(requested)
        if index.is_file():
            return FileResponse(index)
        return {"message": "Research Dossier API", "docs": "/docs"}

    return app


app = create_app()
