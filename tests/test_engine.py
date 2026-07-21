from pathlib import Path

from research_dossier.artifacts import FileArtifactStore
from research_dossier.engine import InvestigationEngine
from research_dossier.models import InvestigationOptions, InvestigationStatus
from research_dossier.repository import SQLiteInvestigationRepository


def test_cached_candidate_produces_a_cited_dossier(tmp_path: Path) -> None:
    repository = SQLiteInvestigationRepository(tmp_path / "dossier.sqlite3")
    engine = InvestigationEngine(
        fixture_dir=Path("data/fixtures"),
        repository=repository,
        artifact_store=FileArtifactStore(tmp_path / "artifacts"),
    )

    queued = engine.start("ZTF23demo001", InvestigationOptions(offline=True, use_llm=False))
    completed = engine.execute(queued.id)

    assert completed.status is InvestigationStatus.COMPLETE
    assert completed.dossier is not None
    assert completed.dossier.summary
    assert all(sentence.evidence_refs for sentence in completed.dossier.summary)
    assert any(evidence.related_claims for evidence in completed.evidence)
    assert repository.get(completed.id).id == completed.id
    assert {artifact.kind for artifact in completed.artifacts} == {"json", "markdown"}


def test_ambiguous_candidate_is_blocked_without_human_selection(tmp_path: Path) -> None:
    repository = SQLiteInvestigationRepository(tmp_path / "dossier.sqlite3")
    engine = InvestigationEngine(
        fixture_dir=Path("data/fixtures"),
        repository=repository,
        artifact_store=FileArtifactStore(tmp_path / "artifacts"),
    )

    queued = engine.start("ZTF23demo002", InvestigationOptions(offline=True, use_llm=False))
    completed = engine.execute(queued.id)

    assert completed.status is InvestigationStatus.BLOCKED
    assert completed.resolution is not None
    assert completed.resolution.selected_id is None
