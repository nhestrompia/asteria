import type { Investigation } from "../api";

type Candidate = NonNullable<Investigation["candidate"]>;
type RawPoint = Record<string, unknown>;
type Point = { time: number; magnitude: number; error: number; band: string; label: string };

function numberValue(...values: unknown[]) {
  return values.find((value): value is number => typeof value === "number" && Number.isFinite(value));
}

function parseTime(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function photometryPoints(candidate: Candidate): Point[] {
  const photometry = candidate.photometry as Record<string, unknown> | undefined;
  const records = [photometry?.series, photometry?.points, photometry?.observations].find(Array.isArray) as RawPoint[] | undefined;
  const fallbackTime = Date.parse(candidate.observed_at);
  const parsed = (records ?? []).flatMap((record, index) => {
    const magnitude = numberValue(record.mag, record.magnitude, record.magpsf);
    if (magnitude == null) return [];
    const rawTime = record.observed_at ?? record.date ?? record.time ?? record.mjd ?? record.jd;
    return [{
      time: parseTime(rawTime, fallbackTime + index),
      magnitude,
      error: numberValue(record.error, record.magerr, record.sigmapsf) ?? 0,
      band: String(record.filter ?? record.band ?? "r").toLowerCase(),
      label: typeof rawTime === "string" ? rawTime : candidate.observed_at,
    }];
  });
  if (parsed.length > 0) return parsed.sort((a, b) => a.time - b.time);
  const latestMagnitude = numberValue(photometry?.latest_magpsf, photometry?.magnitude, photometry?.mag);
  return latestMagnitude == null ? [] : [{
    time: fallbackTime,
    magnitude: latestMagnitude,
    error: numberValue(photometry?.error, photometry?.sigmapsf) ?? 0,
    band: String(photometry?.filter ?? "r").toLowerCase(),
    label: candidate.observed_at,
  }];
}

function shortDate(value: number) {
  if (value < 10_000_000) return value.toFixed(1);
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}

export function LightCurve({ candidate }: { candidate: Candidate }) {
  const points = photometryPoints(candidate);
  const magnitudes = points.map((point) => point.magnitude);
  const minMagnitude = magnitudes.length ? Math.floor(Math.min(...magnitudes) - 0.5) : 16;
  const maxMagnitude = magnitudes.length ? Math.ceil(Math.max(...magnitudes) + 0.5) : 22;
  const minTime = points.length > 1 ? Math.min(...points.map((point) => point.time)) : (points[0]?.time ?? 0) - 1;
  const maxTime = points.length > 1 ? Math.max(...points.map((point) => point.time)) : (points[0]?.time ?? 0) + 1;
  const x = (time: number) => 55 + ((time - minTime) / Math.max(1, maxTime - minTime)) * 650;
  const y = (magnitude: number) => 20 + ((magnitude - minMagnitude) / Math.max(1, maxMagnitude - minMagnitude)) * 150;
  const tickCount = Math.min(7, Math.max(2, maxMagnitude - minMagnitude + 1));
  const ticks = Array.from({ length: tickCount }, (_, index) => minMagnitude + (index / Math.max(1, tickCount - 1)) * (maxMagnitude - minMagnitude));
  const bands = [...new Set(points.map((point) => point.band))];

  return (
    <figure className="light-curve">
      <header className="plate-heading">
        <h2 id="light-curve-heading">Light curve</h2><span>·</span><p>ZTF</p>
        <div className="light-curve__filters" aria-label="Photometric bands">{(bands.length ? bands : ["g", "r", "i"]).map((band) => <span key={band} className={`band band--${band}`}>{band}</span>)}</div>
      </header>
      <svg viewBox="0 0 800 220" role="img" aria-labelledby="light-curve-heading light-curve-description">
        <desc id="light-curve-description">Stored photometry for {candidate.source_id}: {points.length} measurement{points.length === 1 ? "" : "s"}.</desc>
        <g className="curve-grid">{ticks.map((tick) => <g key={tick}><line x1="55" x2="705" y1={y(tick)} y2={y(tick)} /><text x="44" y={y(tick) + 4}>{tick.toFixed(1)}</text></g>)}</g>
        <line className="curve-axis" x1="55" x2="705" y1="180" y2="180" /><line className="curve-axis" x1="55" x2="55" y1="20" y2="180" />
        <text className="curve-axis-label" transform="translate(13 134) rotate(-90)">Magnitude (AB)</text>
        {points.map((point, index) => <g key={`${point.time}-${index}`} className={`curve-point band--${point.band}`}>
          {point.error > 0 && <><line x1={x(point.time)} x2={x(point.time)} y1={y(point.magnitude - point.error)} y2={y(point.magnitude + point.error)} /><line x1={x(point.time) - 3} x2={x(point.time) + 3} y1={y(point.magnitude - point.error)} y2={y(point.magnitude - point.error)} /><line x1={x(point.time) - 3} x2={x(point.time) + 3} y1={y(point.magnitude + point.error)} y2={y(point.magnitude + point.error)} /></>}
          <circle cx={x(point.time)} cy={y(point.magnitude)} r="3.4"><title>{point.label} · {point.magnitude.toFixed(2)} mag · {point.band}</title></circle>
        </g>)}
        <text className="curve-date" x="55" y="204">{shortDate(minTime)}</text><text className="curve-date" x="705" y="204" textAnchor="end">{shortDate(maxTime)}</text>
        {points.length <= 1 && <text className="curve-empty-note" x="380" y="104" textAnchor="middle">{points.length === 1 ? "Single stored measurement — no time series available" : "No stored photometry for this candidate"}</text>}
        <g className="curve-legend" transform="translate(726 38)">{(bands.length ? bands : ["g", "r", "i"]).map((band, index) => <g key={band} className={`band--${band}`} transform={`translate(0 ${index * 24})`}><circle cx="0" cy="0" r="3" /><text x="14" y="4">{band} band</text></g>)}</g>
      </svg>
    </figure>
  );
}
