import * as Dialog from "@radix-ui/react-dialog";
import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { EvidenceRecord } from "../api";

function JsonValue({ value }: { value: unknown }) {
  return <pre className="evidence-value">{JSON.stringify(value, null, 2)}</pre>;
}

function InspectorContent({ evidence, onClose, dialog }: { evidence: EvidenceRecord; onClose: () => void; dialog: boolean }) {
  return (
    <>
      <div className="inspector__heading">
        <div>
          <p className="eyebrow">Evidence record</p>
          {dialog ? <Dialog.Title>{evidence.title}</Dialog.Title> : <h2>{evidence.title}</h2>}
        </div>
        {dialog ? <Dialog.Close className="icon-button" aria-label="Close evidence inspector"><X aria-hidden="true" /></Dialog.Close> : <button className="icon-button" type="button" onClick={onClose} aria-label="Close evidence inspector"><X aria-hidden="true" /></button>}
      </div>
      <dl className="provenance-list">
        <div><dt>Source</dt><dd>{evidence.source}</dd></div>
        <div><dt>Release</dt><dd>{evidence.release ?? "Not supplied"}</dd></div>
        <div><dt>Retrieved</dt><dd>{evidence.retrieved_at ? new Date(evidence.retrieved_at).toLocaleString() : "Not supplied"}</dd></div>
        <div><dt>Unit</dt><dd>{evidence.unit ?? "—"}</dd></div>
      </dl>
      {evidence.query && <details className="query-detail"><summary>Source query</summary><code>{evidence.query}</code></details>}
      <div className="inspector__data">
        <h3>Recorded value</h3>
        <JsonValue value={evidence.value} />
      </div>
      {evidence.normalized_value != null && <div className="inspector__data"><h3>Normalized value</h3><JsonValue value={evidence.normalized_value} /></div>}
      {(evidence.related_claims?.length ?? 0) > 0 && <div className="related-claims"><h3>Related claims</h3><ol>{evidence.related_claims?.map((claim, index) => <li key={claim}><a href={`#${claim}`} onClick={dialog ? onClose : undefined}>Claim {index + 1}</a></li>)}</ol></div>}
      {evidence.raw_artifact_hash && <a className="secondary-button" href={`/api/artifacts/${evidence.raw_artifact_hash}`} download><Download aria-hidden="true" />Raw artifact</a>}
    </>
  );
}

export function EvidenceInspector({ evidence, onClose }: { evidence?: EvidenceRecord; onClose: () => void }) {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 1120px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return (
    <>
      {!compact && <aside className={`evidence-inspector ${evidence ? "is-open" : ""}`} aria-live="polite">
        {evidence ? <InspectorContent evidence={evidence} onClose={onClose} dialog={false} /> : <div className="inspector-empty"><p className="eyebrow">Evidence inspector</p><p>Select a citation to inspect its exact source record.</p></div>}
      </aside>}
      {compact && <Dialog.Root open={Boolean(evidence)} onOpenChange={(open) => !open && onClose()}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="evidence-dialog">{evidence && <InspectorContent evidence={evidence} onClose={onClose} dialog />}</Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>}
    </>
  );
}
