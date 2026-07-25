import { useMemo, useState, useRef, useCallback } from 'react';
import Header from './components/Header.jsx';
import AuthGate from './components/AuthGate.jsx';
import Hero from './components/Hero.jsx';
import UploadPanel from './components/UploadPanel.jsx';
import SportSettings from './components/SportSettings.jsx';
import VenueSetup from './components/VenueSetup.jsx';
import { groupVenueRows, flattenVenues } from './engine/venueSetupIO.js';
import BracketView from './components/BracketView.jsx';
import ScheduleTable from './components/ScheduleTable.jsx';
import GroupStage from './components/GroupStage.jsx';
import {
  parseInputWorkbook,
  workbookFromSheets,
  triggerDownload,
  baseSportName,
  DEFAULT_SPORT_SETTINGS,
} from './engine/xlsxIO.js';
import { buildKnockoutBracket, buildGroupStage, resetMatchCounter } from './engine/bracketBuilder.js';
import { buildSessions, scheduleRounds, tournamentStart } from './engine/scheduler.js';
import { buildScheduleRows, buildResultsRows, buildChampionsRows } from './engine/reportBuilder.js';
import './styles/app.css';

function collectAllMatches(sportsData) {
  const matches = [];
  for (const sport of Object.values(sportsData)) {
    if (sport.format === 'Knockout') {
      matches.push(...sport.bracket.rounds.flat());
    } else {
      matches.push(...sport.groupRounds.flat());
      if (sport.knockoutBracket) matches.push(...sport.knockoutBracket.rounds.flat());
    }
  }
  return matches;
}

// Byes/walkovers already carry their winner (match.winnerEntrantId) the
// moment the bracket is built, but every later round only finds a winner by
// reading the `results` map (same place a real recorded win lands). Without
// seeding walkovers in here, a bye's winner never advances past round one on
// screen or in the export. Small single-gender fields lean on byes heavily,
// so this matters a lot more once a sport can be split into a 2-3 entrant
// bracket.
function seedWalkoverResults(matches, into = new Map()) {
  const next = new Map(into);
  for (const m of matches) {
    if (m.isWalkover) next.set(m.id, m.winnerEntrantId);
  }
  return next;
}

