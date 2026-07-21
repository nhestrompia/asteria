type Props = {
  score?: number | null;
};

export function AnomalyDial({ score }: Props) {
  const safeScore = Math.max(0, Math.min(1, score ?? 0));
  const circumference = 2 * Math.PI * 42;
  const dash = circumference * safeScore;

  return (
    <div className="anomaly-dial" role="img" aria-label={score == null ? "Anomaly score unavailable" : `Anomaly score ${score.toFixed(3)}`}>
      <svg viewBox="0 0 104 104" aria-hidden="true">
        <circle className="anomaly-dial__track" cx="52" cy="52" r="42" />
        <circle className="anomaly-dial__value" cx="52" cy="52" r="42" strokeDasharray={`${dash} ${circumference - dash}`} />
      </svg>
      <span><strong>{score?.toFixed(3) ?? "—"}</strong><small>anomaly</small></span>
    </div>
  );
}
