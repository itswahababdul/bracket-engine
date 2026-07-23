import { useMemo } from 'react';

const BOX_W = 200;
const BOX_H = 58;
const COL_GAP = 64;
const ROW_GAP = 20;

function resolveSlot(slot, results, entrantsById) {
  if (!slot) return { label: 'TBD', entrantId: null, sub: '' };
  if (slot.type === 'bye') return { label: 'BYE', entrantId: null, sub: '', isBye: true };
  if (slot.type === 'entrant') {
    return { label: slot.entrant.name, entrantId: slot.entrant.id, sub: slot.entrant.delegation };
  }
  if (slot.type === 'winner') {
    const winnerId = results.get(slot.refMatchId);
    if (!winnerId) return { label: 'TBD', entrantId: null, sub: '' };
    const e = entrantsById.get(winnerId);
    return { label: e?.name ?? 'TBD', entrantId: winnerId, sub: e?.delegation ?? '' };
  }
  return { label: 'TBD', entrantId: null, sub: '' };
}

export default function BracketView({ bracket, results, entrantsById, scheduled, onSetWinner }) {
  const layout = useMemo(() => {
    if (!bracket) return null;
    const positions = []; // positions[round][index] = centerY
    const round0Count = bracket.rounds[0].length;
    positions[0] = bracket.rounds[0].map((_, i) => i * (BOX_H + ROW_GAP) + BOX_H / 2);

    for (let r = 1; r < bracket.rounds.length; r++) {
      positions[r] = bracket.rounds[r].map((_, i) => {
        const a = positions[r - 1][2 * i];
        const b = positions[r - 1][2 * i + 1];
        return (a + b) / 2;
      });
    }

    const height = round0Count * (BOX_H + ROW_GAP);
    const width = bracket.rounds.length * (BOX_W + COL_GAP) + BOX_W;
    return { positions, height, width };
  }, [bracket]);

  if (!bracket || !layout) return null;

  const handleClick = (match, slotInfo) => {
    if (match.isWalkover) return;
    if (!slotInfo.entrantId) return;
    onSetWinner(match.id, slotInfo.entrantId);
  };

  return (
    <div className="bracket-scroll">
      <svg
        className="bracket-svg"
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
      >
        {bracket.rounds.map((round, r) =>
          round.map((match, i) => {
            if (r === 0) return null;
            const xPrevRight = (r - 1) * (BOX_W + COL_GAP) + BOX_W;
            const xThisLeft = r * (BOX_W + COL_GAP);
            const xMid = xPrevRight + COL_GAP / 2;
            const yA = layout.positions[r - 1][2 * i];
            const yB = layout.positions[r - 1][2 * i + 1];
            const yThis = layout.positions[r][i];
            const d = `M ${xPrevRight} ${yA} H ${xMid} M ${xPrevRight} ${yB} H ${xMid} M ${xMid} ${yA} V ${yB} M ${xMid} ${yThis} H ${xThisLeft}`;
            return (
              <path
                key={`c-${match.id}`}
                d={d}
                className="bracket-connector"
                style={{ animationDelay: `${r * 140}ms` }}
                pathLength={1}
                fill="none"
              />
            );
          })
        )}

        {bracket.rounds.map((round, r) => (
          <g key={`round-${r}`}>
            {r === 0 && (
              <text x={r * (BOX_W + COL_GAP)} y={-10} className="round-label">
                {bracket.rounds[0][0]?.roundLabel}
              </text>
            )}
            {round.map((match, i) => {
              const y = layout.positions[r][i] - BOX_H / 2;
              const x = r * (BOX_W + COL_GAP);
              const a = resolveSlot(match.slotA, results, entrantsById);
              const b = resolveSlot(match.slotB, results, entrantsById);
              const winnerId = match.isWalkover ? match.winnerEntrantId : results.get(match.id);
              const sched = scheduled?.get(match.id);
              return (
                <g
                  key={match.id}
                  className="bracket-match"
                  style={{ animationDelay: `${r * 140 + 80}ms` }}
                  transform={`translate(${x},${y})`}
                >
                  {i === 0 && r > 0 && (
                    <text x={0} y={-10} className="round-label">
                      {match.roundLabel}
                    </text>
                  )}
                  <rect width={BOX_W} height={BOX_H} rx={5} className="match-box" />
                  <line x1={0} y1={BOX_H / 2} x2={BOX_W} y2={BOX_H / 2} className="match-divider" />
                  {[
                    { info: a, rowY: 0 },
                    { info: b, rowY: BOX_H / 2 },
                  ].map(({ info, rowY }, si) => {
                    const isWinner = winnerId && info.entrantId === winnerId;
                    const clickable = !match.isWalkover && info.entrantId && !winnerId ? true : !match.isWalkover && info.entrantId;
                    return (
                      <g
                        key={si}
                        transform={`translate(0,${rowY})`}
                        className={`match-slot${clickable ? ' clickable' : ''}${isWinner ? ' winner' : ''}${info.isBye ? ' bye' : ''}`}
                        onClick={() => handleClick(match, info)}
                      >
                        <rect width={BOX_W} height={BOX_H / 2} fill="transparent" />
                        <text x={10} y={BOX_H / 4 + 4} className="slot-name">
                          {info.label}
                        </text>
                      </g>
                    );
                  })}
                  {match.clash && (
                    <title>{`Same-delegation clash: ${match.clash.delegation} (could not be avoided by re-draw)`}</title>
                  )}
                  {match.clash && <circle cx={BOX_W - 10} cy={8} r={4} className="clash-dot" />}
                  {sched && (
                    <text x={0} y={BOX_H + 12} className="slot-time">
                      {sched.day} · {sched.startLabel}–{sched.endLabel} · {sched.venueName}
                    </text>
                  )}
                  {match.isWalkover && (
                    <text x={0} y={BOX_H + 12} className="slot-time">
                      Walkover — no slot needed
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
