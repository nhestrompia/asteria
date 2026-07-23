import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api, type CandidateSummary, type Investigation } from "../api";
import { HorizontalScroll } from "../components/HorizontalScroll";

type Verdict = "Supported" | "Unresolved" | "Contradicted";

function verdictFor(investigation?: Investigation): Verdict {
  if (investigation?.status === "complete") return "Supported";
  if (investigation?.status === "failed") return "Contradicted";
  return "Unresolved";
}

function formatUtc(value?: string) {
  if (!value) return { date: "—", time: "—" };
  const date = new Date(value);
  return { date: date.toISOString().slice(0, 10), time: date.toISOString().slice(11, 19) };
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function briefFor(investigation?: Investigation) {
  const sentences = investigation?.dossier?.summary ?? [];
  if (sentences.length) return sentences.map((sentence) => sentence.text).join(" ");
  if (investigation?.status === "running" || investigation?.status === "queued") return "Investigation active. Source acquisition and deterministic evaluation are in progress.";
  if (investigation?.error) return investigation.error;
  return "Cached anomaly ready for investigation. No catalog or literature conclusions have been generated.";
}

export function IndexPage() {
  const navigate = useNavigate();
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [settledSearch, setSettledSearch] = useState("");
  const [status, setStatus] = useState("");
  const [useLlm, setUseLlm] = useState(false);
  const [liveSources, setLiveSources] = useState(false);
  const candidates = useQuery({ queryKey: ["candidates"], queryFn: api.candidates });
  const investigations = useQuery({
    queryKey: ["investigations", settledSearch, status],
    queryFn: () => api.investigations(settledSearch, status),
    placeholderData: (previous) => previous,
  });
  const start = useMutation({
    mutationFn: (candidateId: string) => api.start(candidateId, useLlm, liveSources),
    onSuccess: (item) => navigate(`/investigations/${encodeURIComponent(item.id)}`),
  });

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || target?.matches("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      searchInput.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setSettledSearch(search), 180);
    return () => window.clearTimeout(timer);
  }, [search]);

  const latestByCandidate = useMemo(() => {
    const latest = new Map<string, Investigation>();
    for (const item of investigations.data?.items ?? []) {
      const current = latest.get(item.candidate_id);
      if (!current || new Date(item.updated_at ?? item.created_at ?? 0) > new Date(current.updated_at ?? current.created_at ?? 0)) latest.set(item.candidate_id, item);
    }
    return latest;
  }, [investigations.data]);

  const rows = useMemo(() => (candidates.data ?? []).filter((candidate) => {
    if (!candidate.source_id.toLowerCase().includes(search.toLowerCase())) return false;
    const latest = latestByCandidate.get(candidate.source_id);
    return !status || latest?.status === status;
  }), [candidates.data, latestByCandidate, search, status]);

  const scores = (candidates.data ?? []).flatMap((candidate) => candidate.anomaly_score == null ? [] : [candidate.anomaly_score]);
  const novelty = median(scores);
  const verdictCounts = (["Supported", "Unresolved", "Contradicted"] as Verdict[]).map((verdict) => ({
    verdict,
    count: (candidates.data ?? []).filter((candidate) => verdictFor(latestByCandidate.get(candidate.source_id)) === verdict).length,
  }));
  const total = Math.max(candidates.data?.length ?? 0, 1);
  const noClassification = (candidates.data ?? []).filter((candidate) => {
    const classifications = latestByCandidate.get(candidate.source_id)?.candidate?.classifications ?? [];
    return classifications.length === 0 || classifications.every((classification) => classification.toLowerCase() === "unknown");
  }).length;
  const latestUpdate = investigations.data?.items[0]?.updated_at ?? investigations.data?.items[0]?.created_at;
  const updated = formatUtc(latestUpdate);
  const enabledSettings = Number(liveSources) + Number(useLlm);
  const hasFilters = Boolean(search || status);
  const clearFilters = () => { setSearch(""); setStatus(""); searchInput.current?.focus(); };

  return (
    <main id="main-content" className="asteria-page findings-index">
      <header className="page-heading" id="general-findings">
        <h1>General findings</h1>
        <p>Summary of key inferences across all investigations.</p>
        <p>{investigations.data?.total ?? 0} investigation revisions evaluated · {candidates.data?.length ?? 0} cached anomalies · last updated {latestUpdate ? `${updated.date} ${updated.time} UTC` : "not yet"}</p>
      </header>

      <section className="summary-strip" id="verdict-breakdown" aria-label="Investigation summary">
        <div className="summary-stat"><span>Novelty (median)</span><strong>{novelty?.toFixed(2) ?? "—"}</strong><small>{scores.length ? `${scores.length} cached scores` : "No scores"}</small></div>
        <div className="verdict-breakdown"><span>Verdict breakdown</span><div>{verdictCounts.map(({ verdict, count }) => <p key={verdict} className={`verdict-${verdict.toLowerCase()}`}><span>{verdict}</span><strong>{count} ({Math.round(count / total * 100)}%)</strong></p>)}</div></div>
        <div className="summary-stat"><span>No prior classification</span><strong>{noClassification} / {candidates.data?.length ?? 0} ({candidates.data?.length ? Math.round(noClassification / candidates.data.length * 100) : 0}%)</strong><small>At candidate intake</small></div>
      </section>

      <section className="ledger-tools" id="run-settings" aria-label="Ledger controls">
        <div className="terminal-search" aria-busy={investigations.isFetching}><Search aria-hidden="true" /><label><span className="sr-only">Search candidates</span><input ref={searchInput} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") setSearch(""); }} placeholder="Search candidate ID" /></label>{investigations.isFetching && !investigations.isLoading && <LoaderCircle className="search-pending" aria-label="Updating results" />}{search ? <button type="button" onClick={() => { setSearch(""); searchInput.current?.focus(); }} aria-label="Clear candidate search"><X aria-hidden="true" /></button> : <kbd aria-label="Keyboard shortcut: slash">/</kbd>}</div>
        <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All runs</option><option value="complete">Complete</option><option value="partial">Partial</option><option value="blocked">Blocked</option><option value="interrupted">Interrupted</option><option value="failed">Failed</option></select></label>
        <details className="terminal-settings"><summary><span>Run settings</span>{enabledSettings > 0 && <small>{enabledSettings} active</small>}<ChevronDown aria-hidden="true" /></summary><div><label><input type="checkbox" checked={liveSources} onChange={(event) => setLiveSources(event.target.checked)} /><span><strong>Live catalogs</strong><small>Query SIMBAD, Gaia, and ADS</small></span></label><label><input type="checkbox" checked={useLlm} onChange={(event) => setUseLlm(event.target.checked)} /><span><strong>Model narrative</strong><small>Draft cited prose from normalized evidence</small></span></label></div></details>
      </section>

      <section id="investigation-ledger" aria-labelledby="investigation-ledger-heading" aria-busy={start.isPending}>
        <h2 id="investigation-ledger-heading" className="sr-only">Candidate investigation ledger</h2>
        {candidates.isLoading && <div className="terminal-loading" aria-label="Loading candidates">Reading candidate ledger…</div>}
        {candidates.isError && <p className="terminal-error">Candidate fixtures could not be read. Check the API data directory.</p>}
        {!candidates.isLoading && rows.length === 0 && <div className="terminal-empty"><strong>{hasFilters ? "No anomalies match these filters" : "No cached anomalies available"}</strong><span>{hasFilters ? "Clear the search and status filter to return to the full ledger." : "Add a versioned Fink JSON fixture to begin an investigation."}</span>{hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>}
        {rows.length > 0 && <HorizontalScroll label="Candidate investigation ledger"><table className="findings-table">
          <thead><tr><th>ID</th><th>Discovery (UTC)</th><th>Novelty</th><th>Verdict</th><th>Brief finding</th><th>Key evidence</th></tr></thead>
          <tbody>{rows.slice(0, 10).map((candidate: CandidateSummary) => {
            const latest = latestByCandidate.get(candidate.source_id);
            const discovered = formatUtc(candidate.observed_at);
            const verdict = verdictFor(latest);
            const refs = (latest?.evidence ?? []).slice(0, 5).map((_, index) => index + 1);
            const isStarting = start.isPending && start.variables === candidate.source_id;
            return <tr key={candidate.source_id} className={isStarting ? "is-starting" : undefined}>
              <td data-label="ID"><button type="button" className="identifier-link" disabled={start.isPending} onClick={() => start.mutate(candidate.source_id)} aria-label={isStarting ? `Starting investigation ${candidate.source_id}` : `Investigate ${candidate.source_id}`}>{candidate.source_id}{isStarting && <span className="launch-state"><LoaderCircle aria-hidden="true" />starting</span>}</button>{latest && <button className="revision-link" type="button" onClick={() => navigate(`/investigations/${encodeURIComponent(latest.id)}`)}>Open revision {latest.revision}</button>}</td>
              <td data-label="Discovery"><time dateTime={candidate.observed_at}>{discovered.date}<br />{discovered.time}</time></td>
              <td data-label="Novelty" className="numeric">{candidate.anomaly_score?.toFixed(2) ?? "—"}</td>
              <td data-label="Verdict"><span className={`verdict verdict--${verdict.toLowerCase()}`}>{verdict}</span></td>
              <td data-label="Brief finding" className="brief-finding">{briefFor(latest)}</td>
              <td data-label="Key evidence" className="evidence-refs">{refs.length ? `[${refs.join(", ")}]` : "[pending]"}</td>
            </tr>;
          })}</tbody>
        </table></HorizontalScroll>}
        <div className="mutation-status" role="status" aria-live="polite">{start.isPending && <span><LoaderCircle aria-hidden="true" />Opening {start.variables}…</span>}{start.isError && <span className="terminal-error">Could not start this investigation. {start.error.message}</span>}</div>
        <p className="ledger-caption">Showing {Math.min(rows.length, 10)} of {rows.length} cached anomalies · select an ID to start a new immutable revision</p>
      </section>

      <section className="verdict-notes" id="verdict-notes" aria-labelledby="verdict-notes-heading">
        <h2 id="verdict-notes-heading">Notes on verdicts</h2>
        <dl><div><dt className="verdict-supported">Supported</dt><dd>Evidence is consistent and aligns with known populations or secure associations.</dd></div><div><dt className="verdict-unresolved">Unresolved</dt><dd>Evidence is insufficient or contradictory; additional observations are required.</dd></div><div><dt className="verdict-contradicted">Contradicted</dt><dd>Evidence conflicts with the hypothesis or indicates an unrecoverable run.</dd></div></dl>
      </section>
    </main>
  );
}
