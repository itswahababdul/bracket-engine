import { buildBracketSkeleton, nextPow2 } from '../src/engine/bracketSizing.js';
import { buildKnockoutBracket, buildGroupStage, resetMatchCounter } from '../src/engine/bracketBuilder.js';
import { buildSessions, scheduleRounds, tournamentStart } from '../src/engine/scheduler.js';

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exitCode = 1;
  } else {
    console.log('ok  :', msg);
  }
}

// --- 1. Bracket sizing ---
assert(nextPow2(1) === 8, 'nextPow2(1) === 8');
assert(nextPow2(9) === 16, 'nextPow2(9) === 16');
assert(nextPow2(16) === 16, 'nextPow2(16) === 16');
assert(nextPow2(33) === 64, 'nextPow2(33) === 64');
try {
  nextPow2(65);
  assert(false, 'nextPow2(65) should throw');
} catch {
  assert(true, 'nextPow2(65) throws as expected');
}

const skel = buildBracketSkeleton(12);
assert(skel.bracketSize === 16, '12 entrants -> bracket size 16');
assert(skel.numByes === 4, '12 entrants -> 4 byes');
assert(skel.numRounds === 4, '16-bracket -> 4 rounds');

// --- 2. Delegation-safe knockout draw, heavy imbalance ---
resetMatchCounter();
function makeEntrants(spec) {
  // spec: {DELEGATION: count}
  const out = [];
  let n = 0;
  for (const [deleg, count] of Object.entries(spec)) {
    for (let i = 0; i < count; i++) {
      n += 1;
      out.push({ id: `E${n}`, sport: 'TestSport', delegation: deleg, name: `${deleg}-${i + 1}`, seed: null });
    }
  }
  return out;
}

const entrants = makeEntrants({ SDSB: 5, SBASSE: 3, MGSHSS: 2, LAW: 2 }); // 12 entrants
const bracket = buildKnockoutBracket('TestSport', entrants);
assert(bracket.entrantCount === 12, 'built bracket has 12 entrants');
assert(bracket.rounds[0].length === 8, 'round 0 has 8 matches (16-slot bracket)');
const byeCount = bracket.rounds[0].filter((m) => m.isWalkover).length;
assert(byeCount === 4, 'round 0 has exactly 4 walkovers');
console.log('   unresolved clashes:', bracket.unresolvedClashes.length, 'resolved:', bracket.resolvedClashCount);
assert(bracket.unresolvedClashes.length <= 1, 'at most 1 unavoidable clash for a 5/12 delegation');

// every real match should be checked; log any clashes
const realMatches = bracket.rounds[0].filter((m) => !m.isWalkover);
const clashCount = realMatches.filter((m) => m.slotA.entrant.delegation === m.slotB.entrant.delegation).length;
assert(clashCount === bracket.unresolvedClashes.length, 'clash count matches unresolvedClashes length');

// --- 3. Extreme imbalance: one delegation >50% ---
resetMatchCounter();
const skewed = makeEntrants({ SDSB: 10, SBASSE: 2 }); // 12 entrants, SDSB dominant
const skewedBracket = buildKnockoutBracket('Skewed', skewed);
console.log('   skewed unresolved clashes:', skewedBracket.unresolvedClashes.length);
assert(skewedBracket.unresolvedClashes.length > 0, 'heavily skewed delegation produces a flagged, unavoidable clash');

// --- 4. Round structure sanity: total matches = bracketSize - 1 (minus byes, which are still "matches") ---
let totalMatches = 0;
bracket.rounds.forEach((r) => (totalMatches += r.length));
assert(totalMatches === bracket.bracketSize - 1, 'total match count == bracketSize - 1 across all rounds');

// --- 5. Group stage ---
resetMatchCounter();
const groupEntrants = makeEntrants({ SDSB: 4, SBASSE: 4, MGSHSS: 4, LAW: 4 }); // 16 entrants
const groupStage = buildGroupStage('GroupSport', groupEntrants, 4);
assert(groupStage.groups.length === 4, '16 entrants / group size 4 -> 4 groups');
groupStage.groups.forEach((g) => assert(g.entrants.length === 4, `group ${g.groupIndex} has 4 entrants`));
const totalGroupMatches = groupStage.groups.reduce((sum, g) => sum + g.matchdays.flat().length, 0);
assert(totalGroupMatches === 4 * 6, 'each 4-team group round-robin has 6 matches (24 total)');

