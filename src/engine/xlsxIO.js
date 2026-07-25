// xlsxIO.js
// All SheetJS (xlsx) touchpoints live here: reading the uploaded input
// workbook, building the downloadable blank template, and writing out
// generic result workbooks.

import * as XLSX from 'xlsx';

// Only Entrants is required from the uploaded workbook now — venues and
// per-sport match settings are configured inside the app (see
// VenueSetup/SportSettings). Venues/MatchSettings sheets are still read if
// present, purely so an old-style full template can be uploaded to pre-fill
// those in-app screens instead of typing everything from scratch.
const REQUIRED_SHEETS = ['Entrants'];

// Gender suffix the engine appends to a bare sport name (e.g. "Cricket")
// when an Entrants row carries a Gender value, so it draws/schedules as its
// own bracket. Recognises common shorthand so people don't have to match a
// spec exactly.
const GENDER_MAP = {
  m: 'M', male: 'M', men: 'M', man: 'M', boys: 'M', boy: 'M',
  f: 'F', female: 'F', women: 'F', woman: 'F', girls: 'F', girl: 'F', w: 'F',
};

function normalizeGender(value) {
  const key = String(value || '').trim().toLowerCase();
  return GENDER_MAP[key] || '';
}

/** "Cricket" + "M" -> "Cricket (M)". Sport already carrying its own
 *  "(M)"/"(F)" suffix (the old single-sheet workflow) is left untouched. */
function withGenderSuffix(sport, gender) {
  if (!gender) return sport;
  if (/\((M|F)\)$/i.test(sport)) return sport;
  return `${sport} (${gender})`;
}

/** Strip a suffix this module added, to look up MatchSettings/Venues rows
 *  that were entered once under the bare sport name. */
export function baseSportName(sportId) {
  return String(sportId || '').replace(/\s*\((M|F)\)$/i, '').trim();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function normalizeDay(value) {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  }
  const s = String(value || '').trim();
  // Accept YYYY-MM-DD directly.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Try to parse anything else Date() understands (e.g. "Aug 1 2026").
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return '';
}

function normalizeTime(value) {
  if (value instanceof Date) {
    return `${pad2(value.getHours())}:${pad2(value.getMinutes())}`;
  }
  if (typeof value === 'number') {
    // Excel time-of-day fraction (0.5 = 12:00).
    const totalMinutes = Math.round(value * 24 * 60);
    return `${pad2(Math.floor(totalMinutes / 60) % 24)}:${pad2(totalMinutes % 60)}`;
  }
  const s = String(value || '').trim();
  if (/^\d{1,2}:\d{2}$/.test(s)) {
    const [h, m] = s.split(':').map(Number);
    return `${pad2(h)}:${pad2(m)}`;
  }
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)$/);
  if (ampm) {
    let h = Number(ampm[1]) % 12;
    if (/pm/i.test(ampm[3])) h += 12;
    return `${pad2(h)}:${pad2(Number(ampm[2]))}`;
  }
  return '';
}

/** Parse an Entrants-sheet row array into engine-ready entrant records. */
function parseEntrantsRows(entrantsRaw) {
  const errors = [];
  const entrants = [];
  entrantsRaw.forEach((row, i) => {
    const baseSport = String(row.Sport || '').trim();
    const delegation = String(row.Delegation || '').trim();
    const name = String(row.TeamName || '').trim();
    if (!baseSport || !delegation || !name) {
      errors.push(`Entrants row ${i + 2}: Sport, Delegation and TeamName are all required — row skipped`);
      return;
    }
    const genderRaw = row.Gender;
    const gender = normalizeGender(genderRaw);
    if (genderRaw && !gender) {
      errors.push(
        `Entrants row ${i + 2}: Gender "${genderRaw}" not recognised (use M/F, Male/Female, Boys/Girls) — treated as ungendered`
      );
    }
    const sport = withGenderSuffix(baseSport, gender);
    const seedRaw = row.Seed;
    const seed = seedRaw === '' || seedRaw == null ? null : Number(seedRaw);
    entrants.push({
      id: `E${i + 1}`,
      sport,
      baseSport: baseSportName(sport),
      gender,
      delegation,
      name,
      seed: Number.isNaN(seed) ? null : seed,
    });
  });
  const sportsInEntrants = [...new Set(entrants.map((e) => e.sport))];
  return { entrants, sportsInEntrants, errors };
}

