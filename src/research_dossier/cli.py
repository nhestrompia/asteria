import json
from pathlib import Path
from typing import Annotated

import typer

from research_dossier.artifacts import FileArtifactStore
from research_dossier.engine import InvestigationEngine
from research_dossier.models import FeedbackJudgment, InvestigationOptions
from research_dossier.repository import SQLiteInvestigationRepository
from research_dossier.settings import Settings

app = typer.Typer(
    help="Create and review evidence-backed astronomy dossiers.", no_args_is_help=True
)


def _services() -> tuple[InvestigationEngine, SQLiteInvestigationRepository, FileArtifactStore]:
    settings = Settings()
    repository = SQLiteInvestigationRepository(settings.database_path)
    artifacts = FileArtifactStore(settings.artifact_dir)
    engine = InvestigationEngine(
        settings.fixture_dir,
        repository,
        artifacts,
        source_cache_dir=settings.data_dir / "source-cache",
    )
    return engine, repository, artifacts


@app.command()
def candidates() -> None:
    """List cached Fink anomaly candidates."""
    engine, _, _ = _services()
    for candidate in engine.loader.list_candidates():
        typer.echo(
            f"{candidate.source_id}\t{candidate.ra_deg:.6f}\t{candidate.dec_deg:.6f}\t"
            f"{candidate.observed_at.isoformat()}"
        )


@app.command()
def investigate(
    candidate_id: str,
    live: Annotated[
        bool,
        typer.Option("--live", help="Query live catalog sources when fixture evidence is absent."),
    ] = False,
    use_llm: Annotated[
        bool, typer.Option("--llm/--no-llm", help="Use the configured model for the narrative.")
    ] = False,
) -> None:
    """Run one candidate investigation synchronously."""
    engine, _, _ = _services()
    queued = engine.start(candidate_id, InvestigationOptions(offline=not live, use_llm=use_llm))
    completed = engine.execute(queued.id)
    typer.echo(json.dumps(completed.model_dump(mode="json"), indent=2))
    if completed.status.value == "failed":
        raise typer.Exit(code=1)


@app.command()
def show(investigation_id: str) -> None:
    """Print a stored investigation as JSON."""
    _, repository, _ = _services()
    try:
        investigation = repository.get(investigation_id)
    except KeyError:
        typer.echo("Investigation not found", err=True)
        raise typer.Exit(code=1) from None
    typer.echo(json.dumps(investigation.model_dump(mode="json"), indent=2))


@app.command()
def export(
    investigation_id: str,
    format: Annotated[str, typer.Option(help="markdown or json")] = "markdown",
    output: Annotated[
        Path | None, typer.Option(help="Destination path; defaults to stdout.")
    ] = None,
) -> None:
    """Export a validated dossier artifact."""
    _, repository, artifacts = _services()
    try:
        investigation = repository.get(investigation_id)
    except KeyError:
        typer.echo("Investigation not found", err=True)
        raise typer.Exit(code=1) from None
    reference = next((item for item in investigation.artifacts if item.kind == format), None)
    if reference is None:
        typer.echo(f"No validated {format} export is available", err=True)
        raise typer.Exit(code=1)
    payload = artifacts.resolve(reference).read_bytes()
    if output:
        output.write_bytes(payload)
        typer.echo(str(output))
    else:
        typer.echo(payload.decode())


@app.command()
def review(
    investigation_id: str,
    target_id: Annotated[str, typer.Option("--target")],
    judgment: Annotated[FeedbackJudgment, typer.Option("--judgment")],
    note: Annotated[str | None, typer.Option("--note")] = None,
) -> None:
    """Record an independent scientific judgment."""
    _, repository, _ = _services()
    try:
        feedback = repository.create_feedback(investigation_id, target_id, judgment, note)
    except KeyError:
        typer.echo("Investigation not found", err=True)
        raise typer.Exit(code=1) from None
    typer.echo(feedback.id)
