import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, Search, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "../api";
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
        <div>
          <p className="eyebrow">Local investigation ledger</p>
          <h1 id="workbench-heading">Investigation workbench</h1>
          <p className="lede">Turn a cached anomaly into a dossier where each conclusion remains attached to its catalog, paper, or deterministic rule.</p>
        </div>
        <div className="method-note">
          <BookOpen aria-hidden="true" />
          <p><strong>Scientific posture</strong><span>Models explain. Deterministic evidence decides.</span></p>
        </div>
      </section>

      <section className="queue-section" aria-labelledby="candidate-heading">
        <div className="section-heading">
          <div><p className="section-number">01</p><h2 id="candidate-heading">Candidate queue</h2></div>
          <div className="section-controls"><label className="switch-control"><input type="checkbox" checked={liveSources} onChange={(event) => setLiveSources(event.target.checked)} /><span>Live catalogs</span></label><label className="switch-control"><input type="checkbox" checked={useLlm} onChange={(event) => setUseLlm(event.target.checked)} /><span><Sparkles aria-hidden="true" />Model-assisted narrative</span></label></div>
        </div>
        <div className="filter-row">
          <label className="search-field"><span className="sr-only">Search candidates and investigations</span><Search aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search candidate ID" /></label>
          <label className="select-field"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All runs</option><option value="complete">Complete</option><option value="partial">Partial</option><option value="blocked">Blocked</option><option value="interrupted">Interrupted</option><option value="failed">Failed</option></select></label>
        </div>

        {candidates.isLoading && <div className="loading-lines" aria-label="Loading candidates"><span /><span /><span /></div>}
        {candidates.isError && <p className="error-message">Candidate fixtures could not be read. Check that the FastAPI process can access the data directory.</p>}
        {!candidates.isLoading && filteredCandidates.length === 0 && <div className="empty-state"><h3>No cached candidates match</h3><p>Add a versioned Fink JSON fixture to <code>data/fixtures</code>, or clear the current search.</p></div>}
        <div className="candidate-table-wrap">
          {filteredCandidates.length > 0 && <table className="data-table candidate-table">
            <thead><tr><th>Candidate</th><th>ICRS position</th><th>Observed</th><th>Anomaly</th><th><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{filteredCandidates.map((item) => <tr key={item.source_id}>
              <td data-label="Candidate"><strong>{item.source_id}</strong><small>{item.fixture_name}</small></td>
              <td data-label="ICRS position" className="numeric">{item.ra_deg.toFixed(5)}°<br />{item.dec_deg.toFixed(5)}°</td>
              <td data-label="Observed">{new Date(item.observed_at).toLocaleDateString()}</td>
              <td data-label="Anomaly" className="numeric">{item.anomaly_score?.toFixed(3) ?? "—"}</td>
              <td><button className="primary-button" type="button" disabled={start.isPending} onClick={() => start.mutate(item.source_id)} aria-label={`Investigate ${item.source_id}`}>Investigate<ArrowRight aria-hidden="true" /></button></td>
            </tr>)}</tbody>
          </table>}
        </div>
        {start.isError && <p className="error-message">{start.error.message}</p>}
      </section>

      <section className="ledger-section" aria-labelledby="ledger-heading">
        <div className="section-heading"><div><p className="section-number">02</p><h2 id="ledger-heading">Investigation ledger</h2></div><span className="count-label">{investigations.data?.total ?? 0} recorded</span></div>
        {investigations.isLoading && <div className="loading-lines"><span /><span /></div>}
        {investigations.data?.items.length === 0 && <div className="empty-state"><h3>No dossiers yet</h3><p>Choose a cached candidate above. Completed work will remain here as an immutable revision.</p></div>}
        <div className="ledger-list">{investigations.data?.items.map((item) => <button type="button" className="ledger-row" key={item.id} onClick={() => navigate(`/investigations/${encodeURIComponent(item.id)}`)}>
          <span><strong>{item.candidate_id}</strong><small>Revision {item.revision} · {item.created_at ? new Date(item.created_at).toLocaleString() : "time unavailable"}</small></span>
          <span className="ledger-row__status"><StatusBadge status={item.status} /><small>{TERMINAL_COPY[item.status] ?? "Investigation in progress"}</small></span>
          <ArrowRight aria-hidden="true" />
        </button>)}</div>
      </section>
    </main>
  );
}
