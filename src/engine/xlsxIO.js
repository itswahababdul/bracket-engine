// xlsxIO.js
// All SheetJS (xlsx) touchpoints live here: reading the uploaded input
// workbook, building the downloadable blank template, and writing out
// generic result workbooks.

import * as XLSX from 'xlsx';

const REQUIRED_SHEETS = ['Entrants', 'Venues', 'MatchSettings'];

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

/** Parse the uploaded input workbook into engine-ready data + a list of human-readable errors/warnings. */
export function parseInputWorkbook(arrayBuffer) {
  const errors = [];
  let wb;
  try {
    wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  } catch (e) {
    return { entrants: [], venues: [], matchSettings: {}, sportsInEntrants: [], errors: [`Could not read file: ${e.message}`] };
  }

  for (const name of REQUIRED_SHEETS) {
    if (!wb.Sheets[name]) errors.push(`Missing required sheet: "${name}"`);
  }
  if (errors.length) return { entrants: [], venues: [], matchSettings: {}, sportsInEntrants: [], errors };

  const entrantsRaw = XLSX.utils.sheet_to_json(wb.Sheets.Entrants, { defval: '' });
  const venuesRaw = XLSX.utils.sheet_to_json(wb.Sheets.Venues, { defval: '' });
  const settingsRaw = XLSX.utils.sheet_to_json(wb.Sheets.MatchSettings, { defval: '' });

  const entrants = [];
  entrantsRaw.forEach((row, i) => {
    const sport = String(row.Sport || '').trim();
    const delegation = String(row.Delegation || '').trim();
    const name = String(row.TeamName || '').trim();
    if (!sport || !delegation || !name) {
      errors.push(`Entrants row ${i + 2}: Sport, Delegation and TeamName are all required — row skipped`);
      return;
    }
    const seedRaw = row.Seed;
    const seed = seedRaw === '' || seedRaw == null ? null : Number(seedRaw);
    entrants.push({ id: `E${i + 1}`, sport, delegation, name, seed: Number.isNaN(seed) ? null : seed });
  });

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

  const sportsInEntrants = [...new Set(entrants.map((e) => e.sport))];
  sportsInEntrants.forEach((sp) => {
    if (!matchSettings[sp]) {
      errors.push(`"${sp}" has no row in MatchSettings — defaulted to Knockout, 30 min matches, 5 min buffer`);
      matchSettings[sp] = { durationMinutes: 30, bufferMinutes: 5, format: 'Knockout', groupSize: 4, advancePerGroup: 2 };
    }
  });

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
      { Sheet: 'Entrants', Column: 'Sport', Notes: 'Exact sport name, reused in Venues + MatchSettings, e.g. "Football (M)"' },
      { Sheet: 'Entrants', Column: 'Delegation', Notes: 'Team/institution/house the entrant represents' },
      { Sheet: 'Entrants', Column: 'TeamName', Notes: 'Display name of the team or player' },
      { Sheet: 'Entrants', Column: 'Seed', Notes: 'Optional. Leave blank to let the delegation-safe draw place them' },
      { Sheet: 'Venues', Column: 'VenueName', Notes: 'e.g. "Court 1"' },
      { Sheet: 'Venues', Column: 'Sport', Notes: 'Sport this venue/day hosts, or "ALL" for any sport' },
      { Sheet: 'Venues', Column: 'Day', Notes: 'YYYY-MM-DD. One row per venue per day it is open' },
      { Sheet: 'Venues', Column: 'DayStart / DayEnd', Notes: '24h HH:MM, e.g. 09:00 / 18:00' },
      { Sheet: 'Venues', Column: 'BreakStart / BreakEnd', Notes: 'Optional lunch/prayer break, blank if none' },
      { Sheet: 'MatchSettings', Column: 'Sport', Notes: 'Must match Entrants.Sport exactly' },
      { Sheet: 'MatchSettings', Column: 'MatchDurationMinutes', Notes: 'e.g. 40' },
      { Sheet: 'MatchSettings', Column: 'BufferMinutes', Notes: 'Gap kept free after each match, e.g. 10' },
      { Sheet: 'MatchSettings', Column: 'Format', Notes: '"Knockout" or "GroupKnockout"' },
      { Sheet: 'MatchSettings', Column: 'GroupSize', Notes: 'Only for GroupKnockout, e.g. 4' },
      { Sheet: 'MatchSettings', Column: 'AdvancePerGroup', Notes: 'Only for GroupKnockout, e.g. 2' },
    ],
    Entrants: [
      { Sport: 'Football (M)', Delegation: 'SDSB', TeamName: 'SDSB Strikers', Seed: 1 },
      { Sport: 'Football (M)', Delegation: 'SBASSE', TeamName: 'SBASSE United', Seed: '' },
      { Sport: 'Football (M)', Delegation: 'SDSB', TeamName: 'SDSB Reserves', Seed: '' },
      { Sport: 'Football (M)', Delegation: 'MGSHSS', TeamName: 'MGSHSS FC', Seed: '' },
      { Sport: 'Badminton (Singles)', Delegation: 'SSE', TeamName: 'Ali Raza', Seed: '' },
      { Sport: 'Badminton (Singles)', Delegation: 'SSE', TeamName: 'Bilal Khan', Seed: '' },
      { Sport: 'Badminton (Singles)', Delegation: 'LAW', TeamName: 'Sara Ahmed', Seed: '' },
    ],
    Venues: [
      { VenueName: 'Main Ground', Sport: 'Football (M)', Day: '2026-09-01', DayStart: '09:00', DayEnd: '18:00', BreakStart: '13:00', BreakEnd: '14:00' },
      { VenueName: 'Main Ground', Sport: 'Football (M)', Day: '2026-09-02', DayStart: '09:00', DayEnd: '18:00', BreakStart: '13:00', BreakEnd: '14:00' },
      { VenueName: 'Sports Complex Court', Sport: 'Badminton (Singles)', Day: '2026-09-01', DayStart: '09:00', DayEnd: '20:00', BreakStart: '', BreakEnd: '' },
    ],
    MatchSettings: [
      { Sport: 'Football (M)', MatchDurationMinutes: 40, BufferMinutes: 10, Format: 'Knockout', GroupSize: '', AdvancePerGroup: '' },
      { Sport: 'Badminton (Singles)', MatchDurationMinutes: 25, BufferMinutes: 5, Format: 'Knockout', GroupSize: '', AdvancePerGroup: '' },
    ],
  };
  return workbookFromSheets(sheets);
}
