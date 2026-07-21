import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Database, Search, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../api";
import { AnomalyDial } from "../components/AnomalyDial";
import { SkyDistribution } from "../components/SkyDistribution";
import { StatusBadge } from "../components/StatusBadge";

const TERMINAL_COPY: Record<string, string> = {
  complete: "All evidence stages completed",
  partial: "Usable with source gaps",
  blocked: "Human resolution required",
  interrupted: "Ready to resume",
  failed: "Run could not complete",
};

export function IndexPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [useLlm, setUseLlm] = useState(false);
  const [liveSources, setLiveSources] = useState(false);
  const candidates = useQuery({ queryKey: ["candidates"], queryFn: api.candidates });
  const investigations = useQuery({ queryKey: ["investigations", search, status], queryFn: () => api.investigations(search, status) });
  const start = useMutation({
    mutationFn: (candidateId: string) => api.start(candidateId, useLlm, liveSources),
    onSuccess: (item) => navigate(`/investigations/${encodeURIComponent(item.id)}`),
  });

  const filteredCandidates = candidates.data?.filter((item) => item.source_id.toLowerCase().includes(search.toLowerCase())) ?? [];

  return (
    <main id="main-content" className="index-page">
      <section className="index-intro" aria-labelledby="workbench-heading">
        <div className="index-intro__copy">
          <p className="eyebrow">Local investigation ledger</p>
          <h1 id="workbench-heading">Investigation workbench</h1>
          <p className="lede">Turn a cached anomaly into a dossier where each conclusion remains attached to its catalog, paper, or deterministic rule.</p>
          <div className="cache-note"><Database aria-hidden="true" /><p><strong>Local cache, not a live Fink feed</strong><span>These are versioned demonstration fixtures. Catalog lookups can be live when enabled.</span></p></div>
        </div>
        <SkyDistribution candidates={candidates.data ?? []} />
      </section>

      <section className="queue-section" aria-labelledby="candidate-heading">
        <div className="section-heading"><div><p className="section-number">01</p><h2 id="candidate-heading">Candidate queue</h2></div><span className="count-label">{filteredCandidates.length} ready</span></div>
        <div className="filter-row">
          <label className="search-field"><span className="sr-only">Search candidates and investigations</span><Search aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search candidate ID" /></label>
          <details className="run-settings"><summary>Run settings<ChevronDown aria-hidden="true" /></summary><div className="section-controls"><label className="switch-control"><input type="checkbox" checked={liveSources} onChange={(event) => setLiveSources(event.target.checked)} /><span>Live catalogs</span></label><label className="switch-control"><input type="checkbox" checked={useLlm} onChange={(event) => setUseLlm(event.target.checked)} /><span><Sparkles aria-hidden="true" />Model narrative</span></label></div></details>
        </div>

        {candidates.isLoading && <div className="loading-lines" aria-label="Loading candidates"><span /><span /><span /></div>}
        {candidates.isError && <p className="error-message">Candidate fixtures could not be read. Check that the FastAPI process can access the data directory.</p>}
        {!candidates.isLoading && filteredCandidates.length === 0 && <div className="empty-state"><h3>No cached candidates match</h3><p>Add a versioned Fink JSON fixture to <code>data/fixtures</code>, or clear the current search.</p></div>}
        {filteredCandidates.length > 0 && <div className="candidate-grid">{filteredCandidates.map((item) => <article className="candidate-plate" key={item.source_id}>
          <div className="candidate-plate__top"><div><span className="fixture-label">Cached fixture</span><h3>{item.source_id}</h3><small>{item.fixture_name}</small></div><AnomalyDial score={item.anomaly_score} /></div>
          <dl className="candidate-plate__measurements"><div><dt>Right ascension</dt><dd>{item.ra_deg.toFixed(5)}°</dd></div><div><dt>Declination</dt><dd>{item.dec_deg.toFixed(5)}°</dd></div><div><dt>Observed</dt><dd>{new Date(item.observed_at).toLocaleDateString()}</dd></div></dl>
          <button className="primary-button candidate-plate__action" type="button" disabled={start.isPending} onClick={() => start.mutate(item.source_id)} aria-label={`Investigate ${item.source_id}`}>Open investigation<ArrowRight aria-hidden="true" /></button>
        </article>)}</div>}
        {start.isError && <p className="error-message">{start.error.message}</p>}
      </section>

      <section className="ledger-section" aria-labelledby="ledger-heading">
        <div className="section-heading"><div><p className="section-number">02</p><h2 id="ledger-heading">Recent investigations</h2></div><label className="select-field"><span>Status filter</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All runs</option><option value="complete">Complete</option><option value="partial">Partial</option><option value="blocked">Blocked</option><option value="interrupted">Interrupted</option><option value="failed">Failed</option></select></label></div>
        {investigations.isLoading && <div className="loading-lines"><span /><span /></div>}
        {investigations.data?.items.length === 0 && <div className="empty-state"><h3>No dossiers yet</h3><p>Choose a cached candidate above. Completed work will remain here as an immutable revision.</p></div>}
        <div className="ledger-list">{investigations.data?.items.slice(0, 6).map((item) => <button type="button" className="ledger-row" key={item.id} onClick={() => navigate(`/investigations/${encodeURIComponent(item.id)}`)}>
          <span><strong>{item.candidate_id}</strong><small>Revision {item.revision} · {item.created_at ? new Date(item.created_at).toLocaleString() : "time unavailable"}</small></span>
          <span className="ledger-row__status"><StatusBadge status={item.status} /><small>{TERMINAL_COPY[item.status] ?? "Investigation in progress"}</small></span>
          <ArrowRight aria-hidden="true" />
        </button>)}</div>
        {(investigations.data?.total ?? 0) > 6 && <p className="ledger-limit">Showing six most recent records. Use search and status to narrow the ledger.</p>}
      </section>
    </main>
  );
}
