import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Download, LoaderCircle, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { api, type EvidenceRecord } from "../api";
import { CounterpartField } from "../components/CounterpartField";
import { EvidenceInspector } from "../components/EvidenceInspector";
import { HorizontalScroll } from "../components/HorizontalScroll";
import { LightCurve } from "../components/LightCurve";

const ACTIVE = new Set(["queued", "running"]);
type Judgment = "support" | "reject" | "uncertain";
type FeedbackInput = { target: string; label: string; judgment: Judgment };

function fmt(value?: number | null, digits = 2) { return value == null ? "—" : value.toFixed(digits); }
function utc(value?: string) { return value ? new Date(value).toISOString().replace("T", " ").slice(0, 19) : "time unavailable"; }
function verdict(status: string) { return status === "complete" ? "Supported" : status === "failed" ? "Contradicted" : "Unresolved"; }

function JudgmentControls({ target, current, pending, onSelect }: { target: string; current?: string; pending: boolean; onSelect: (judgment: Judgment) => void }) {
  const options: Array<{ value: Judgment; label: string }> = [{ value: "support", label: "Support" }, { value: "reject", label: "Reject" }, { value: "uncertain", label: "Uncertain" }];
  return <div className="judgment-actions" role="group" aria-label={`Scientific judgment for ${target}`}>{options.map((option) => <button key={option.value} type="button" className={current === option.value ? "is-active" : undefined} aria-pressed={current === option.value} disabled={pending} onClick={() => onSelect(option.value)}><span className="judgment-check" aria-hidden="true"><Check /></span>{option.label}</button>)}</div>;
}

