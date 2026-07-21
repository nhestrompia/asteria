from datetime import UTC, datetime
from pathlib import Path

from research_dossier.artifacts import ArtifactStore
from research_dossier.fixtures import FinkFixtureLoader
from research_dossier.ids import new_id
from research_dossier.models import (
    Candidate,
    EvidenceRecord,
    Investigation,
    InvestigationOptions,
    InvestigationStatus,
    ResolutionStatus,
    StageRun,
    StageStatus,
)
from research_dossier.rendering import render_markdown
from research_dossier.repository import InvestigationRepository
from research_dossier.resolver import merge_hypotheses, resolve_counterparts
from research_dossier.rules import evaluate_rules
from research_dossier.sources import (
    AdsSource,
    ExternalSourceError,
    GaiaSource,
    SimbadSource,
    SourceCache,
)
from research_dossier.writers import (
    DeterministicResearchWriter,
    OpenAIResearchWriter,
    ResearchWriter,
    validate_dossier,
)

STAGES = [
    ("candidate", "Load candidate"),
    ("catalogs", "Collect catalog evidence"),
    ("counterpart", "Resolve counterpart"),
    ("literature", "Retrieve literature"),
    ("rules", "Evaluate deterministic rules"),
    ("narrative", "Draft cited narrative"),
    ("export", "Validate and export"),
]


