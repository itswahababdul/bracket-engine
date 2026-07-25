// bracketBuilder.js
// Turns a flat list of entrants for one sport into a full set of Match
// objects: round-1 real matches + walkovers, and placeholder matches for
// every later round ("Winner of Match X vs Winner of Match Y"), or - for
// group formats - group-stage matchday fixtures plus a knockout stage
// skeleton built from qualifiers once they're chosen.

import { buildBracketSkeleton, roundLabel } from './bracketSizing.js';
import { assignRanks, repairRound1Clashes, assignGroups } from './delegationDraw.js';
import { generateRoundRobin } from './roundRobin.js';

let matchCounter = 0;
function nextMatchId(sportId) {
  matchCounter += 1;
  return `${sportId}-M${matchCounter}`;
}

/**
 * Build a full knockout bracket (all rounds) from a flat entrant list.
 * Round 0 is the delegation-safe, bye-aware, clash-repaired draw. Every
 * later round is generated as placeholder matches referencing the winners
 * of the two feeder matches from the round before.
 */
export function buildKnockoutBracket(sportId, entrants) {
  const { entrantCount, bracketSize, numByes, numRounds, seedOrder } = buildBracketSkeleton(
    entrants.length
  );
  const { rankToEntrant, seededRanks } = assignRanks(entrants);
  const { slots, clashes, resolvedCount } = repairRound1Clashes({
    seedOrder,
    rankToEntrant,
    entrantCount,
    seededRanks,
  });

  const rounds = [];

  // Round 0: real slots from the draw.
  const round0 = [];
  for (let i = 0; i < slots.length; i += 2) {
    const a = slots[i];
    const b = slots[i + 1];
    const isWalkover = a.type === 'bye' || b.type === 'bye';
    // A field much smaller than the mandatory 8/16/32/64 floor (e.g. a
    // 2-3 entrant single-gender bracket) can leave a round-1 slot with BYEs
    // on both sides - there's no entrant in it at all, not even by walkover.
    const bothBye = a.type === 'bye' && b.type === 'bye';
    const match = {
      id: nextMatchId(sportId),
      sport: sportId,
      round: 0,
      roundLabel: roundLabel(0, numRounds),
      slotA: a.type === 'entrant' ? { type: 'entrant', entrant: a.entrant } : { type: 'bye' },
      slotB: b.type === 'entrant' ? { type: 'entrant', entrant: b.entrant } : { type: 'bye' },
      isWalkover,
      bothBye,
      winnerEntrantId: bothBye ? null : isWalkover ? (a.type === 'entrant' ? a.entrant.id : b.entrant.id) : null,
      clash:
        !isWalkover && a.entrant.delegation === b.entrant.delegation
          ? { delegation: a.entrant.delegation, unavoidable: true }
          : null,
    };
    round0.push(match);
  }
  rounds.push(round0);

  // Rounds 1..numRounds-1: placeholders referencing the previous round's matches.
  for (let r = 1; r < numRounds; r++) {
    const prev = rounds[r - 1];
    const thisRound = [];
    for (let i = 0; i < prev.length; i += 2) {
      thisRound.push({
        id: nextMatchId(sportId),
        sport: sportId,
        round: r,
        roundLabel: roundLabel(r, numRounds),
        slotA: { type: 'winner', refMatchId: prev[i].id },
        slotB: { type: 'winner', refMatchId: prev[i + 1].id },
        isWalkover: false,
        winnerEntrantId: null,
        clash: null,
      });
    }
    rounds.push(thisRound);
  }

  return {
    sportId,
    format: 'Knockout',
    entrantCount,
    bracketSize,
    numByes,
    numRounds,
    rounds,
    unresolvedClashes: clashes,
    resolvedClashCount: resolvedCount,
  };
}

/**
 * Build the group stage for a sport: delegation-spread groups plus
 * round-robin fixtures (as matchdays) inside each group.
 */
export function buildGroupStage(sportId, entrants, groupSize) {
  const numGroups = Math.max(1, Math.round(entrants.length / groupSize));
  const { groups, clashes } = assignGroups(entrants, numGroups);

  const groupData = groups.map((group, gi) => {
    const matchdays = generateRoundRobin(group).map((matchday, di) =>
      matchday.map(([a, b]) => ({
        id: nextMatchId(sportId),
        sport: sportId,
        stage: 'group',
        group: gi,
        matchday: di,
        slotA: { type: 'entrant', entrant: a },
        slotB: { type: 'entrant', entrant: b },
        isWalkover: false,
        winnerEntrantId: null,
        clash: a.delegation === b.delegation ? { delegation: a.delegation, unavoidable: true } : null,
      }))
    );
    return { groupIndex: gi, entrants: group, matchdays };
  });

  return { sportId, groups: groupData, unresolvedClashes: clashes };
}

/** Reset the module-level id counter (used in tests / re-generation). */
export function resetMatchCounter() {
  matchCounter = 0;
}
