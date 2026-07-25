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

// A match's gender/base sport is read off either slot's entrant (both sides
// of a real match always share it; a placeholder "winner of..." match has no
// entrant yet, so its own m.sport - which already carries the gender suffix
// this engine adds - is used instead).
function matchGender(m, entrantsById) {
  const a = m.slotA?.type === 'entrant' ? m.slotA.entrant : null;
  const b = m.slotB?.type === 'entrant' ? m.slotB.entrant : null;
  const gender = a?.gender || b?.gender;
  if (gender) return gender;
  const suffixed = /\((M|F)\)$/i.exec(m.sport || '');
  return suffixed ? suffixed[1].toUpperCase() : '';
}

function genderLabel(g) {
  return g === 'M' ? 'Male' : g === 'F' ? 'Female' : '';
}

// Sort rows so male entries lead, then female, then ungendered/mixed sports
// — the arrangement asked for so male and female results can be read (or
// printed) as separate blocks rather than interleaved. Original relative
// order (sport, round, match id) is preserved within each block.
function byGenderBlock(rows) {
  const rank = { Male: 0, Female: 1, '': 2 };
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => (rank[x.row.Gender] - rank[y.row.Gender]) || (x.i - y.i))
    .map(({ row }) => row);
}

export function buildScheduleRows(allMatches, scheduled, unscheduled, results, entrantsById) {
  const rows = [];
  for (const m of allMatches) {
    const sched = scheduled.get(m.id);
    const isUnscheduled = unscheduled.includes(m.id);
    rows.push({
      Gender: genderLabel(matchGender(m, entrantsById)),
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
  return byGenderBlock(rows);
}

export function buildResultsRows(allMatches, results, entrantsById) {
  const rows = allMatches
    .filter((m) => !m.isWalkover)
    .map((m) => ({
      Gender: genderLabel(matchGender(m, entrantsById)),
      Sport: m.sport,
      Stage: m.stage === 'group' ? `Group ${String.fromCharCode(65 + m.group)}` : m.roundLabel,
      MatchId: m.id,
      EntrantA: slotLabel(m.slotA, results, entrantsById),
      EntrantB: slotLabel(m.slotB, results, entrantsById),
      Winner: results.get(m.id) ? entrantsById.get(results.get(m.id))?.name ?? '' : 'Not yet recorded',
      DelegationClash: m.clash ? `⚠ ${m.clash.delegation}` : '',
    }));
  return byGenderBlock(rows);
}

export function buildChampionsRows(sportsData, results, entrantsById) {
  const rows = sportsData.map((sport) => {
    const suffixed = /\((M|F)\)$/i.exec(sport.sportId || '');
    const gender = genderLabel(suffixed ? suffixed[1].toUpperCase() : '');
    const knockout = sport.knockoutBracket;
    if (!knockout) return { Gender: gender, Sport: sport.sportId, Champion: 'Not decided yet' };
    const finalMatch = knockout.rounds[knockout.rounds.length - 1][0];
    const winnerId = finalMatch.isWalkover ? finalMatch.winnerEntrantId : results.get(finalMatch.id);
    return {
      Gender: gender,
      Sport: sport.sportId,
      Champion: winnerId ? entrantsById.get(winnerId)?.name ?? 'Not yet recorded' : 'Not yet recorded',
    };
  });
  return byGenderBlock(rows);
}
