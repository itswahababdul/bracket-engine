import heroCourt from '../assets/hero-court.jpg';

// Decorative signature graphic: a small tournament bracket converging on a
// single champion slot, drawn with the exact same visual grammar as the real
// BracketView (same connector + fade-in classes) so it reads as "the product
// itself", not stock decoration.
function SignatureBracket() {
  const rounds = [
    [10, 46, 82, 118],
    [28, 100],
    [64],
  ];
  const BOX_W = 84;
  const BOX_H = 22;
  const COL_GAP = 34;

  return (
    <svg className="hero-bracket bracket-svg" viewBox="-4 -4 300 132" aria-hidden="true">
      {rounds.map((round, r) => {
        if (r === 0) return null;
        const prevX = (r - 1) * (BOX_W + COL_GAP) + BOX_W;
        const midX = prevX + COL_GAP / 2;
        const thisX = r * (BOX_W + COL_GAP);
        return round.map((y, i) => {
          const yA = rounds[r - 1][2 * i];
          const yB = rounds[r - 1][2 * i + 1];
          const d = `M ${prevX} ${yA + BOX_H / 2} H ${midX} M ${prevX} ${yB + BOX_H / 2} H ${midX} M ${midX} ${yA + BOX_H / 2} V ${yB + BOX_H / 2} M ${midX} ${y + BOX_H / 2} H ${thisX}`;
          return (
            <path
              key={`c-${r}-${i}`}
              d={d}
              className="bracket-connector"
              style={{ animationDelay: `${r * 220}ms` }}
              pathLength={1}
              fill="none"
            />
          );
        });
      })}
      {rounds.map((round, r) =>
        round.map((y, i) => (
          <g
            key={`m-${r}-${i}`}
            className="bracket-match"
            style={{ animationDelay: `${r * 220 + 120}ms` }}
            transform={`translate(${r * (BOX_W + COL_GAP)},${y})`}
          >
            <rect
              width={r === 2 ? BOX_W + 20 : BOX_W}
              height={BOX_H}
              rx={4}
              className={r === 2 ? 'hero-champion-box' : 'match-box'}
            />
            {r < 2 && <line x1={0} y1={BOX_H / 2} x2={BOX_W} y2={BOX_H / 2} className="match-divider" />}
            {r === 2 ? (
              <text x={(BOX_W + 20) / 2} y={BOX_H / 2 + 4} textAnchor="middle" className="hero-champion-label">
                CHAMPION
              </text>
            ) : (
              <>
                <rect width={BOX_W} height={BOX_H / 2} fill="transparent" />
                <text x={8} y={BOX_H / 4 + 4} className="slot-name hero-slot-name">
                  Delegation {i * 2 + 1}
                </text>
                <text x={8} y={(3 * BOX_H) / 4 + 4} className="slot-name hero-slot-name">
                  Delegation {i * 2 + 2}
                </text>
              </>
            )}
          </g>
        ))
      )}
    </svg>
  );
}

const FEATURES = [
  {
    label: 'Delegation-safe draws',
    body: 'Entrants are seeded and drawn so the same delegation avoids meeting itself in round one wherever the bracket allows it.',
  },
  {
    label: 'Scheduled around your venues',
    body: 'Matches are placed into real venue-day windows automatically, respecting match duration, buffers, and lunch or prayer breaks.',
  },
  {
    label: 'One export, fully organised',
    body: 'Download a single workbook with the full schedule, results, and champions — ready to circulate to delegations.',
  },
];

export default function Hero({ children }) {
  return (
    <section className="hero">
      <div className="hero-banner">
        <img src={heroCourt} alt="" className="hero-banner-img" aria-hidden="true" />
        <div className="hero-banner-scrim" aria-hidden="true" />

        <div className="hero-banner-content">
          <p className="hero-eyebrow">Sports at LUMS · Bracket &amp; Schedule Engine</p>
          <h2 className="hero-title">
            From entry list to
            <br />
            <span className="hero-title-accent">finished bracket</span>, automatically.
          </h2>
          <p className="hero-subtitle">
            Upload your entrants and venues, and the engine draws the bracket, schedules every match around your
            courts and grounds, and gives you back one clean workbook — for knockouts and group stages, single
            sports or a full multi-sport day.
          </p>
        </div>

        <div className="hero-bracket-card">
          <p className="hero-bracket-caption">Generated the moment you upload</p>
          <SignatureBracket />
        </div>
      </div>

      <div className="hero-features">
        {FEATURES.map((f) => (
          <div className="hero-feature" key={f.label}>
            <h3>{f.label}</h3>
            <p>{f.body}</p>
          </div>
        ))}
      </div>

      <div className="hero-cta">{children}</div>
    </section>
  );
}
