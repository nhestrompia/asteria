import type { CandidateSummary } from "../api";

type Props = {
  candidates: CandidateSummary[];
};

function project(ra: number, dec: number) {
  return {
    x: 28 + ((360 - ra) / 360) * 424,
    y: 24 + ((90 - dec) / 180) * 172,
  };
}

export function SkyDistribution({ candidates }: Props) {
  return (
    <figure className="sky-distribution">
      <div className="sky-distribution__heading">
        <div>
          <p className="eyebrow">Cached field</p>
          <h2>Sky distribution</h2>
        </div>
        <span className="sky-distribution__count"><strong>{candidates.length}</strong> {candidates.length === 1 ? "fixture" : "fixtures"}</span>
      </div>
      <svg viewBox="0 0 480 220" role="img" aria-label={`Cached anomaly sky distribution showing ${candidates.length} candidates`}>
        <rect className="sky-map__field" x="20" y="16" width="440" height="188" rx="94" />
        {[60, 120, 180, 240, 300].map((ra) => {
          const { x } = project(ra, 0);
          return <line key={ra} className="sky-map__grid" x1={x} x2={x} y1="22" y2="198" />;
        })}
        {[-60, -30, 0, 30, 60].map((dec) => {
          const { y } = project(0, dec);
          return <line key={dec} className="sky-map__grid" x1="24" x2="456" y1={y} y2={y} />;
        })}
        <line className="sky-map__equator" x1="22" x2="458" y1="110" y2="110" />
        {candidates.map((candidate, index) => {
          const point = project(candidate.ra_deg, candidate.dec_deg);
          return (
            <g key={candidate.source_id} className="sky-map__candidate" transform={`translate(${point.x} ${point.y})`}>
              <circle r={5 + (candidate.anomaly_score ?? 0.5) * 5} />
              <line x1="-15" x2="15" />
              <line y1="-15" y2="15" />
              <text x="12" y={index % 2 === 0 ? -10 : 20}>{candidate.source_id}</text>
            </g>
          );
        })}
        <text className="sky-map__axis" x="28" y="217">24h</text>
        <text className="sky-map__axis" x="441" y="217">0h</text>
      </svg>
      <figcaption>Equirectangular ICRS overview of locally available candidates. Marker radius follows the stored anomaly score.</figcaption>
    </figure>
  );
}