/** Parse a Venues-sheet row array (VenueName/Sport/Day/DayStart/DayEnd/BreakStart/BreakEnd). */
export function parseVenuesRows(venuesRaw) {
  const errors = [];
  const venues = [];
  venuesRaw.forEach((row, i) => {
    const venueName = String(row.VenueName || '').trim();
    const sport = String(row.Sport || '').trim() || 'ALL';
    const day = normalizeDay(row.Day);
    const dayStart = normalizeTime(row.DayStart);
    const dayEnd = normalizeTime(row.DayEnd);
    const breakStart = row.BreakStart ? normalizeTime(row.BreakStart) : '';
    const breakEnd = row.BreakEnd ? normalizeTime(row.BreakEnd) : '';
    if (!venueName || !day || !dayStart || !dayEnd) {
      errors.push(`Venues row ${i + 2}: VenueName, Day, DayStart and DayEnd are all required — row skipped`);
      return;
    }
    venues.push({ venueName, sport, day, dayStart, dayEnd, breakStart, breakEnd });
  });
  return { venues, errors };
}

/** Parse a MatchSettings-sheet row array into a {sport: settings} map, keyed exactly as typed
 *  in the sheet (normally the bare sport name, e.g. "Cricket" not "Cricket (M)"). No defaulting
 *  or fallback here — that's applied later, once the app knows every sport actually in play. */
export function parseSettingsRows(settingsRaw) {
  const matchSettings = {};
  settingsRaw.forEach((row) => {
    const sport = String(row.Sport || '').trim();
    if (!sport) return;
    matchSettings[sport] = {
      durationMinutes: Number(row.MatchDurationMinutes) || 30,
      bufferMinutes: Number(row.BufferMinutes) || 0,
      format: String(row.Format || 'Knockout').trim() || 'Knockout',
      groupSize: Number(row.GroupSize) || 4,
      advancePerGroup: Number(row.AdvancePerGroup) || 2,
    };
  });
  return matchSettings;
}

/** Default settings applied to any sport the app doesn't have an explicit configuration for. */
export const DEFAULT_SPORT_SETTINGS = {
  durationMinutes: 30,
  bufferMinutes: 5,
  format: 'Knockout',
  groupSize: 4,
  advancePerGroup: 2,
};

/** Parse the uploaded input workbook. Only the Entrants sheet is required — Venues and
 *  MatchSettings are read too if present (so an old-style full template can still be
 *  uploaded), but their absence is no longer an error: venues and match settings are
 *  configured inside the app after entrants are parsed. */
export function parseInputWorkbook(arrayBuffer) {
  let wb;
  try {
    wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  } catch (e) {
    return { entrants: [], venues: [], matchSettings: {}, sportsInEntrants: [], errors: [`Could not read file: ${e.message}`] };
  }

  const errors = [];
  for (const name of REQUIRED_SHEETS) {
    if (!wb.Sheets[name]) errors.push(`Missing required sheet: "${name}"`);
  }
  if (errors.length) return { entrants: [], venues: [], matchSettings: {}, sportsInEntrants: [], errors };

  const entrantsRaw = XLSX.utils.sheet_to_json(wb.Sheets.Entrants, { defval: '' });
  const { entrants, sportsInEntrants, errors: entrantErrors } = parseEntrantsRows(entrantsRaw);
  errors.push(...entrantErrors);

  let venues = [];
  if (wb.Sheets.Venues) {
    const venuesRaw = XLSX.utils.sheet_to_json(wb.Sheets.Venues, { defval: '' });
    const parsedVenues = parseVenuesRows(venuesRaw);
    venues = parsedVenues.venues;
    errors.push(...parsedVenues.errors);
  }

  let matchSettings = {};
  if (wb.Sheets.MatchSettings) {
    const settingsRaw = XLSX.utils.sheet_to_json(wb.Sheets.MatchSettings, { defval: '' });
    matchSettings = parseSettingsRows(settingsRaw);
  }

  return { entrants, venues, matchSettings, sportsInEntrants, errors };
}

/** Build a workbook from a plain object of {SheetName: [rowObject, ...]}. */
export function workbookFromSheets(sheetsObj) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheetsObj)) {
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  return wb;
}

export function triggerDownload(workbook, filename) {
  XLSX.writeFile(workbook, filename);
}