export default function App() {
  const [parseErrors, setParseErrors] = useState([]);
  const [entrantsById, setEntrantsById] = useState(new Map());
  const [sportsData, setSportsData] = useState({});
  const [sportOrder, setSportOrder] = useState([]);
  const [scheduled, setScheduled] = useState(new Map());
  const [unscheduled, setUnscheduled] = useState([]);
  const [results, setResults] = useState(new Map());
  const [summary, setSummary] = useState(null);
  const [activeTab, setActiveTab] = useState('schedule');
  const [subView, setSubView] = useState('primary'); // per-sport: 'primary' | 'knockout'
  const sessionsRef = useRef([]);
  const matchSettingsRef = useRef({});

  // Entrants come from the uploaded workbook; venues and per-sport match
  // settings are now configured in-app (Change 2) via the SportSettings /
  // VenueSetup screens below, rather than hand-filled Excel sheets.
  const [rawEntrants, setRawEntrants] = useState([]);
  const [baseSports, setBaseSports] = useState([]);
  const [sportSettings, setSportSettings] = useState({});
  const [venues, setVenues] = useState([]);
  const [showSetup, setShowSetup] = useState(false);

  const handleFile = useCallback(async (file) => {
    const buf = await file.arrayBuffer();
    const parsed = parseInputWorkbook(buf);
    setParseErrors(parsed.errors);
    if (!parsed.entrants.length) {
      setSummary(null);
      setRawEntrants([]);
      return;
    }

    const bases = [...new Set(parsed.entrants.map((e) => e.baseSport))];
    setRawEntrants(parsed.entrants);
    setBaseSports(bases);

    // Pre-fill settings/venues from an old-style full template if the sheets
    // are present, but never clobber values the person has already edited
    // in-app (e.g. re-uploading a "Replace input file" after tweaking venues).
    setSportSettings((prev) => {
      const next = { ...prev };
      bases.forEach((b) => {
        if (!next[b]) next[b] = { ...(parsed.matchSettings[b] || DEFAULT_SPORT_SETTINGS) };
      });
      return next;
    });
    setVenues((prev) => (prev.length === 0 && parsed.venues.length ? groupVenueRows(parsed.venues) : prev));

    // Clear any previously generated bracket/schedule — it belongs to the
    // old entrants list and would be stale until "Generate" runs again.
    setSportOrder([]);
    setSummary(null);
    setShowSetup(true);
  }, []);

  const handleGenerate = useCallback(() => {
    if (!rawEntrants.length) return;
    resetMatchCounter();

    const sportsInEntrants = [...new Set(rawEntrants.map((e) => e.sport))];
    const matchSettingsMap = {};
    sportsInEntrants.forEach((sportId) => {
      matchSettingsMap[sportId] = sportSettings[baseSportName(sportId)] || DEFAULT_SPORT_SETTINGS;
    });
    matchSettingsRef.current = matchSettingsMap;

    const flatVenues = flattenVenues(venues);
    const eById = new Map(rawEntrants.map((e) => [e.id, e]));
    const sessions = buildSessions(flatVenues);
    sessionsRef.current = sessions;
    const start = tournamentStart(sessions);

    const newScheduled = new Map();
    const newUnscheduled = [];
    const newSportsData = {};

    for (const sportId of sportsInEntrants) {
      const settings = matchSettingsMap[sportId];
      const sportEntrants = rawEntrants.filter((e) => e.sport === sportId);

      if (settings.format === 'GroupKnockout' && sportEntrants.length >= settings.groupSize * 2) {
        const groupStage = buildGroupStage(sportId, sportEntrants, settings.groupSize);
        const maxMatchdays = Math.max(...groupStage.groups.map((g) => g.matchdays.length), 0);
        const groupRounds = [];
        for (let d = 0; d < maxMatchdays; d++) {
          groupRounds.push(groupStage.groups.flatMap((g) => g.matchdays[d] || []));
        }
        const { scheduled: sch, unscheduled: unsch, lastRoundEnd } = scheduleRounds(
          sessions,
          sportId,
          groupRounds,
          settings,
          start
        );
        for (const [id, v] of sch) newScheduled.set(id, v);
        newUnscheduled.push(...unsch);
        newSportsData[sportId] = {
          format: 'GroupKnockout',
          groupStage,
          groupRounds,
          groupLastEnd: lastRoundEnd,
          knockoutBracket: null,
        };
      } else {
        const bracket = buildKnockoutBracket(sportId, sportEntrants);
        const { scheduled: sch, unscheduled: unsch } = scheduleRounds(
          sessions,
          sportId,
          bracket.rounds,
          settings,
          start
        );
        for (const [id, v] of sch) newScheduled.set(id, v);
        newUnscheduled.push(...unsch);
        newSportsData[sportId] = { format: 'Knockout', bracket };
      }
    }

    setEntrantsById(eById);
    setSportsData(newSportsData);
    setSportOrder(sportsInEntrants);
    setScheduled(newScheduled);
    setUnscheduled(newUnscheduled);
    setResults(seedWalkoverResults(collectAllMatches(newSportsData)));
    setActiveTab('schedule');
    setSummary({
      entrantCount: rawEntrants.length,
      sportCount: sportsInEntrants.length,
      venueCount: flatVenues.length,
    });
    setShowSetup(false);
  }, [rawEntrants, sportSettings, venues]);

  const handleSetWinner = useCallback((matchId, entrantId) => {
    setResults((prev) => {
      const next = new Map(prev);
      next.set(matchId, entrantId);
      return next;
    });
  }, []);

  const handleGenerateKnockout = useCallback(
    (sportId, qualifiers) => {
      const settings = matchSettingsRef.current[sportId];
      const sport = sportsData[sportId];
      const knockoutBracket = buildKnockoutBracket(sportId, qualifiers);
      const { scheduled: sch, unscheduled: unsch } = scheduleRounds(
        sessionsRef.current,
        sportId,
        knockoutBracket.rounds,
        settings,
        sport.groupLastEnd
      );
      setScheduled((prev) => {
        const next = new Map(prev);
        for (const [id, v] of sch) next.set(id, v);
        return next;
      });
      setUnscheduled((prev) => [...prev, ...unsch]);
      setResults((prev) => seedWalkoverResults(knockoutBracket.rounds.flat(), prev));
      setSportsData((prev) => ({
        ...prev,
        [sportId]: { ...prev[sportId], knockoutBracket },
      }));
    },
    [sportsData]
  );

  const allMatches = useMemo(() => collectAllMatches(sportsData), [sportsData]);

  const scheduleRows = useMemo(
    () => buildScheduleRows(allMatches, scheduled, unscheduled, results, entrantsById),
    [allMatches, scheduled, unscheduled, results, entrantsById]
  );

  const handleExport = () => {
    const resultsRows = buildResultsRows(allMatches, results, entrantsById);
    const championsRows = buildChampionsRows(
      sportOrder.map((sportId) => ({
        sportId,
        knockoutBracket:
          sportsData[sportId].format === 'Knockout' ? sportsData[sportId].bracket : sportsData[sportId].knockoutBracket,
      })),
      results,
      entrantsById
    );
    const wb = workbookFromSheets({
      Schedule: scheduleRows,
      Results: resultsRows,
      Champions: championsRows,
    });
    triggerDownload(wb, 'sports-at-lums-bracket-and-schedule.xlsx');
  };

  const hasData = sportOrder.length > 0;
  const hasEntrants = rawEntrants.length > 0;

  return (
    <AuthGate>
      <Header />
      <main className="app-main">
        {hasEntrants || hasData ? (
          <UploadPanel onFile={handleFile} errors={parseErrors} summary={summary} />
        ) : (
          <Hero>
            <UploadPanel onFile={handleFile} errors={parseErrors} summary={summary} />
          </Hero>
        )}

        {hasEntrants && showSetup && (
          <div className="setup-panel">
            <p className="setup-entrants-hint">
              {rawEntrants.length} entrants across {baseSports.length} sport{baseSports.length === 1 ? '' : 's'}{' '}
              parsed from the file. Set up match settings and venues below, then generate.
            </p>
            <SportSettings
              sports={baseSports}
              settings={sportSettings}
              onChange={(sport, patch) => setSportSettings((prev) => ({ ...prev, [sport]: patch }))}
            />
            <VenueSetup sports={baseSports} venues={venues} onChange={setVenues} />
            <div className="setup-actions">
              <button className="btn btn-gold" onClick={handleGenerate}>
                Generate bracket &amp; schedule
              </button>
            </div>
          </div>
        )}

        {hasData && !showSetup && (
          <>
            <div className="toolbar">
              <nav className="tab-nav">
                <button
                  className={`tab${activeTab === 'schedule' ? ' active' : ''}`}
                  onClick={() => setActiveTab('schedule')}
                >
                  Full schedule
                </button>
                {sportOrder.map((sportId) => {
                  const sport = sportsData[sportId];
                  const hasClash =
                    sport.format === 'Knockout'
                      ? sport.bracket.unresolvedClashes.length > 0
                      : sport.groupStage.unresolvedClashes.length > 0;
                  return (
                    <button
                      key={sportId}
                      className={`tab${activeTab === sportId ? ' active' : ''}`}
                      onClick={() => {
                        setActiveTab(sportId);
                        setSubView('primary');
                      }}
                    >
                      {sportId}
                      {hasClash && <span className="clash-indicator" title="Unavoidable delegation clash" />}
                    </button>
                  );
                })}
              </nav>
              <button className="btn" onClick={() => setShowSetup(true)}>
                Edit venues &amp; settings
              </button>
              <button className="btn btn-gold" onClick={handleExport}>
                Export results &amp; schedule (.xlsx)
              </button>
            </div>

            {unscheduled.length > 0 && (
              <div className="clash-banner">
                {unscheduled.length} match{unscheduled.length > 1 ? 'es' : ''} could not be scheduled — add more
                venue-day capacity for the affected sport(s) and re-upload.
              </div>
            )}

            {activeTab === 'schedule' && <ScheduleTable rows={scheduleRows} />}

            {activeTab !== 'schedule' &&
              sportsData[activeTab] &&
              (() => {
                const sport = sportsData[activeTab];
                if (sport.format === 'Knockout') {
                  return (
                    <div className="sport-panel">
                      {sport.bracket.unresolvedClashes.length > 0 && (
                        <div className="clash-banner">
                          {sport.bracket.unresolvedClashes.length} unavoidable same-delegation clash
                          {sport.bracket.unresolvedClashes.length > 1 ? 'es' : ''} in round 1 (delegation too large
                          relative to the field).
                        </div>
                      )}
                      <BracketView
                        bracket={sport.bracket}
                        results={results}
                        entrantsById={entrantsById}
                        scheduled={scheduled}
                        onSetWinner={handleSetWinner}
                      />
                    </div>
                  );
                }
                return (
                  <div className="sport-panel">
                    <div className="subview-nav">
                      <button
                        className={`subtab${subView === 'primary' ? ' active' : ''}`}
                        onClick={() => setSubView('primary')}
                      >
                        Group stage
                      </button>
                      <button
                        className={`subtab${subView === 'knockout' ? ' active' : ''}`}
                        onClick={() => setSubView('knockout')}
                        disabled={!sport.knockoutBracket}
                      >
                        Knockout bracket
                      </button>
                    </div>
                    {subView === 'primary' ? (
                      <GroupStage
                        groupStage={sport.groupStage}
                        scheduled={scheduled}
                        results={results}
                        advancePerGroup={matchSettingsRef.current[activeTab]?.advancePerGroup ?? 2}
                        onSetWinner={handleSetWinner}
                        onGenerateKnockout={(qualifiers) => {
                          handleGenerateKnockout(activeTab, qualifiers);
                          setSubView('knockout');
                        }}
                        knockoutGenerated={!!sport.knockoutBracket}
                      />
                    ) : (
                      sport.knockoutBracket && (
                        <BracketView
                          bracket={sport.knockoutBracket}
                          results={results}
                          entrantsById={entrantsById}
                          scheduled={scheduled}
                          onSetWinner={handleSetWinner}
                        />
                      )
                    )}
                  </div>
                );
              })()}
          </>
        )}
      </main>
    </AuthGate>
  );
}
