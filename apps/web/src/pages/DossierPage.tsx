import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Download, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { api, type EvidenceRecord } from "../api";
import { CounterpartField } from "../components/CounterpartField";
import { EvidenceInspector } from "../components/EvidenceInspector";
import { LightCurve } from "../components/LightCurve";

const ACTIVE = new Set(["queued", "running"]);

function fmt(value?: number | null, digits = 2) { return value == null ? "—" : value.toFixed(digits); }
function utc(value?: string) { return value ? new Date(value).toISOString().replace("T", " ").slice(0, 19) : "time unavailable"; }
function verdict(status: string) { return status === "complete" ? "Supported" : status === "failed" ? "Contradicted" : "Unresolved"; }

export function DossierPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord>();
  const [pendingResolution, setPendingResolution] = useState<string>();
  const [evidenceSearch, setEvidenceSearch] = useState("");
  const query = useQuery({
    queryKey: ["investigation", id],
    queryFn: () => api.investigation(id),
    refetchInterval: (state) => ACTIVE.has(state.state.data?.status ?? "") ? 800 : false,
  });
  const feedbackHistory = useQuery({ queryKey: ["feedback-history", id], queryFn: () => api.feedbackHistory(id), enabled: Boolean(id) });
  const resolve = useMutation({ mutationFn: (counterpartId: string) => api.resolve(id, counterpartId), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const retry = useMutation({ mutationFn: () => api.retry(id), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const feedback = useMutation({ mutationFn: ({ target, judgment }: { target: string; judgment: string }) => api.feedback(id, target, judgment), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["feedback-history", id] }) });
  const evidenceMap = useMemo(() => new Map((query.data?.evidence ?? []).map((item) => [item.id, item])), [query.data]);
  const evidenceNumbers = useMemo(() => new Map((query.data?.evidence ?? []).map((item, index) => [item.id, index + 1])), [query.data]);

  if (query.isLoading) return <main id="main-content" className="asteria-page terminal-loading-page"><p>OPENING INVESTIGATION</p><span>Reading immutable evidence record…</span></main>;
  if (query.isError || !query.data) return <main id="main-content" className="asteria-page fatal-state"><AlertTriangle aria-hidden="true" /><h1>Investigation unavailable</h1><p>{query.error?.message ?? "This record could not be loaded."}</p><Link to="/">Return to general findings</Link></main>;

  const item = query.data;
  const candidate = item.candidate;
  const artifacts = item.artifacts ?? [];
  const stages = item.stages ?? [];
  const sourceFailures = item.source_failures ?? [];
  const evidenceRecords = item.evidence ?? [];
  const visibleEvidence = evidenceRecords.filter((record) => `${record.title} ${record.source} ${record.kind}`.toLowerCase().includes(evidenceSearch.toLowerCase()));
  const papers = item.papers ?? [];
  const findings = item.findings ?? [];
  const statusVerdict = verdict(item.status);

  const openEvidence = (ref: string) => {
    const evidence = evidenceMap.get(ref);
    if (evidence) setSelectedEvidence(evidence);
  };
  const citationMarkers = (refs: string[]) => <span className="citations">{refs.map((ref) => {
    const evidence = evidenceMap.get(ref);
    const number = evidenceNumbers.get(ref);
    return evidence ? <button key={ref} type="button" onClick={() => openEvidence(ref)} aria-label={`Open evidence ${evidence.title}`}>[{number}]</button> : <span key={ref} className="citation-missing" title={`Unavailable reference: ${ref}`}>[!]</span>;
  })}</span>;

  return (
    <main id="main-content" className="asteria-page dossier-page">
      <header className="page-heading dossier-title">
        <div><h1>{item.candidate_id}</h1><p>{candidate ? `${utc(candidate.observed_at)} UTC · discovered by ${String(candidate.metadata?.survey ?? "Fink")}` : "Candidate record unavailable"}</p><p><span className={`verdict verdict--${statusVerdict.toLowerCase()}`}>{statusVerdict}</span> · novelty {candidate?.anomaly_score?.toFixed(2) ?? "—"} · revision {item.revision}</p></div>
        <div className="dossier-actions">{["failed", "interrupted"].includes(item.status) && <button type="button" onClick={() => retry.mutate()}><RefreshCw aria-hidden="true" /> Retry</button>}{artifacts.length > 0 && <a href={`/api/investigations/${encodeURIComponent(item.id)}/export?format=markdown`}><Download aria-hidden="true" /> Export dossier</a>}<Link to="/">All findings</Link></div>
      </header>

      {ACTIVE.has(item.status) && <section className="pipeline-strip" aria-live="polite"><p>PIPELINE ACTIVE</p><ol>{stages.map((stage) => <li key={stage.id} className={`stage--${stage.status}`}><span>{stage.status === "complete" ? <Check aria-hidden="true" /> : stage.name.slice(0, 2).toUpperCase()}</span><strong>{stage.label}</strong><small>{stage.detail ?? stage.status}</small></li>)}</ol></section>}
      {sourceFailures.length > 0 && <section className="source-failure"><AlertTriangle aria-hidden="true" /><div><strong>Source coverage is incomplete</strong>{sourceFailures.map((failure) => <p key={`${failure.source}-${failure.stage}`}>{failure.source} · {failure.message}</p>)}</div></section>}

      {item.dossier && candidate && <article className="asteria-dossier">
        <section id="finder-chart" className="dossier-section dossier-section--visual">
          <CounterpartField candidate={candidate} matches={item.resolution?.matches ?? []} selectedId={item.resolution?.selected_id} />
          <dl className="coordinate-register"><div><dt>RA (ICRS)</dt><dd>{candidate.ra_deg.toFixed(6)}°</dd></div><div><dt>DEC (ICRS)</dt><dd>{candidate.dec_deg.toFixed(6)}°</dd></div><div><dt>Position σ</dt><dd>{fmt(candidate.positional_uncertainty_arcsec)}″</dd></div><div><dt>Acquisition</dt><dd>30″ radius</dd></div></dl>
          {(item.resolution?.matches.length ?? 0) > 0 && <div className="counterpart-register">
            <div className="section-kicker"><h3>Counterpart hypotheses</h3><span>{item.resolution?.status}</span></div>
            {item.resolution?.status === "ambiguous" && <div className="ambiguity-note"><AlertTriangle aria-hidden="true" /><p><strong>Human resolution required</strong> — downstream conclusions remain paused until a viable counterpart is explicitly confirmed.</p></div>}
            <div className="terminal-table-scroll"><table className="counterpart-table"><thead><tr><th>Identifier</th><th>Catalog</th><th>Separation</th><th>Acceptance</th><th>Nature</th><th>Judgment</th></tr></thead><tbody>{item.resolution?.matches.map((match) => <tr key={match.id} className={match.id === item.resolution?.selected_id ? "is-selected" : ""}><td data-label="Identifier">{match.identifier}<small>{match.viable ? "Viable" : "Outside threshold"}</small></td><td data-label="Catalog">{match.catalogs.join(" + ")}</td><td data-label="Separation" className="numeric">{fmt(match.separation_arcsec)}″</td><td data-label="Acceptance" className="numeric">{fmt(match.acceptance_radius_arcsec)}″</td><td data-label="Nature">{match.classification ?? "Unknown"}</td><td data-label="Judgment"><div className="judgment-actions"><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "support" })}>Support</button><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "reject" })}>Reject</button><button type="button" onClick={() => feedback.mutate({ target: match.id, judgment: "uncertain" })}>Uncertain</button></div>{item.resolution?.status === "ambiguous" && match.viable && (pendingResolution === match.id ? <div className="inline-confirm"><span>Create a new revision with this match?</span><button type="button" onClick={() => resolve.mutate(match.id)}>Confirm selection</button><button type="button" onClick={() => setPendingResolution(undefined)}>Cancel</button></div> : <button className="select-counterpart" type="button" onClick={() => setPendingResolution(match.id)}>Select counterpart</button>)}</td></tr>)}</tbody></table></div>
          </div>}
          {item.resolution?.matches.length === 0 && <p className="terminal-empty">No viable catalog counterpart was found inside the acquisition radius.</p>}
        </section>

        <section id="light-curve" className="dossier-section dossier-section--visual"><LightCurve candidate={candidate} /></section>

        <section id="findings" className="dossier-section findings-prose" aria-labelledby="findings-heading">
          <h2 id="findings-heading">Findings</h2>
          <div className="findings-narrative">{item.dossier.summary.map((sentence) => <p id={sentence.id} key={sentence.id}>{sentence.text}{citationMarkers(sentence.evidence_refs)}</p>)}</div>
          {(item.dossier.suggested_followup?.length ?? 0) > 0 && <div className="follow-up"><em>Recommended follow-up:</em><div>{item.dossier.suggested_followup?.map((suggestion) => <p id={suggestion.id} key={suggestion.id}>{suggestion.text}{citationMarkers(suggestion.evidence_refs)}</p>)}</div></div>}
          {findings.length > 0 && <div className="rule-findings">{findings.map((finding) => <article key={finding.id}><span className={`finding-severity finding-severity--${finding.severity}`}>{finding.severity}</span><h3>{finding.title}</h3><p>{finding.explanation}{citationMarkers(finding.evidence_refs)}</p><div className="judgment-actions"><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "support" })}>Support</button><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "reject" })}>Reject</button><button type="button" onClick={() => feedback.mutate({ target: finding.id, judgment: "uncertain" })}>Uncertain</button></div></article>)}</div>}
          {(item.dossier.open_questions?.length ?? 0) > 0 && <details className="open-questions"><summary>Open questions ({item.dossier.open_questions?.length})</summary><ol>{item.dossier.open_questions?.map((question) => <li id={question.id} key={question.id}>{question.text}{citationMarkers(question.evidence_refs)}</li>)}</ol></details>}
        </section>

        <section id="evidence-ledger" className="dossier-section evidence-ledger" aria-labelledby="evidence-ledger-heading">
          <div className="section-kicker"><h2 id="evidence-ledger-heading">Evidence ledger</h2><label className="ledger-search"><Search aria-hidden="true" /><span className="sr-only">Search evidence ledger</span><input value={evidenceSearch} onChange={(event) => setEvidenceSearch(event.target.value)} placeholder="Search ledger" /></label></div>
          <div className="terminal-table-scroll"><table><thead><tr><th>Time (UTC)</th><th>Event</th><th>Details</th><th>Verdict</th></tr></thead><tbody>{visibleEvidence.map((record) => {
            const associatedFinding = findings.find((finding) => finding.id === record.id);
            const recordVerdict = associatedFinding && associatedFinding.severity !== "info" ? "Unresolved" : "Supported";
            return <tr key={record.id}><td data-label="Time">{utc(record.retrieved_at)}</td><td data-label="Event"><button type="button" onClick={() => setSelectedEvidence(record)} aria-label={`Open evidence ${record.title}`}>{record.title}</button></td><td data-label="Details">{record.source} · {record.release ?? "release not supplied"}{record.unit ? ` · ${record.unit}` : ""}</td><td data-label="Verdict"><span className={`verdict verdict--${recordVerdict.toLowerCase()}`}>{recordVerdict}</span></td></tr>;
          })}</tbody></table></div>
          {visibleEvidence.length === 0 && <p className="terminal-empty">No evidence records match this search.</p>}
          {(feedbackHistory.data?.length ?? 0) > 0 && <details className="feedback-register"><summary>Local feedback history ({feedbackHistory.data?.length})</summary><ol>{feedbackHistory.data?.map((entry) => <li key={entry.id}><strong>{entry.judgment}</strong><span>{entry.target_id}</span><time dateTime={entry.created_at}>{utc(entry.created_at)}</time>{entry.note && <p>{entry.note}</p>}</li>)}</ol></details>}
        </section>

        <section id="related-literature" className="dossier-section literature-section" aria-labelledby="literature-heading">
          <h2 id="literature-heading">Related literature</h2>
          {papers.length === 0 ? <p className="terminal-empty">No literature was retained after the completed search.</p> : <ol>{papers.map((paper, index) => <li key={paper.id}><span>[{index + 1}]</span><button type="button" onClick={() => openEvidence(paper.id)} disabled={!evidenceMap.has(paper.id)}><strong>{paper.title}</strong><small>{paper.bibcode} ({paper.year ?? "year unavailable"}) · {(paper.relevance_reasons ?? []).join(" · ")}</small></button><span>relevance {paper.relevance_score.toFixed(2)}</span></li>)}</ol>}
        </section>
      </article>}

      <EvidenceInspector evidence={selectedEvidence} onClose={() => setSelectedEvidence(undefined)} />
    </main>
  );
}
