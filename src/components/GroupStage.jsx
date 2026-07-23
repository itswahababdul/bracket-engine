import { useMemo, useState } from 'react';

function groupLetter(i) {
  return String.fromCharCode(65 + i);
}

export default function GroupStage({ groupStage, scheduled, results, advancePerGroup, onSetWinner, onGenerateKnockout, knockoutGenerated }) {
  const [selected, setSelected] = useState(() => new Set());

  const standings = useMemo(() => {
    return groupStage.groups.map((g) => {
      const wins = new Map(g.entrants.map((e) => [e.id, 0]));
      g.matchdays.flat().forEach((m) => {
        const winnerId = results.get(m.id);
        if (winnerId && wins.has(winnerId)) wins.set(winnerId, wins.get(winnerId) + 1);
      });
      const rows = g.entrants
        .map((e) => ({ entrant: e, wins: wins.get(e.id) ?? 0 }))
        .sort((a, b) => b.wins - a.wins);
      return rows;
    });
  }, [groupStage, results]);

  const toggle = (entrantId, groupIndex) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const key = entrantId;
      if (next.has(key)) {
        next.delete(key);
      } else {
        const currentInGroup = groupStage.groups[groupIndex].entrants.filter((e) => next.has(e.id)).length;
        if (currentInGroup >= advancePerGroup) return prev; // full
        next.add(key);
      }
      return next;
    });
  };

  const perGroupCounts = groupStage.groups.map((g) => g.entrants.filter((e) => selected.has(e.id)).length);
  const readyToGenerate = perGroupCounts.every((c) => c === advancePerGroup) && !knockoutGenerated;

  const handleGenerate = () => {
    const qualifiers = groupStage.groups.flatMap((g) => g.entrants.filter((e) => selected.has(e.id)));
    onGenerateKnockout(qualifiers);
  };

  return (
    <div className="group-stage">
      {groupStage.unresolvedClashes.length > 0 && (
        <div className="clash-banner">
          {groupStage.unresolvedClashes.length} group{groupStage.unresolvedClashes.length > 1 ? 's' : ''} could not
          fully avoid a same-delegation pairing (delegation too large relative to group size).
        </div>
      )}
      <div className="group-grid">
        {groupStage.groups.map((g, gi) => (
          <div className="group-card" key={gi}>
            <h3>Group {groupLetter(gi)}</h3>
            <table className="standings-table">
              <thead>
                <tr>
                  <th>Entrant</th>
                  <th>Delegation</th>
                  <th>Wins</th>
                  <th>Advance</th>
                </tr>
              </thead>
              <tbody>
                {standings[gi].map(({ entrant, wins }) => (
                  <tr key={entrant.id}>
                    <td>{entrant.name}</td>
                    <td className="dim">{entrant.delegation}</td>
                    <td>{wins}</td>
                    <td>
                      <input
                        type="checkbox"
                        disabled={knockoutGenerated}
                        checked={selected.has(entrant.id)}
                        onChange={() => toggle(entrant.id, gi)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="group-hint">
              {perGroupCounts[gi]}/{advancePerGroup} selected to advance
            </p>
            <div className="matchday-list">
              {g.matchdays.map((matchday, di) => (
                <div className="matchday" key={di}>
                  <span className="matchday-label">Matchday {di + 1}</span>
                  {matchday.map((m) => {
                    const sched = scheduled?.get(m.id);
                    const winnerId = results.get(m.id);
                    return (
                      <div key={m.id} className={`fixture${m.clash ? ' fixture-clash' : ''}`}>
                        <button
                          className={`fixture-side${winnerId === m.slotA.entrant.id ? ' winner' : ''}`}
                          onClick={() => onSetWinner(m.id, m.slotA.entrant.id)}
                        >
                          {m.slotA.entrant.name}
                        </button>
                        <span className="fixture-vs">vs</span>
                        <button
                          className={`fixture-side${winnerId === m.slotB.entrant.id ? ' winner' : ''}`}
                          onClick={() => onSetWinner(m.id, m.slotB.entrant.id)}
                        >
                          {m.slotB.entrant.name}
                        </button>
                        <span className="fixture-time">
                          {sched ? `${sched.day} ${sched.startLabel}–${sched.endLabel} · ${sched.venueName}` : 'unscheduled'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button className="btn btn-gold" disabled={!readyToGenerate} onClick={handleGenerate}>
        {knockoutGenerated ? 'Knockout stage generated' : 'Generate knockout stage from selected qualifiers'}
      </button>
    </div>
  );
}
