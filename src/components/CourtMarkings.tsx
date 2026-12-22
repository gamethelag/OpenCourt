// Badminton court lines to real proportions (metres), drawn landscape with the
// net across the middle. The SVG stretches to fill its box; lines keep a constant
// width however the box is shaped.

const L = 13.4; // length
const W = 6.1; // doubles width
const NET = L / 2;
const SINGLES = 0.46; // singles sideline, in from each doubles sideline
const LONG_DOUBLES = 0.76; // doubles long service line, in from each back line
const SHORT = 1.98; // short service line, from the net

export function CourtMarkings() {
  const lines: [number, number, number, number][] = [
    // singles sidelines
    [0, SINGLES, L, SINGLES],
    [0, W - SINGLES, L, W - SINGLES],
    // doubles long service lines
    [LONG_DOUBLES, 0, LONG_DOUBLES, W],
    [L - LONG_DOUBLES, 0, L - LONG_DOUBLES, W],
    // short service lines
    [NET - SHORT, 0, NET - SHORT, W],
    [NET + SHORT, 0, NET + SHORT, W],
    // centre lines, from short service line to back line
    [0, W / 2, NET - SHORT, W / 2],
    [NET + SHORT, W / 2, L, W / 2],
  ];
  return (
    <svg className="court-markings" viewBox={`0 0 ${L} ${W}`} preserveAspectRatio="none" aria-hidden>
      <rect x="0" y="0" width={L} height={W} className="court-line" fill="none" />
      {lines.map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="court-line" />
      ))}
      <line x1={NET} y1={-0.2} x2={NET} y2={W + 0.2} className="court-net-line" />
    </svg>
  );
}
