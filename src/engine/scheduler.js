// scheduler.js
// Greedily places matches into venue x day time intervals. Rounds within a
// sport are processed in order - a round can't start until every real
// (non-walkover) match in that sport's previous round has been placed.
// Different sports/rounds compete for the same shared venue pool on a
// first-come, first-served basis in the order they're submitted.

function parseDayTimeToMinutes(day, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const base = new Date(`${day}T00:00:00`).getTime() / 60000;
  return base + h * 60 + m;
}

function minutesToLabel(absMinutes) {
  const d = new Date(absMinutes * 60000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function subtractInterval(freeList, bs, be) {
  const result = [];
  for (const iv of freeList) {
    if (be <= iv.start || bs >= iv.end) {
      result.push(iv);
      continue;
    }
    if (bs > iv.start) result.push({ start: iv.start, end: Math.min(bs, iv.end) });
    if (be < iv.end) result.push({ start: Math.max(be, iv.start), end: iv.end });
  }
  return result.filter((iv) => iv.end > iv.start);
}

/** Build one free-interval "session" per venue x day row from the Venues sheet. */
export function buildSessions(venues) {
  return venues
    .map((v) => {
      const dayStartAbs = parseDayTimeToMinutes(v.day, v.dayStart);
      const dayEndAbs = parseDayTimeToMinutes(v.day, v.dayEnd);
      let free = [{ start: dayStartAbs, end: dayEndAbs }];
      if (v.breakStart && v.breakEnd) {
        const bs = parseDayTimeToMinutes(v.day, v.breakStart);
        const be = parseDayTimeToMinutes(v.day, v.breakEnd);
        free = subtractInterval(free, bs, be);
      }
      return {
        venueName: v.venueName,
        sport: v.sport,
        day: v.day,
        dayStartAbs,
        free,
      };
    })
    .sort((a, b) => a.dayStartAbs - b.dayStartAbs || a.venueName.localeCompare(b.venueName));
}

export function tournamentStart(sessions) {
  return sessions.length ? Math.min(...sessions.map((s) => s.dayStartAbs)) : 0;
}

// Strip a trailing " (M)"/" (F)" gender suffix so a venue entered once under
// the bare sport name (e.g. "Cricket") still covers matches from both the
// "Cricket (M)" and "Cricket (F)" brackets the engine splits out.
function baseSportName(sportId) {
  return String(sportId || '').replace(/\s*\((M|F)\)$/i, '').trim();
}

function supportsSport(session, sportId) {
  if (session.sport === 'ALL' || session.sport === sportId) return true;
  return session.sport === baseSportName(sportId);
}

function findEarliestSlot(sessions, sportId, duration, earliestPossibleAbs) {
  let best = null;
  for (const session of sessions) {
    if (!supportsSport(session, sportId)) continue;
    for (const iv of session.free) {
      const usableStart = Math.max(iv.start, earliestPossibleAbs);
      if (usableStart + duration <= iv.end) {
        if (
          !best ||
          usableStart < best.usableStart ||
          (usableStart === best.usableStart && session.venueName < best.session.venueName)
        ) {
          best = { session, iv, usableStart };
        }
      }
    }
  }
  return best;
}

function occupy(session, iv, usableStart, duration, buffer) {
  const occupiedEnd = Math.min(usableStart + duration + buffer, iv.end);
  const idx = session.free.indexOf(iv);
  const replacement = [];
  if (usableStart > iv.start) replacement.push({ start: iv.start, end: usableStart });
  if (occupiedEnd < iv.end) replacement.push({ start: occupiedEnd, end: iv.end });
  session.free.splice(idx, 1, ...replacement);
}

/**
 * Schedule a sequence of rounds for one sport against a shared, mutable
 * `sessions` array (as built by buildSessions). Each round is an array of
 * match objects; matches with `isWalkover: true` are skipped (they book no
 * time and don't gate the next round beyond the real matches around them).
 * Returns the Map of matchId -> {venueName, day, startLabel, endLabel,
 * startAbs, endAbs}, a list of unscheduled match ids (venue capacity ran
 * out), and the abs-minute end of the last scheduled round (useful as the
 * `earliestStart` for a stage appended later, e.g. knockout after groups).
 */
export function scheduleRounds(sessions, sportId, rounds, settings, earliestStart) {
  const duration = settings?.durationMinutes ?? 30;
  const buffer = settings?.bufferMinutes ?? 0;
  const scheduled = new Map();
  const unscheduled = [];
  let earliest = earliestStart;

  for (const round of rounds) {
    let maxEnd = earliest;
    const realMatches = round.filter((m) => !m.isWalkover);
    for (const match of realMatches) {
      const slot = findEarliestSlot(sessions, sportId, duration, earliest);
      if (!slot) {
        unscheduled.push(match.id);
        continue;
      }
      const endAbs = slot.usableStart + duration;
      occupy(slot.session, slot.iv, slot.usableStart, duration, buffer);
      scheduled.set(match.id, {
        venueName: slot.session.venueName,
        day: slot.session.day,
        startAbs: slot.usableStart,
        endAbs,
        startLabel: minutesToLabel(slot.usableStart),
        endLabel: minutesToLabel(endAbs),
      });
      if (endAbs > maxEnd) maxEnd = endAbs;
    }
    earliest = maxEnd;
  }

  return { scheduled, unscheduled, lastRoundEnd: earliest };
}

/**
 * Convenience wrapper: schedule several sports' full round lists in one
 * pass, sharing the same venue sessions, each sport starting from the
 * overall tournament start.
 */
export function scheduleAllSports(sessions, sportsRoundsMap, matchSettingsMap) {
  const start = tournamentStart(sessions);
  const allScheduled = new Map();
  const allUnscheduled = [];
  const lastRoundEndBySport = {};

  for (const [sportId, rounds] of Object.entries(sportsRoundsMap)) {
    const { scheduled, unscheduled, lastRoundEnd } = scheduleRounds(
      sessions,
      sportId,
      rounds,
      matchSettingsMap[sportId],
      start
    );
    for (const [id, v] of scheduled) allScheduled.set(id, v);
    allUnscheduled.push(...unscheduled);
    lastRoundEndBySport[sportId] = lastRoundEnd;
  }

  return { scheduled: allScheduled, unscheduled: allUnscheduled, lastRoundEndBySport };
}
