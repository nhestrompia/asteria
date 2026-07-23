import type { Investigation } from "../api";

type Candidate = NonNullable<Investigation["candidate"]>;
type Match = NonNullable<Investigation["resolution"]>["matches"][number];

type Props = {
  candidate: Candidate;
  matches: Match[];
  selectedId?: string | null;
  highlightedId?: string;
};

const CENTER_X = 360;
const CENTER_Y = 178;
const ARCSEC_SCALE = 4.2;

function offset(candidate: Candidate, match: Match) {
  const ra = match.propagated_ra_deg ?? match.ra_deg;
  const dec = match.propagated_dec_deg ?? match.dec_deg;
  const east = (ra - candidate.ra_deg) * Math.cos(candidate.dec_deg * Math.PI / 180) * 3600;
  const north = (dec - candidate.dec_deg) * 3600;
  return { x: CENTER_X - east * ARCSEC_SCALE, y: CENTER_Y - north * ARCSEC_SCALE };
}

function hashSeed(value: string) {
  return [...value].reduce((seed, character) => ((seed << 5) - seed + character.charCodeAt(0)) >>> 0, 2166136261);
}

function starsFor(value: string) {
  let seed = hashSeed(value);
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: 94 }, (_, index) => ({
    id: index,
    x: 22 + next() * 554,
    y: 20 + next() * 314,
    radius: next() > 0.94 ? 1.35 : next() > 0.72 ? 0.72 : 0.38,
    opacity: 0.22 + next() * 0.6,
  }));
}

export function CounterpartField({ candidate, matches, selectedId, highlightedId }: Props) {
  const stars = starsFor(candidate.source_id);
  return (
    <figure className="finder-chart">
      <header className="plate-heading">
        <h2 id="finder-chart-heading">Finder chart</h2>
        <span>·</span>
        <p>DSS2 Red · ICRS</p>
      </header>
      <svg viewBox="0 0 800 360" role="img" aria-labelledby="finder-chart-heading finder-chart-description">
        <desc id="finder-chart-description">Finder chart centered on {candidate.source_id} with {matches.length} catalog matches inside a 30 arcsecond acquisition field.</desc>
        <rect className="finder-field" x="0" y="0" width="800" height="360" />
        <g aria-hidden="true">{stars.map((star) => <circle key={star.id} className="finder-star" cx={star.x} cy={star.y} r={star.radius} opacity={star.opacity} />)}</g>
        <circle className="finder-search-radius" cx={CENTER_X} cy={CENTER_Y} r={30 * ARCSEC_SCALE} />
        <circle className="finder-uncertainty" cx={CENTER_X} cy={CENTER_Y} r={12 * ARCSEC_SCALE} />
        <g className="finder-candidate" transform={`translate(${CENTER_X} ${CENTER_Y})`}>
          <circle r="4" />
          <line x1="-24" x2="24" /><line y1="-24" y2="24" />
          <line x1="-4" x2="4" y1="-31" y2="-31" /><line x1="-4" x2="4" y1="31" y2="31" />
        </g>
        <text className="finder-candidate-label" x={CENTER_X + 15} y={CENTER_Y + 28}>{candidate.source_id}</text>
        {matches.map((match, index) => {
          const point = offset(candidate, match);
          const selected = match.id === selectedId;
          const sourceClass = match.catalogs.some((catalog) => catalog.toLowerCase().includes("simbad")) ? "is-simbad" : "is-gaia";
          const labelX = point.x + 15;
          const labelY = point.y + (index % 2 === 0 ? -8 : 20);
          return <g key={match.id} className={`finder-match ${sourceClass} ${match.viable ? "is-viable" : "is-outside"} ${selected ? "is-selected" : ""} ${highlightedId === match.id ? "is-highlighted" : ""}`}>
            <circle cx={point.x} cy={point.y} r="8" /><circle cx={point.x} cy={point.y} r="2.25" />
            <text x={labelX} y={labelY}>{match.catalogs[0] ?? "Catalog"}</text>
            <text className="finder-separation" x={labelX} y={labelY + 15}>{match.separation_arcsec?.toFixed(2) ?? "—"}″</text>
          </g>;
        })}
        <g className="finder-legend" transform="translate(616 42)">
          <g transform="translate(0 0)"><line x1="0" x2="16" y1="0" y2="0" /><line x1="8" x2="8" y1="-8" y2="8" /><text x="28" y="4">Fink candidate</text></g>
          <g className="legend-gaia" transform="translate(0 28)"><circle cx="8" cy="0" r="7" /><text x="28" y="4">Gaia source</text></g>
          <g className="legend-simbad" transform="translate(0 56)"><circle cx="8" cy="0" r="7" /><text x="28" y="4">SIMBAD object</text></g>
          <g transform="translate(0 84)"><line className="legend-dashed" x1="-2" x2="18" y1="0" y2="0" /><text x="28" y="4">Search radius (30″)</text></g>
          <g transform="translate(0 112)"><line className="legend-dotted" x1="-2" x2="18" y1="0" y2="0" /><text x="28" y="4">Uncertainty field</text></g>
        </g>
        <g className="finder-scale" transform="translate(26 322)"><text x="21" y="-12">10 arcsec</text><line x1="0" x2={10 * ARCSEC_SCALE} /><line y1="-8" y2="8" /><line x1={10 * ARCSEC_SCALE} x2={10 * ARCSEC_SCALE} y1="-8" y2="8" /></g>
        <g className="finder-compass" transform="translate(765 305)"><text x="0" y="-42">N</text><line x1="4" y1="-31" x2="4" y2="8" /><path d="M0 -25 L4 -31 L8 -25" /><text x="-48" y="12">E</text><line x1="-37" y1="8" x2="4" y2="8" /><path d="M-31 4 L-37 8 L-31 12" /></g>
      </svg>
    </figure>
  );
}
