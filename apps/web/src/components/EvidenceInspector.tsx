import * as Dialog from "@radix-ui/react-dialog";
import { Download, X } from "lucide-react";

import type { EvidenceRecord } from "../api";

function JsonValue({ value }: { value: unknown }) {
  return <pre className="evidence-value">{JSON.stringify(value, null, 2)}</pre>;
}

function formatUtc(value?: string | null) {
  return value ? `${new Date(value).toISOString().replace("T", " ").slice(0, 19)} UTC` : "Not supplied";
}

function InspectorContent({ evidence, onClose }: { evidence: EvidenceRecord; onClose: () => void }) {
  return (
    <>
      <div className="inspector__heading">
        <div>
          <p className="eyebrow">Evidence record</p>
          <Dialog.Title>{evidence.title}</Dialog.Title>
          <Dialog.Description className="sr-only">Provenance, source query, recorded value, and linked claims for this evidence record.</Dialog.Description>
        </div>
        <Dialog.Close className="icon-button" aria-label="Close evidence inspector"><X aria-hidden="true" /></Dialog.Close>
      </div>
      <dl className="provenance-list">
        <div><dt>Source</dt><dd>{evidence.source}</dd></div>
        <div><dt>Release</dt><dd>{evidence.release ?? "Not supplied"}</dd></div>
        <div><dt>Retrieved</dt><dd><time dateTime={evidence.retrieved_at ?? undefined}>{formatUtc(evidence.retrieved_at)}</time></dd></div>
        <div><dt>Unit</dt><dd>{evidence.unit ?? "—"}</dd></div>
      </dl>
      {evidence.query && <details className="query-detail"><summary>Source query</summary><code>{evidence.query}</code></details>}
      <div className="inspector__data">
        <h3>Recorded value</h3>
        <JsonValue value={evidence.value} />
      </div>
      {evidence.normalized_value != null && <div className="inspector__data"><h3>Normalized value</h3><JsonValue value={evidence.normalized_value} /></div>}
      {(evidence.related_claims?.length ?? 0) > 0 && <div className="related-claims"><h3>Related claims</h3><ol>{evidence.related_claims?.map((claim, index) => <li key={claim}><a href={`#${claim}`} onClick={onClose}>Claim {index + 1}</a></li>)}</ol></div>}
      {evidence.raw_artifact_hash && <a className="secondary-button" href={`/api/artifacts/${evidence.raw_artifact_hash}`} download><Download aria-hidden="true" />Raw artifact</a>}
    </>
  );
}

export function EvidenceInspector({ evidence, onClose }: { evidence?: EvidenceRecord; onClose: () => void }) {
  return (
    <Dialog.Root open={Boolean(evidence)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="evidence-dialog">{evidence && <InspectorContent evidence={evidence} onClose={onClose} />}</Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