/** The blank input template, with example rows and an instructions sheet. */
export function buildTemplateWorkbook() {
  const sheets = {
    'Read Me': [
      { Sheet: '(all)', Column: '—', Notes: 'Only the Entrants sheet is required. Venues and MatchSettings below are optional — after you upload, the app opens a Venues & Match Settings screen where you can set all of this up directly instead of editing these sheets.' },
      { Sheet: 'Entrants', Column: 'Sport', Notes: 'Just the sport, e.g. "Cricket" or "Football" — no need to type (M)/(F) yourself' },
      { Sheet: 'Entrants', Column: 'Gender', Notes: 'Optional. M/Male/Boys or F/Female/Girls — the engine splits into separate Male and Female brackets automatically. Leave blank for a mixed/open sport' },
      { Sheet: 'Entrants', Column: 'Delegation', Notes: 'Team/institution/house the entrant represents' },
      { Sheet: 'Entrants', Column: 'TeamName', Notes: 'Display name of the team or player' },
      { Sheet: 'Entrants', Column: 'Seed', Notes: 'Optional. Leave blank to let the delegation-safe draw place them' },
      { Sheet: 'Venues', Column: 'VenueName', Notes: 'e.g. "Court 1". Add as many venue rows as you have courts/grounds' },
      { Sheet: 'Venues', Column: 'Sport', Notes: 'Same bare sport name as Entrants (e.g. "Cricket", not "Cricket (M)") — one venue row covers both genders. Or "ALL" for any sport' },
      { Sheet: 'Venues', Column: 'Day', Notes: 'YYYY-MM-DD. One row per venue per day it is open' },
      { Sheet: 'Venues', Column: 'DayStart / DayEnd', Notes: '24h HH:MM, e.g. 09:00 / 18:00' },
      { Sheet: 'Venues', Column: 'BreakStart / BreakEnd', Notes: 'Optional lunch/prayer break, blank if none' },
      { Sheet: 'MatchSettings', Column: 'Sport', Notes: 'Same bare sport name as Entrants — one row covers both Male and Female brackets' },
      { Sheet: 'MatchSettings', Column: 'MatchDurationMinutes', Notes: 'e.g. 40' },
      { Sheet: 'MatchSettings', Column: 'BufferMinutes', Notes: 'Gap kept free after each match, e.g. 10' },
      { Sheet: 'MatchSettings', Column: 'Format', Notes: '"Knockout" or "GroupKnockout"' },
      { Sheet: 'MatchSettings', Column: 'GroupSize', Notes: 'Only for GroupKnockout, e.g. 4' },
      { Sheet: 'MatchSettings', Column: 'AdvancePerGroup', Notes: 'Only for GroupKnockout, e.g. 2' },
    ],
    Entrants: [
      { Sport: 'Football', Gender: 'M', Delegation: 'SDSB', TeamName: 'SDSB Strikers', Seed: 1 },
      { Sport: 'Football', Gender: 'M', Delegation: 'SBASSE', TeamName: 'SBASSE United', Seed: '' },
      { Sport: 'Football', Gender: 'M', Delegation: 'SDSB', TeamName: 'SDSB Reserves', Seed: '' },
      { Sport: 'Football', Gender: 'M', Delegation: 'MGSHSS', TeamName: 'MGSHSS FC', Seed: '' },
      { Sport: 'Football', Gender: 'F', Delegation: 'SDSB', TeamName: 'SDSB Women', Seed: '' },
      { Sport: 'Football', Gender: 'F', Delegation: 'LAW', TeamName: 'LAW FC', Seed: '' },
      { Sport: 'Football', Gender: 'F', Delegation: 'SBASSE', TeamName: 'SBASSE Women', Seed: '' },
      { Sport: 'Football', Gender: 'F', Delegation: 'MGSHSS', TeamName: 'MGSHSS Women', Seed: '' },
      { Sport: 'Badminton (Singles)', Gender: 'M', Delegation: 'SSE', TeamName: 'Ali Raza', Seed: '' },
      { Sport: 'Badminton (Singles)', Gender: 'M', Delegation: 'SSE', TeamName: 'Bilal Khan', Seed: '' },
      { Sport: 'Badminton (Singles)', Gender: 'M', Delegation: 'LAW', TeamName: 'Sara Ahmed', Seed: '' },
    ],
    Venues: [
      { VenueName: 'Main Ground', Sport: 'Football', Day: '2026-09-01', DayStart: '09:00', DayEnd: '18:00', BreakStart: '13:00', BreakEnd: '14:00' },
      { VenueName: 'Main Ground', Sport: 'Football', Day: '2026-09-02', DayStart: '09:00', DayEnd: '18:00', BreakStart: '13:00', BreakEnd: '14:00' },
      { VenueName: 'Sports Complex Court', Sport: 'Badminton (Singles)', Day: '2026-09-01', DayStart: '09:00', DayEnd: '20:00', BreakStart: '', BreakEnd: '' },
    ],
    MatchSettings: [
      { Sport: 'Football', MatchDurationMinutes: 40, BufferMinutes: 10, Format: 'Knockout', GroupSize: '', AdvancePerGroup: '' },
      { Sport: 'Badminton (Singles)', MatchDurationMinutes: 25, BufferMinutes: 5, Format: 'Knockout', GroupSize: '', AdvancePerGroup: '' },
    ],
  };
  return workbookFromSheets(sheets);
}
