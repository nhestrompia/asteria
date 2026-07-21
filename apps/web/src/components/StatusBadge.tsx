import { AlertTriangle, Check, CircleDashed, CircleX, Pause } from "lucide-react";

const iconByStatus = {
  complete: Check,
  partial: AlertTriangle,
  blocked: Pause,
  failed: CircleX,
  interrupted: Pause,
  queued: CircleDashed,
  running: CircleDashed,
};

export function StatusBadge({ status }: { status: string }) {
  const Icon = iconByStatus[status as keyof typeof iconByStatus] ?? CircleDashed;
  return <span className={`status status--${status}`}><Icon aria-hidden="true" />{status}</span>;
}