export function DossierPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceRecord>();
  const [pendingResolution, setPendingResolution] = useState<string>();
  const [highlightedCounterpart, setHighlightedCounterpart] = useState<string>();
  const [evidenceSearch, setEvidenceSearch] = useState("");
  const [optimisticJudgments, setOptimisticJudgments] = useState<Record<string, Judgment>>({});
  const [feedbackStatus, setFeedbackStatus] = useState<{ tone: "success" | "error"; message: string }>();
  const query = useQuery({
    queryKey: ["investigation", id],
    queryFn: () => api.investigation(id),
    refetchInterval: (state) => ACTIVE.has(state.state.data?.status ?? "") ? 800 : false,
  });
  const feedbackHistory = useQuery({ queryKey: ["feedback-history", id], queryFn: () => api.feedbackHistory(id), enabled: Boolean(id) });
  const resolve = useMutation({ mutationFn: (counterpartId: string) => api.resolve(id, counterpartId), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const retry = useMutation({ mutationFn: () => api.retry(id), onSuccess: (child) => navigate(`/investigations/${encodeURIComponent(child.id)}`) });
  const feedback = useMutation({
    mutationFn: ({ target, judgment }: FeedbackInput) => api.feedback(id, target, judgment),
    onMutate: ({ target, judgment }) => {
      setOptimisticJudgments((current) => ({ ...current, [target]: judgment }));
      setFeedbackStatus(undefined);
    },
    onSuccess: (_, { label, judgment }) => {
      const judgmentLabel = `${judgment[0].toUpperCase()}${judgment.slice(1)}`;
      setFeedbackStatus({ tone: "success", message: `${label} marked ${judgmentLabel}.` });
      queryClient.invalidateQueries({ queryKey: ["feedback-history", id] });
    },
    onError: (error, { target, label }) => {
      setOptimisticJudgments((current) => { const next = { ...current }; delete next[target]; return next; });
      setFeedbackStatus({ tone: "error", message: error instanceof Error ? `${label}: ${error.message}` : `${label}: the judgment could not be saved.` });
    },
  });
  const evidenceMap = useMemo(() => new Map((query.data?.evidence ?? []).map((item) => [item.id, item])), [query.data]);
  const evidenceNumbers = useMemo(() => new Map((query.data?.evidence ?? []).map((item, index) => [item.id, index + 1])), [query.data]);
  const storedJudgments = useMemo(() => {
    const judgments = new Map<string, string>();
    if (!Array.isArray(feedbackHistory.data)) return judgments;
    feedbackHistory.data.forEach((entry) => { if (!judgments.has(entry.target_id)) judgments.set(entry.target_id, entry.judgment); });
    return judgments;
  }, [feedbackHistory.data]);

  useEffect(() => {
    if (!feedbackStatus) return;
    const timer = window.setTimeout(() => setFeedbackStatus(undefined), 4200);
    return () => window.clearTimeout(timer);
  }, [feedbackStatus]);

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
        <div className="dossier-actions">{["failed", "interrupted"].includes(item.status) && <button type="button" disabled={retry.isPending} onClick={() => retry.mutate()}>{retry.isPending ? <LoaderCircle className="spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />} {retry.isPending ? "Creating revision…" : "Retry"}</button>}{artifacts.length > 0 && <a href={`/api/investigations/${encodeURIComponent(item.id)}/export?format=markdown`}><Download aria-hidden="true" /> Export dossier</a>}<Link to="/">All findings</Link></div>
      </header>

      {ACTIVE.has(item.status) && <section className="pipeline-strip" aria-live="polite"><p>PIPELINE ACTIVE</p><ol>{stages.map((stage) => <li key={stage.id} className={`stage--${stage.status}`}><span>{stage.status === "complete" ? <Check aria-hidden="true" /> : stage.name.slice(0, 2).toUpperCase()}</span><strong>{stage.label}</strong><small>{stage.detail ?? stage.status}</small></li>)}</ol></section>}
      {sourceFailures.length > 0 && <section className="source-failure"><AlertTriangle aria-hidden="true" /><div><strong>Source coverage is incomplete</strong>{sourceFailures.map((failure) => <p key={`${failure.source}-${failure.stage}`}>{failure.source} · {failure.message}</p>)}</div></section>}

      {item.dossier && candidate && <article className="asteria-dossier">
        <section id="finder-chart" className="dossier-section dossier-section--visual">
          <CounterpartField candidate={candidate} matches={item.resolution?.matches ?? []} selectedId={item.resolution?.selected_id} highlightedId={highlightedCounterpart} />
          <dl className="coordinate-register"><div><dt>RA (ICRS)</dt><dd>{candidate.ra_deg.toFixed(6)}°</dd></div><div><dt>DEC (ICRS)</dt><dd>{candidate.dec_deg.toFixed(6)}°</dd></div><div><dt>Position σ</dt><dd>{fmt(candidate.positional_uncertainty_arcsec)}″</dd></div><div><dt>Acquisition</dt><dd>30″ radius</dd></div></dl>
          {(item.resolution?.matches.length ?? 0) > 0 && <div className="counterpart-register">
            <div className="section-kicker"><h3>Counterpart hypotheses</h3><span>{item.resolution?.status}</span></div>
            {item.resolution?.status === "ambiguous" && <div className="ambiguity-note"><AlertTriangle aria-hidden="true" /><p><strong>Human resolution required</strong> — downstream conclusions remain paused until a viable counterpart is explicitly confirmed.</p></div>}
            <HorizontalScroll label="Counterpart hypotheses"><table className="counterpart-table"><thead><tr><th>Identifier</th><th>Catalog</th><th>Separation</th><th>Acceptance</th><th>Nature</th><th>Judgment</th></tr></thead><tbody>{item.resolution?.matches.map((match) => <tr key={match.id} className={match.id === item.resolution?.selected_id ? "is-selected" : ""} onPointerEnter={() => setHighlightedCounterpart(match.id)} onPointerLeave={() => setHighlightedCounterpart(undefined)} onFocus={() => setHighlightedCounterpart(match.id)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHighlightedCounterpart(undefined); }}><td data-label="Identifier">{match.identifier}<small>{match.viable ? "Viable" : "Outside threshold"}</small></td><td data-label="Catalog">{match.catalogs.join(" + ")}</td><td data-label="Separation" className="numeric">{fmt(match.separation_arcsec)}″</td><td data-label="Acceptance" className="numeric">{fmt(match.acceptance_radius_arcsec)}″</td><td data-label="Nature">{match.classification ?? "Unknown"}</td><td data-label="Judgment"><JudgmentControls target={match.id} current={optimisticJudgments[match.id] ?? storedJudgments.get(match.id)} pending={feedback.isPending && feedback.variables?.target === match.id} onSelect={(judgment) => feedback.mutate({ target: match.id, label: match.identifier, judgment })} />{item.resolution?.status === "ambiguous" && match.viable && (pendingResolution === match.id ? <div className="inline-confirm" role="group" aria-label={`Confirm ${match.identifier} as counterpart`}><span>Create a new revision with this match?</span><button type="button" disabled={resolve.isPending} onClick={() => resolve.mutate(match.id)}>{resolve.isPending ? "Creating revision…" : "Confirm selection"}</button><button type="button" disabled={resolve.isPending} onClick={() => setPendingResolution(undefined)}>Cancel</button></div> : <button className="select-counterpart" type="button" onClick={() => setPendingResolution(match.id)}>Select counterpart</button>)}</td></tr>)}</tbody></table></HorizontalScroll>
          </div>}
          {item.resolution?.matches.length === 0 && <p className="terminal-empty">No viable catalog counterpart was found inside the acquisition radius.</p>}
        </section>

        <section id="light-curve" className="dossier-section dossier-section--visual"><LightCurve candidate={candidate} /></section>

        <section id="findings" className="dossier-section findings-prose" aria-labelledby="findings-heading">
          <h2 id="findings-heading">Findings</h2>
          <div className="findings-narrative">{item.dossier.summary.map((sentence) => <p id={sentence.id} key={sentence.id}>{sentence.text}{citationMarkers(sentence.evidence_refs)}</p>)}</div>
          {(item.dossier.suggested_followup?.length ?? 0) > 0 && <div className="follow-up"><em>Recommended follow-up:</em><div>{item.dossier.suggested_followup?.map((suggestion) => <p id={suggestion.id} key={suggestion.id}>{suggestion.text}{citationMarkers(suggestion.evidence_refs)}</p>)}</div></div>}
          {findings.length > 0 && <div className="rule-findings">{findings.map((finding) => <article key={finding.id}><span className={`finding-severity finding-severity--${finding.severity}`}>{finding.severity}</span><h3>{finding.title}</h3><p>{finding.explanation}{citationMarkers(finding.evidence_refs)}</p><JudgmentControls target={finding.id} current={optimisticJudgments[finding.id] ?? storedJudgments.get(finding.id)} pending={feedback.isPending && feedback.variables?.target === finding.id} onSelect={(judgment) => feedback.mutate({ target: finding.id, label: finding.title, judgment })} /></article>)}</div>}
          {(item.dossier.open_questions?.length ?? 0) > 0 && <details className="open-questions"><summary>Open questions ({item.dossier.open_questions?.length})</summary><ol>{item.dossier.open_questions?.map((question) => <li id={question.id} key={question.id}>{question.text}{citationMarkers(question.evidence_refs)}</li>)}</ol></details>}
        </section>

        <section id="evidence-ledger" className="dossier-section evidence-ledger" aria-labelledby="evidence-ledger-heading">
          <div className="section-kicker"><div><h2 id="evidence-ledger-heading">Evidence ledger</h2><small aria-live="polite">{visibleEvidence.length} of {evidenceRecords.length} records</small></div><div className="ledger-search"><Search aria-hidden="true" /><label><span className="sr-only">Search evidence ledger</span><input value={evidenceSearch} onChange={(event) => setEvidenceSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setEvidenceSearch(""); }} placeholder="Search ledger" /></label>{evidenceSearch && <button type="button" onClick={() => setEvidenceSearch("")} aria-label="Clear evidence search"><X aria-hidden="true" /></button>}</div></div>
          <HorizontalScroll label="Evidence ledger"><table><thead><tr><th>Time (UTC)</th><th>Event</th><th>Details</th><th>Verdict</th></tr></thead><tbody>{visibleEvidence.map((record) => {
            const associatedFinding = findings.find((finding) => finding.id === record.id);
            const recordVerdict = associatedFinding && associatedFinding.severity !== "info" ? "Unresolved" : "Supported";
            return <tr key={record.id}><td data-label="Time">{utc(record.retrieved_at)}</td><td data-label="Event"><button type="button" onClick={() => setSelectedEvidence(record)} aria-label={`Open evidence ${record.title}`}>{record.title}</button></td><td data-label="Details">{record.source} · {record.release ?? "release not supplied"}{record.unit ? ` · ${record.unit}` : ""}</td><td data-label="Verdict"><span className={`verdict verdict--${recordVerdict.toLowerCase()}`}>{recordVerdict}</span></td></tr>;
          })}</tbody></table></HorizontalScroll>
          {visibleEvidence.length === 0 && <div className="terminal-empty"><strong>No evidence records match “{evidenceSearch}”</strong><span>Search source names, record titles, or evidence kinds.</span><button type="button" onClick={() => setEvidenceSearch("")}>Clear search</button></div>}
          {(feedbackHistory.data?.length ?? 0) > 0 && <details className="feedback-register"><summary>Local feedback history ({feedbackHistory.data?.length})</summary><ol>{feedbackHistory.data?.map((entry) => <li key={entry.id}><strong>{entry.judgment}</strong><span>{entry.target_id}</span><time dateTime={entry.created_at}>{utc(entry.created_at)}</time>{entry.note && <p>{entry.note}</p>}</li>)}</ol></details>}
        </section>

        <section id="related-literature" className="dossier-section literature-section" aria-labelledby="literature-heading">
          <h2 id="literature-heading">Related literature</h2>
          {papers.length === 0 ? <p className="terminal-empty">No literature was retained after the completed search.</p> : <ol>{papers.map((paper, index) => <li key={paper.id}><span>[{index + 1}]</span><button type="button" onClick={() => openEvidence(paper.id)} disabled={!evidenceMap.has(paper.id)}><strong>{paper.title}</strong><small>{paper.bibcode} ({paper.year ?? "year unavailable"}) · {(paper.relevance_reasons ?? []).join(" · ")}</small></button><span>relevance {paper.relevance_score.toFixed(2)}</span></li>)}</ol>}
        </section>
      </article>}

      <EvidenceInspector evidence={selectedEvidence} onClose={() => setSelectedEvidence(undefined)} />
      {feedbackStatus && <div className={`feedback-toast feedback-toast--${feedbackStatus.tone}`} role="status" aria-live="polite"><span>{feedbackStatus.tone === "success" ? <Check aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{feedbackStatus.message}</span><button type="button" onClick={() => setFeedbackStatus(undefined)} aria-label="Dismiss feedback notification"><X aria-hidden="true" /></button></div>}
    </main>
  );
}
