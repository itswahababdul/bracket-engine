# Sports at LUMS — Bracket & Schedule Engine

A no-backend, in-browser tool that turns one Excel workbook (entrants + venues +
match settings) into:

- a delegation-safe knockout draw (and optional group stage) for every sport,
- an animated bracket tree,
- a full, conflict-free match schedule across all your venues and days,
- and a single `.xlsx` export with the final results and schedule.

Everything runs client-side. The uploaded workbook is the only input state;
nothing is sent to a server, and there is no database — refreshing the page
resets it, so export before you close the tab.

## Quick start

```bash
npm install
npm run dev
```

Open the printed local URL, click **Download blank template** to get the
input schema pre-filled with example rows, fill it in for your event, and
upload it back in.

## Input workbook schema

Three sheets, exact column headers:

**`Entrants`**

| Column | Required | Notes |
|---|---|---|
| `Sport` | yes | Just the bare sport name, e.g. `Cricket` or `Football` — reused as-is in `Venues` and `MatchSettings` |
| `Gender` | no | `M`/`Male`/`Boys` or `F`/`Female`/`Girls`. When set, that sport is automatically split into its own Male and Female bracket, draw, and schedule — you don't need to enter `(M)`/`(F)` in the `Sport` column yourself. Leave blank for a mixed/open sport |
| `Delegation` | yes | The institution/house/team the entrant represents |
| `TeamName` | yes | Display name of the team or player |
| `Seed` | no | Leave blank to let the delegation-safe draw place them automatically |

**`Venues`** — one row per venue, per day it's open

| Column | Required | Notes |
|---|---|---|
| `VenueName` | yes | e.g. `Court 1`. Add one row per venue you're using — as many as you like |
| `Sport` | yes | The same bare sport name as in `Entrants` (e.g. `Cricket`, not `Cricket (M)`) — one row covers both its Male and Female brackets. Or `ALL` for any sport |
| `Day` | yes | `YYYY-MM-DD` |
| `DayStart` / `DayEnd` | yes | 24h `HH:MM` |
| `BreakStart` / `BreakEnd` | no | e.g. lunch or prayer break — leave both blank if none |

**`MatchSettings`** — one row per sport

| Column | Required | Notes |
|---|---|---|
| `Sport` | yes | The same bare sport name as in `Entrants` — one row covers both the Male and Female bracket for that sport |
| `MatchDurationMinutes` | yes | e.g. `40` |
| `BufferMinutes` | no | Gap kept free after each match, default `0` |
| `Format` | no | `Knockout` (default) or `GroupKnockout` |
| `GroupSize` | GroupKnockout only | Target entrants per group, e.g. `4` |
| `AdvancePerGroup` | GroupKnockout only | How many advance from each group |

A sport with no `MatchSettings` row still runs (defaults to a 30-minute
knockout with a 5-minute buffer) but a warning is shown so you can fix it.

**Male/Female split** — add one sport once, with a `Gender` value on each
entrant row, and the engine does the rest: it draws and schedules Male and
Female as two separate brackets (their own tabs in the tool, e.g. `Cricket
(M)` and `Cricket (F)`), and the exported workbook groups every Male row
before every Female row in `Schedule`, `Results`, and `Champions`, each with
its own `Gender` column, so the two can be read or printed as separate lists.
The old workflow of typing `Cricket (M)` directly into `Sport` still works
unchanged if you prefer it.

## How the engine works

**Bracket sizing** — entrant count is rounded up to the next power of two
(8/16/32/64). The gap becomes byes, which land on the top-ranked entrants
automatically as a side effect of the standard 1v16/8v9-style seeding chart
— no special-casing needed.

**Delegation-safe draw** — entrants without an explicit seed are interleaved
by delegation using a snake draft (largest delegation drafts first), then
dropped straight into rank order. Because consecutive ranks map to different
bracket halves/quarters/eighths in the seeding chart, interleaved draft order
*is* a spread-out draw. A repair pass then scans round 1 for any same-delegation
match that slipped through and swaps unseeded entrants around (never touching
seeded ones) until it's gone — or, if one delegation is simply too large
relative to the field, flags it as unavoidable rather than pretending it fixed
it. The same interleaving logic distributes delegations across groups for
`GroupKnockout` sports.

Only round 1 is guaranteed clash-free ahead of time. Who a team faces in
round 2+ depends on who wins round 1 — that's not knowable (or fixable) at
draw time, same as in any real tournament.

**Group stage → knockout** — group fixtures are generated with the standard
round-robin circle method. Because this tool doesn't referee matches or know
sport-specific tiebreak rules, you record each group match's winner by
clicking it, then manually confirm which entrants advance from each group.
Clicking **Generate knockout stage** feeds those qualifiers through the same
delegation-safe draw engine and schedules them after the group stage ends.

**Scheduler** — every venue-day is a set of free time intervals (day window
minus any break). Matches are processed round by round per sport: a round
can't be scheduled until every real match in that sport's previous round has
a slot. Within a round, each match greedily takes the earliest slot that
fits across all eligible venues/days; walkovers take no time at all. If
nothing fits, the match is reported as unscheduled — add more venue capacity
and re-upload.

## Recording results & exporting

Click either side of a real match (bracket or group fixture) to record the
winner. This updates every later round that depends on it and unlocks the
**Export results & schedule (.xlsx)** button, which writes three sheets:
`Schedule` (every match, every sport, sortable state), `Results` (recorded
winners), and `Champions` (final-round winner per sport, once decided).

## A note on the `xlsx` dependency

`package.json` points `xlsx` at SheetJS's own CDN tarball
(`cdn.sheetjs.com`), not the npm registry. The npm registry copy has been
stuck on 0.18.5 since 2023 and carries two known, unpatched advisories
(prototype pollution + ReDoS on the file-parsing path); SheetJS only
publishes the fix through their own CDN. `npm install` will fetch it from
there automatically. If your environment blocks that domain, you can
temporarily fall back to `npm install xlsx@0.18.5` — just know that version
has the advisories above (low real-world risk here since it only ever parses
a workbook you uploaded yourself, in your own browser tab).

## Deploying to GitHub Pages

A workflow at `.github/workflows/deploy.yml` builds and deploys automatically
on every push to `main`:

1. Push this repo to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually from the **Actions** tab).
4. Your site will be live at `https://<your-username>.github.io/<repo-name>/`.

The workflow passes the repo name to Vite as a `base` path automatically, so
no manual config is needed. For local dev (`npm run dev`) or a build meant
for a custom domain/root path, the base defaults to `/`.

## Tech

Plain Vite + React, [SheetJS](https://sheetjs.com) for all `.xlsx` reading
and writing, hand-built SVG for the animated bracket (no charting library).
No backend, no database.
