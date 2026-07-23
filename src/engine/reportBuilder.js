// reportBuilder.js
// Flattens the in-memory tournament state (brackets, group stages,
// schedule, recorded results) into plain row objects ready to hand to
// xlsxIO's workbookFromSheets for export.

function slotLabel(slot, results, entrantsById) {
  if (!slot) return 'TBD';
  if (slot.type === 'bye') return 'BYE';
  if (slot.type === 'entrant') return slot.entrant.name;
  if (slot.type === 'winner') {
    const winnerId = results.get(slot.refMatchId);
    return winnerId ? entrantsById.get(winnerId)?.name ?? 'TBD' : 'TBD';
  }
  return 'TBD';
}

export function buildScheduleRows(allMatches, scheduled, unscheduled, results, entrantsById) {
  const rows = [];
  for (const m of allMatches) {
    const sched = scheduled.get(m.id);
    const isUnscheduled = unscheduled.includes(m.id);
    rows.push({
      Day: m.isWalkover ? '' : sched?.day ?? (isUnscheduled ? 'UNSCHEDULED' : ''),
      StartTime: m.isWalkover ? '' : sched?.startLabel ?? '',
      EndTime: m.isWalkover ? '' : sched?.endLabel ?? '',
      Sport: m.sport,
      Stage: m.stage === 'group' ? `Group ${String.fromCharCode(65 + m.group)} · Matchday ${m.matchday + 1}` : m.roundLabel,
      Venue: m.isWalkover ? 'Walkover' : sched?.venueName ?? (isUnscheduled ? 'NEEDS MORE VENUE CAPACITY' : ''),
      MatchId: m.id,
      EntrantA: slotLabel(m.slotA, results, entrantsById),
      EntrantB: slotLabel(m.slotB, results, entrantsById),
      Winner: m.isWalkover
        ? entrantsById.get(m.winnerEntrantId)?.name ?? ''
        : results.get(m.id)
        ? entrantsById.get(results.get(m.id))?.name ?? ''
        : '',
      DelegationClash: m.clash ? `⚠ ${m.clash.delegation}` : '',
    });
  }
  return rows;
}

export function buildResultsRows(allMatches, results, entrantsById) {
  return allMatches
    .filter((m) => !m.isWalkover)
    .map((m) => ({
      Sport: m.sport,
      Stage: m.stage === 'group' ? `Group ${String.fromCharCode(65 + m.group)}` : m.roundLabel,
      MatchId: m.id,
      EntrantA: slotLabel(m.slotA, results, entrantsById),
      EntrantB: slotLabel(m.slotB, results, entrantsById),
      Winner: results.get(m.id) ? entrantsById.get(results.get(m.id))?.name ?? '' : 'Not yet recorded',
      DelegationClash: m.clash ? `⚠ ${m.clash.delegation}` : '',
    }));
}

export function buildChampionsRows(sportsData, results, entrantsById) {
  return sportsData.map((sport) => {
    const knockout = sport.knockoutBracket;
    if (!knockout) return { Sport: sport.sportId, Champion: 'Not decided yet' };
    const finalMatch = knockout.rounds[knockout.rounds.length - 1][0];
    const winnerId = finalMatch.isWalkover ? finalMatch.winnerEntrantId : results.get(finalMatch.id);
    return {
      Sport: sport.sportId,
      Champion: winnerId ? entrantsById.get(winnerId)?.name ?? 'Not yet recorded' : 'Not yet recorded',
    };
  });
}
