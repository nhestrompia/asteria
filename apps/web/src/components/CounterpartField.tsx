import type { Investigation } from "../api";

type Candidate = NonNullable<Investigation["candidate"]>;
type Match = NonNullable<Investigation["resolution"]>["matches"][number];

type Props = {
  candidate: Candidate;
  matches: Match[];
  selectedId?: string | null;
};

const CENTER_X = 210;
const CENTER_Y = 166;
const ARCSEC_SCALE = 4.55;

function offset(candidate: Candidate, match: Match) {
  const ra = match.propagated_ra_deg ?? match.ra_deg;
  const dec = match.propagated_dec_deg ?? match.dec_deg;
  const east = (ra - candidate.ra_deg) * Math.cos(candidate.dec_deg * Math.PI / 180) * 3600;
  const north = (dec - candidate.dec_deg) * 3600;
  return { east, north, x: CENTER_X - east * ARCSEC_SCALE, y: CENTER_Y - north * ARCSEC_SCALE };
}

export function CounterpartField({ candidate, matches, selectedId }: Props) {
  return (
    <figure className="counterpart-field">
      <div className="counterpart-field__heading">
        <div><p className="eyebrow">Observation plate</p><h2>Counterpart field</h2></div>
        <span>30″ radius</span>
      </div>
      <svg viewBox="0 0 420 350" role="img" aria-label={`Counterpart field centered on ${candidate.source_id} with ${matches.length} catalog matches`}>
        <circle className="counterpart-field__radius" cx={CENTER_X} cy={CENTER_Y} r="136.5" />
        <circle className="counterpart-field__ring" cx={CENTER_X} cy={CENTER_Y} r="91" />
        <circle className="counterpart-field__ring" cx={CENTER_X} cy={CENTER_Y} r="45.5" />
        <line className="counterpart-field__axis" x1="64" x2="356" y1={CENTER_Y} y2={CENTER_Y} />
        <line className="counterpart-field__axis" x1={CENTER_X} x2={CENTER_X} y1="20" y2="312" />
        <g className="counterpart-field__candidate" transform={`translate(${CENTER_X} ${CENTER_Y})`}>
          <circle r="7" />
          <line x1="-18" x2="18" /><line y1="-18" y2="18" />
        </g>
        {matches.map((match, index) => {
          const point = offset(candidate, match);
          const selected = match.id === selectedId;
          const labelY = point.y + (index % 2 === 0 ? -15 : 24);
          return (
            <g key={match.id} className={`counterpart-field__match ${match.viable ? "is-viable" : "is-outside"} ${selected ? "is-selected" : ""}`}>
              {selected ? <rect x={point.x - 7} y={point.y - 7} width="14" height="14" /> : <circle cx={point.x} cy={point.y} r="7" />}
              <line x1={point.x} y1={point.y} x2={point.x + 14} y2={labelY - 4} />
              <text x={point.x + 18} y={labelY}>M{index + 1}</text>
              <text className="counterpart-field__separation" x={point.x + 18} y={labelY + 13}>{match.separation_arcsec?.toFixed(2) ?? "—"}″ · {match.classification ?? "unknown"}</text>
            </g>
          );
        })}
        <text className="counterpart-field__axis-label" x="16" y="170">E</text>
        <text className="counterpart-field__axis-label" x="394" y="170">W</text>
        <text className="counterpart-field__axis-label" x="214" y="14">N</text>
        <text className="counterpart-field__axis-label" x="214" y="334">S</text>
        <text className="counterpart-field__scale" x="74" y="304">30″</text>
        <text className="counterpart-field__scale" x="119" y="273">20″</text>
        <text className="counterpart-field__scale" x="165" y="228">10″</text>
      </svg>
      <figcaption><span><i className="legend-mark legend-mark--candidate" />Alert position</span><span><i className="legend-mark legend-mark--viable" />Viable match</span><span><i className="legend-mark legend-mark--selected" />Selected match</span><span><i className="legend-mark legend-mark--outside" />Outside viability</span></figcaption>
    </figure>
  );
}