class InvestigationEngine:
    def __init__(
        self,
        fixture_dir: Path,
        repository: InvestigationRepository,
        artifact_store: ArtifactStore,
        writer: ResearchWriter | None = None,
        source_cache_dir: Path | None = None,
    ) -> None:
        self.loader = FinkFixtureLoader(fixture_dir)
        self.repository = repository
        self.artifact_store = artifact_store
        self.writer = writer
        self.source_cache = SourceCache(source_cache_dir) if source_cache_dir else None

    def start(
        self,
        candidate_id: str,
        options: InvestigationOptions | None = None,
        parent_id: str | None = None,
    ) -> Investigation:
        options = options or InvestigationOptions()
        candidate, _, _, _ = self.loader.load(candidate_id)
        revision = 1
        if parent_id:
            revision = self.repository.get(parent_id).revision + 1
        investigation = Investigation(
            id=new_id("investigation"),
            candidate_id=candidate.source_id,
            parent_id=parent_id,
            revision=revision,
            status=InvestigationStatus.QUEUED,
            options=options,
            candidate=candidate,
            stages=[StageRun(id=f"stage:{name}", name=name, label=label) for name, label in STAGES],
        )
        return self.repository.save(investigation)

    def _stage(
        self,
        investigation: Investigation,
        name: str,
        status: StageStatus,
        detail: str | None = None,
    ) -> Investigation:
        now = datetime.now(UTC)
        stages = []
        for stage in investigation.stages:
            if stage.name != name:
                stages.append(stage)
                continue
            started_at = stage.started_at or (
                now if status is StageStatus.RUNNING else stage.started_at
            )
            completed_at = now if status not in {StageStatus.PENDING, StageStatus.RUNNING} else None
            stages.append(
                stage.model_copy(
                    update={
                        "status": status,
                        "detail": detail,
                        "started_at": started_at,
                        "completed_at": completed_at,
                    }
                )
            )
        updated = investigation.model_copy(update={"stages": stages, "updated_at": now})
        return self.repository.save(updated)

    def execute(self, investigation_id: str) -> Investigation:
        investigation = self.repository.get(investigation_id).model_copy(
            update={"status": InvestigationStatus.RUNNING, "updated_at": datetime.now(UTC)}
        )
        self.repository.save(investigation)
        try:
            investigation = self._stage(investigation, "candidate", StageStatus.RUNNING)
            candidate, hypotheses, papers, failures = self.loader.load(investigation.candidate_id)
            reusable_parent = (
                self.repository.get(investigation.parent_id) if investigation.parent_id else None
            )
            if reusable_parent and reusable_parent.resolution:
                hypotheses = reusable_parent.resolution.matches
            if reusable_parent and reusable_parent.papers:
                papers = reusable_parent.papers
            investigation = investigation.model_copy(
                update={"candidate": candidate, "source_failures": failures}
            )
            investigation = self._stage(
                investigation, "candidate", StageStatus.COMPLETE, "Cached Fink fixture normalized"
            )

            investigation = self._stage(investigation, "catalogs", StageStatus.RUNNING)
            raw_artifacts = (
                [item for item in reusable_parent.artifacts if item.kind.startswith("raw-")]
                if reusable_parent
                else []
            )
            query_evidence = []
            if not investigation.options.offline and not hypotheses:
                for source in (
                    SimbadSource(cache=self.source_cache),
                    GaiaSource(cache=self.source_cache),
                ):
                    try:
                        snapshot = source.fetch(candidate)
                        artifact = self.artifact_store.put_bytes(
                            snapshot.raw_content,
                            snapshot.suffix,
                            f"raw-{snapshot.source.lower()}",
                            snapshot.media_type,
                        )
                        raw_artifacts.append(artifact)
                        if isinstance(source, SimbadSource):
                            hypotheses.extend(source.hypotheses(snapshot))
                        else:
                            hypotheses.extend(source.hypotheses(snapshot))
                        query_evidence.append(
                            EvidenceRecord(
                                id=f"evidence:query:{artifact.sha256[:20]}",
                                kind="source-query",
                                source=snapshot.source,
                                title=f"{snapshot.source} cone search",
                                value={"record_count": len(snapshot.records)},
                                release=snapshot.release,
                                query=snapshot.query,
                                retrieved_at=snapshot.retrieved_at,
                                raw_artifact_hash=artifact.sha256,
                            )
                        )
                    except ExternalSourceError as exc:
                        from research_dossier.models import SourceFailure

                        failures.append(
                            SourceFailure(
                                source=exc.source,
                                stage="catalogs",
                                message=str(exc),
                                retryable=exc.retryable,
                            )
                        )
            investigation = investigation.model_copy(update={"source_failures": failures})
            catalog_status = StageStatus.PARTIAL if failures else StageStatus.COMPLETE
            investigation = self._stage(
                investigation,
                "catalogs",
                catalog_status,
                f"{len(hypotheses)} counterpart hypotheses collected",
            )

            investigation = self._stage(investigation, "counterpart", StageStatus.RUNNING)
            hypotheses = merge_hypotheses(hypotheses)
            resolution = resolve_counterparts(
                candidate,
                hypotheses,
                human_selected_id=investigation.options.selected_counterpart_id,
            )
            counterpart_status = (
                StageStatus.BLOCKED
                if resolution.status is ResolutionStatus.AMBIGUOUS
                else StageStatus.COMPLETE
            )
            investigation = investigation.model_copy(update={"resolution": resolution})
            investigation = self._stage(
                investigation,
                "counterpart",
                counterpart_status,
                f"Resolution is {resolution.status.value}",
            )

            investigation = self._stage(investigation, "literature", StageStatus.RUNNING)
            selected = next(
                (item for item in resolution.matches if item.id == resolution.selected_id), None
            )
            if not investigation.options.offline and selected and not papers:
                try:
                    ads = AdsSource(cache=self.source_cache)
                    snapshot = ads.fetch(selected.identifier)
                    artifact = self.artifact_store.put_bytes(
                        snapshot.raw_content,
                        snapshot.suffix,
                        "raw-ads",
                        snapshot.media_type,
                    )
                    raw_artifacts.append(artifact)
                    papers = ads.papers(snapshot, selected.identifier)
                    query_evidence.append(
                        EvidenceRecord(
                            id=f"evidence:query:{artifact.sha256[:20]}",
                            kind="source-query",
                            source="ADS",
                            title="ADS literature search",
                            value={"record_count": len(snapshot.records)},
                            release=snapshot.release,
                            query=snapshot.query,
                            retrieved_at=snapshot.retrieved_at,
                            raw_artifact_hash=artifact.sha256,
                        )
                    )
                except ExternalSourceError as exc:
                    from research_dossier.models import SourceFailure

                    failures.append(
                        SourceFailure(
                            source=exc.source,
                            stage="literature",
                            message=str(exc),
                            retryable=exc.retryable,
                        )
                    )
            investigation = investigation.model_copy(update={"source_failures": failures})
            literature_succeeded = not any(item.source.upper() == "ADS" for item in failures)
            literature_status = (
                StageStatus.COMPLETE if literature_succeeded else StageStatus.PARTIAL
            )
            investigation = investigation.model_copy(update={"papers": papers})
            investigation = self._stage(
                investigation,
                "literature",
                literature_status,
                f"{len(papers)} papers retained" if literature_succeeded else "ADS unavailable",
            )

            evidence = [*self._build_evidence(candidate, resolution, papers), *query_evidence]
            if literature_succeeded:
                evidence.append(
                    EvidenceRecord(
                        id="evidence:literature-query",
                        kind="source-query",
                        source="ADS" if not investigation.options.offline else "ADS fixture",
                        title="Completed literature search",
                        value={"record_count": len(papers)},
                        release="ADS metadata fixture"
                        if investigation.options.offline
                        else "ADS metadata",
                    )
                )
            investigation = self._stage(investigation, "rules", StageStatus.RUNNING)
            findings = evaluate_rules(resolution, papers, literature_succeeded)
            evidence.extend(
                EvidenceRecord(
                    id=finding.id,
                    kind="finding",
                    source="Deterministic rule engine",
                    title=finding.title,
                    value=finding.model_dump(mode="json"),
                    release="V1 rules",
                )
                for finding in findings
            )
            investigation = investigation.model_copy(
                update={"findings": findings, "evidence": evidence}
            )
            investigation = self._stage(
                investigation, "rules", StageStatus.COMPLETE, f"{len(findings)} findings"
            )

            investigation = self._stage(investigation, "narrative", StageStatus.RUNNING)
            writer = self.writer
            if writer is None:
                writer = (
                    OpenAIResearchWriter()
                    if investigation.options.use_llm
                    else DeterministicResearchWriter()
                )
            dossier = writer.generate(candidate, resolution, papers, findings, evidence)
            allowed_refs = (
                {item.id for item in evidence}
                | {item.id for item in papers}
                | {item.id for item in findings}
            )
            validate_dossier(dossier, allowed_refs, evidence)
            dangling_findings = {
                ref
                for finding in findings
                for ref in finding.evidence_refs
                if ref not in {item.id for item in evidence}
            }
            if dangling_findings:
                raise ValueError(
                    f"Unsupported finding evidence: {', '.join(sorted(dangling_findings))}"
                )
            related_claims: dict[str, list[str]] = {}
            for sentence in [
                *dossier.summary,
                *dossier.open_questions,
                *dossier.suggested_followup,
            ]:
                for ref in sentence.evidence_refs:
                    related_claims.setdefault(ref, []).append(sentence.id)
            evidence = [
                item.model_copy(
                    update={"related_claims": sorted(set(related_claims.get(item.id, [])))}
                )
                for item in evidence
            ]
            narrative_status = (
                StageStatus.PARTIAL
                if investigation.options.use_llm and dossier.generation_mode != "openai"
                else StageStatus.COMPLETE
            )
            investigation = investigation.model_copy(
                update={"dossier": dossier, "evidence": evidence}
            )
            investigation = self._stage(
                investigation, "narrative", narrative_status, dossier.generation_mode
            )

            terminal_status = InvestigationStatus.COMPLETE
            if resolution.status is ResolutionStatus.AMBIGUOUS:
                terminal_status = InvestigationStatus.BLOCKED
            elif failures or narrative_status is StageStatus.PARTIAL:
                terminal_status = InvestigationStatus.PARTIAL
            investigation = investigation.model_copy(update={"status": terminal_status})
            investigation = self._stage(investigation, "export", StageStatus.RUNNING)
            json_artifact = self.artifact_store.put_json(investigation.model_dump(mode="json"))
            markdown_artifact = self.artifact_store.put_text(render_markdown(investigation))
            investigation = investigation.model_copy(
                update={
                    "artifacts": [*raw_artifacts, json_artifact, markdown_artifact],
                    "status": terminal_status,
                    "updated_at": datetime.now(UTC),
                }
            )
            investigation = self._stage(
                investigation, "export", StageStatus.COMPLETE, "JSON and Markdown validated"
            )
            return self.repository.save(investigation)
        except Exception as exc:
            failed = investigation.model_copy(
                update={
                    "status": InvestigationStatus.FAILED,
                    "error": str(exc),
                    "updated_at": datetime.now(UTC),
                }
            )
            return self.repository.save(failed)

    @staticmethod
    def _build_evidence(candidate: Candidate, resolution, papers):  # type: ignore[no-untyped-def]
        evidence = [
            EvidenceRecord(
                id=f"evidence:{candidate.id}",
                kind="candidate",
                source="Fink fixture",
                title="Candidate coordinates and observation epoch",
                value={
                    "source_id": candidate.source_id,
                    "ra_deg": candidate.ra_deg,
                    "dec_deg": candidate.dec_deg,
                    "observed_at": candidate.observed_at.isoformat(),
                },
                release="cached fixture v1",
            )
        ]
        for match in resolution.matches:
            evidence.append(
                EvidenceRecord(
                    id=f"evidence:{match.id}",
                    kind="counterpart",
                    source=" + ".join(match.catalogs),
                    title=f"Counterpart hypothesis {match.identifier}",
                    value=match.model_dump(mode="json"),
                    normalized_value={
                        "separation_arcsec": match.separation_arcsec,
                        "acceptance_radius_arcsec": match.acceptance_radius_arcsec,
                        "viable": match.viable,
                    },
                    unit="arcsec",
                    release="SIMBAD4 / Gaia DR3 fixture",
                )
            )
        for paper in papers:
            evidence.append(
                EvidenceRecord(
                    id=paper.id,
                    kind="paper",
                    source="NASA ADS",
                    title=paper.title,
                    value=paper.model_dump(mode="json"),
                    release="ADS metadata fixture",
                )
            )
        return evidence
