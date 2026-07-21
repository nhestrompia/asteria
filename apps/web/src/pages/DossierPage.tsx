import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, ChevronRight, Download, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { api, type EvidenceRecord } from "../api";
import { EvidenceInspector } from "../components/EvidenceInspector";
import { StatusBadge } from "../components/StatusBadge";

const ACTIVE = new Set(["queued", "running"]);
const SECTIONS = ["summary", "candidate", "counterparts", "catalog-evidence", "literature", "findings", "feedback", "open-questions", "follow-up"];

function fmt(value?: number | null, digits = 3) { return value == null ? "—" : value.toFixed(digits); }

export function DossierPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord>();
  const [pendingResolution, setPendingResolution] = useState<string>();
  const query = useQuery({
    queryKey: ["investigation", id],
    queryFn: () => api.investigation(id),
    refetchInterval: (state) => ACTIVE.has(state.state.data?.status ?? "") ? 800 : false,
  });
  const feedbackHistory = useQuery({
    queryKey: ["feedback-history", id],
    queryFn: () => api.feedbackHistory(id),
    enabled: Boolean(id),
  });
  const resolve = useMutation({ mutationFn: (counterpartId: string) => api.resolve(id, counterpartId), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const retry = useMutation({ mutationFn: () => api.retry(id), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const feedback = useMutation({ mutationFn: ({ target, judgment }: { target: string; judgment: string }) => api.feedback(id, target, judgment), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["feedback-history", id] }) });
  const evidenceMap = useMemo(() => new Map((query.data?.evidence ?? []).map((item) => [item.id, item])), [query.data]);

  if (query.isLoading) return <main id="main-content" className="dossier-loading"><p className="eyebrow">Opening investigation</p><div className="loading-lines"><span /><span /><span /><span /></div></main>;
  if (query.isError || !query.data) return <main id="main-content" className="fatal-state"><AlertTriangle aria-hidden="true" /><h1>Investigation unavailable</h1><p>{query.error?.message ?? "This record could not be loaded."}</p><Link to="/">Return to the ledger</Link></main>;
  const item = query.data;
  const candidate = item.candidate;
  const artifacts = item.artifacts ?? [];
  const stages = item.stages ?? [];
  const sourceFailures = item.source_failures ?? [];
  const evidenceRecords = item.evidence ?? [];
  const papers = item.papers ?? [];
  const findings = item.findings ?? [];

  const openEvidence = (ref: string) => {
    const evidence = evidenceMap.get(ref);
    if (evidence) setSelectedEvidence(evidence);
  };
  const citationMarkers = (refs: string[]) => <span className="citations">{refs.map((ref, index) => { const evidence = evidenceMap.get(ref); return evidence ? <button key={ref} type="button" onClick={() => openEvidence(ref)} aria-label={`Open evidence ${evidence.title}`}>{index + 1}</button> : <span key={ref} className="citation-missing" title={`Unavailable reference: ${ref}`}>!</span>; })}</span>;

  return (
    <main id="main-content" className="dossier-page">
      <header className="dossier-header">
        <div className="dossier-header__identity"><Link to="/" className="icon-button" aria-label="Back to investigations"><ArrowLeft aria-hidden="true" /></Link><div><p className="eyebrow">Investigation · revision {item.revision}</p><h1>{item.candidate_id}</h1></div></div>
        <div className="dossier-header__actions"><StatusBadge status={item.status} />{["failed", "interrupted"].includes(item.status) && <button className="secondary-button" type="button" onClick={() => retry.mutate()}><RefreshCw aria-hidden="true" />Retry</button>}{artifacts.length > 0 && <a className="secondary-button" href={`/api/investigations/${encodeURIComponent(item.id)}/export?format=markdown`}><Download aria-hidden="true" />Export</a>}</div>
      </header>

      {ACTIVE.has(item.status) && <section className="run-progress" aria-live="polite"><div><p className="eyebrow">Pipeline active</p><h2>Gathering the evidence trail</h2></div><ol>{stages.map((stage) => <li key={stage.id} className={`stage stage--${stage.status}`}><span>{stage.status === "complete" ? <Check aria-hidden="true" /> : stage.name.slice(0, 2).toUpperCase()}</span><div><strong>{stage.label}</strong><small>{stage.detail ?? stage.status}</small></div></li>)}</ol></section>}

      {sourceFailures.length > 0 && <section className="source-failure" aria-labelledby="source-failure-heading"><AlertTriangle aria-hidden="true" /><div><h2 id="source-failure-heading">Source coverage is incomplete</h2>{sourceFailures.map((failure) => <p key={`${failure.source}-${failure.stage}`}><strong>{failure.source}</strong> — {failure.message}</p>)}</div></section>}

      {item.dossier && candidate && <div className="workbench-layout">
        <nav className="dossier-outline" aria-label="Dossier sections"><p className="eyebrow">Contents</p>{SECTIONS.map((section, index) => <a key={section} href={`#${section}`}><span>{String(index + 1).padStart(2, "0")}</span>{section.replace("-", " ")}</a>)}</nav>

        <article className="dossier-document">
          <section id="summary" className="document-section document-section--lead"><p className="eyebrow">01 · Evidence-backed brief</p><h2>Summary</h2>{item.dossier.summary.map((sentence) => <p id={sentence.id} className="claim" key={sentence.id}>{sentence.text}{citationMarkers(sentence.evidence_refs)}</p>)}</section>

          <section id="candidate" className="document-section"><p className="section-number">02</p><h2>Candidate</h2><dl className="measurement-grid"><div><dt>Right ascension</dt><dd>{candidate.ra_deg.toFixed(6)}°</dd></div><div><dt>Declination</dt><dd>{candidate.dec_deg.toFixed(6)}°</dd></div><div><dt>Observed</dt><dd>{new Date(candidate.observed_at).toLocaleString()}</dd></div><div><dt>Anomaly score</dt><dd>{fmt(candidate.anomaly_score)}</dd></div></dl></section>

          <section id="counterparts" className="document-section"><p className="section-number">03</p><div className="section-title-row"><h2>Counterparts</h2>{item.resolution && <span className="resolution-label">{item.resolution.status}</span>}</div>
            {item.resolution?.status === "ambiguous" && <div className="ambiguity-note"><AlertTriangle aria-hidden="true" /><div><strong>Human resolution required</strong><p>Object-specific conclusions are paused. Compare the viable hypotheses before selecting one.</p></div></div>}
            {item.resolution?.matches.length === 0 && <p className="document-empty">No viable catalog counterpart was found in the acquisition radius.</p>}
            {(item.resolution?.matches.length ?? 0) > 0 && <div className="table-scroll"><table className="data-table counterpart-table"><thead><tr><th>Identifier</th><th>Catalog</th><th>Separation</th><th>Acceptance</th><th>Nature</th><th>Assessment</th></tr></thead><tbody>{item.resolution?.matches.map((match) => <tr key={match.id} className={match.id === item.resolution?.selected_id ? "is-selected" : ""}><td><strong>{match.identifier}</strong><small>{match.viable ? "Viable hypothesis" : "Outside threshold"}</small></td><td>{match.catalogs.join(" + ")}</td><td className="numeric">{fmt(match.separation_arcsec)}″</td><td className="numeric">{fmt(match.acceptance_radius_arcsec)}″</td><td>{match.classification ?? "Unknown"}</td><td><div className="assessment-actions"><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "support" })}>Support</button><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "reject" })}>Reject</button><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "uncertain" })}>Uncertain</button></div>{item.resolution?.status === "ambiguous" && match.viable && (pendingResolution === match.id ? <div className="inline-confirm"><span>Create a new revision with this match?</span><button type="button" onClick={() => resolve.mutate(match.id)}>Confirm selection</button><button type="button" onClick={() => setPendingResolution(undefined)}>Cancel</button></div> : <button className="select-match" type="button" onClick={() => setPendingResolution(match.id)}>Select counterpart<ChevronRight aria-hidden="true" /></button>)}</td></tr>)}</tbody></table></div>}
          </section>

          <section id="catalog-evidence" className="document-section"><p className="section-number">04</p><h2>Catalog evidence</h2><div className="evidence-register">{evidenceRecords.filter((record) => !["paper", "finding"].includes(record.kind)).map((record) => <button key={record.id} type="button" onClick={() => setSelectedEvidence(record)}><span><strong>{record.title}</strong><small>{record.source} · {record.release ?? "release not supplied"}</small></span><ChevronRight aria-hidden="true" /></button>)}</div></section>

          <section id="literature" className="document-section"><p className="section-number">05</p><h2>Literature</h2>{papers.length === 0 ? <p className="document-empty">No ranked paper evidence is available for this investigation.</p> : <ol className="paper-list">{papers.map((paper) => <li key={paper.id}><button type="button" onClick={() => openEvidence(paper.id)}><span className="paper-year">{paper.year ?? "—"}</span><span><strong>{paper.title}</strong><small>{(paper.authors ?? []).join(", ")} · ADS {paper.bibcode}</small><em>{(paper.relevance_reasons ?? []).join(" · ")}</em></span></button></li>)}</ol>}</section>

          <section id="findings" className="document-section"><p className="section-number">06</p><h2>Deterministic findings</h2>{findings.length === 0 ? <p className="document-empty">No V1 rule produced a finding.</p> : <div className="findings-list">{findings.map((finding) => <article key={finding.id} className={`finding finding--${finding.severity}`}><div><span className="finding__severity">{finding.severity}</span>{finding.contradiction && <span className="finding__contradiction">Contradiction</span>}</div><h3>{finding.title}</h3><p>{finding.explanation}{citationMarkers([finding.id, ...finding.evidence_refs])}</p><div className="assessment-actions"><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "support" })}>Support</button><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "reject" })}>Reject</button><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "uncertain" })}>Uncertain</button></div></article>)}</div>}</section>

          <section id="feedback" className="document-section"><p className="section-number">07</p><h2>Feedback history</h2>{feedbackHistory.data?.length ? <ol className="feedback-history">{feedbackHistory.data.map((entry) => <li key={entry.id}><strong>{entry.judgment}</strong><span>{entry.target_id}</span><time dateTime={entry.created_at}>{entry.created_at ? new Date(entry.created_at).toLocaleString() : "Time unavailable"}</time>{entry.note && <p>{entry.note}</p>}</li>)}</ol> : <p className="document-empty">No local judgments have been recorded for this revision.</p>}</section>
          <section id="open-questions" className="document-section"><p className="section-number">08</p><h2>Open questions</h2><ul className="prose-list">{(item.dossier.open_questions ?? []).map((question) => <li id={question.id} key={question.id}>{question.text}{citationMarkers(question.evidence_refs)}</li>)}</ul></section>
          <section id="follow-up" className="document-section"><p className="section-number">09</p><h2>Suggested follow-up</h2><ul className="prose-list">{(item.dossier.suggested_followup ?? []).map((suggestion) => <li id={suggestion.id} key={suggestion.id}>{suggestion.text}{citationMarkers(suggestion.evidence_refs)}</li>)}</ul></section>
        </article>

        <EvidenceInspector evidence={selectedEvidence} onClose={() => setSelectedEvidence(undefined)} />
      </div>}
    </main>
  );
}