// --- 6. Scheduler ---
const venues = [
  { venueName: 'Court 1', sport: 'TestSport', day: '2026-09-01', dayStart: '09:00', dayEnd: '18:00', breakStart: '13:00', breakEnd: '14:00' },
  { venueName: 'Court 2', sport: 'TestSport', day: '2026-09-01', dayStart: '09:00', dayEnd: '18:00', breakStart: '', breakEnd: '' },
];
const sessions = buildSessions(venues);
const start = tournamentStart(sessions);
const settings = { durationMinutes: 40, bufferMinutes: 10 };
const { scheduled, unscheduled } = scheduleRounds(sessions, 'TestSport', bracket.rounds, settings, start);

assert(scheduled.size === realMatches.length + (bracket.rounds.slice(1).reduce((s, r) => s + r.filter(m=>!m.isWalkover).length, 0)), 'every real match across all rounds got scheduled or accounted for');
assert(unscheduled.length === 0, 'nothing unscheduled with ample 2-court, 9-hour day capacity');

// check no double-booking: sort scheduled entries per venue+day, ensure non-overlap
const byVenue = new Map();
for (const [, s] of scheduled) {
  const key = `${s.venueName}|${s.day}`;
  if (!byVenue.has(key)) byVenue.set(key, []);
  byVenue.get(key).push(s);
}
let overlapFound = false;
for (const list of byVenue.values()) {
  list.sort((a, b) => a.startAbs - b.startAbs);
  for (let i = 1; i < list.length; i++) {
    if (list[i].startAbs < list[i - 1].endAbs) overlapFound = true;
  }
}
assert(!overlapFound, 'no two matches overlap on the same venue');

// check break window respected (no match starts inside 13:00-14:00 on Court 1)
let breakViolation = false;
for (const [, s] of scheduled) {
  if (s.venueName !== 'Court 1') continue;
  const [h, m] = s.startLabel.split(':').map(Number);
  const mins = h * 60 + m;
  if (mins >= 13 * 60 && mins < 14 * 60) breakViolation = true;
}
assert(!breakViolation, 'no match starts during the lunch break window');

// check round dependency: round 1 matches all start at/after round 0's real matches end
const round0End = Math.max(...bracket.rounds[0].filter(m=>!m.isWalkover).map((m) => scheduled.get(m.id).endAbs));
const round1Starts = bracket.rounds[1].filter(m=>!m.isWalkover).map((m) => scheduled.get(m.id).startAbs);
assert(round1Starts.every((s) => s >= round0End), 'round 1 matches all start after round 0 fully ends');

// --- 7. Two-phase Group -> Knockout scheduling ---
resetMatchCounter();
const gkVenues = [
  { venueName: 'Court 1', sport: 'GroupSport', day: '2026-09-01', dayStart: '08:00', dayEnd: '20:00', breakStart: '', breakEnd: '' },
  { venueName: 'Court 1', sport: 'GroupSport', day: '2026-09-02', dayStart: '08:00', dayEnd: '20:00', breakStart: '', breakEnd: '' },
];
const gkSessions = buildSessions(gkVenues);
const gkStart = tournamentStart(gkSessions);
const gkEntrants = makeEntrants({ SDSB: 4, SBASSE: 4, MGSHSS: 4, LAW: 4 });
const gkGroupStage = buildGroupStage('GroupSport', gkEntrants, 4);
const maxMd = Math.max(...gkGroupStage.groups.map((g) => g.matchdays.length));
const gkGroupRounds = [];
for (let d = 0; d < maxMd; d++) gkGroupRounds.push(gkGroupStage.groups.flatMap((g) => g.matchdays[d] || []));
const gkSettings = { durationMinutes: 30, bufferMinutes: 5 };
const groupResult = scheduleRounds(gkSessions, 'GroupSport', gkGroupRounds, gkSettings, gkStart);
assert(groupResult.unscheduled.length === 0, 'group stage fully scheduled on 1 court over 2 days');

const qualifiers = gkGroupStage.groups.flatMap((g) => g.entrants.slice(0, 2)); // top 2 "advance" per group
const gkKnockout = buildKnockoutBracket('GroupSport', qualifiers);
assert(gkKnockout.entrantCount === 8, '4 groups x 2 qualifiers = 8-entrant knockout stage');
const knockoutResult = scheduleRounds(gkSessions, 'GroupSport', gkKnockout.rounds, gkSettings, groupResult.lastRoundEnd);
assert(knockoutResult.unscheduled.length === 0, 'knockout stage fully scheduled after group stage');

const allGroupEnds = [...groupResult.scheduled.values()].map((s) => s.endAbs);
const allKnockoutStarts = [...knockoutResult.scheduled.values()].map((s) => s.startAbs);
assert(
  Math.min(...allKnockoutStarts) >= Math.max(...allGroupEnds),
  'every knockout-stage match starts after every group-stage match ends'
);

console.log('\nSmoke test complete.');
