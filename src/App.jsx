import { useMemo, useState, useRef, useCallback } from 'react';
import Header from './components/Header.jsx';
import UploadPanel from './components/UploadPanel.jsx';
import BracketView from './components/BracketView.jsx';
import ScheduleTable from './components/ScheduleTable.jsx';
import GroupStage from './components/GroupStage.jsx';
import { parseInputWorkbook, workbookFromSheets, triggerDownload } from './engine/xlsxIO.js';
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

  const handleFile = useCallback(async (file) => {
    const buf = await file.arrayBuffer();
    const parsed = parseInputWorkbook(buf);
    setParseErrors(parsed.errors);
    if (!parsed.entrants.length || !parsed.venues.length) {
      setSummary(null);
      return;
    }

    resetMatchCounter();
    matchSettingsRef.current = parsed.matchSettings;

    const eById = new Map(parsed.entrants.map((e) => [e.id, e]));
    const sessions = buildSessions(parsed.venues);
    sessionsRef.current = sessions;
    const start = tournamentStart(sessions);

    const newScheduled = new Map();
    const newUnscheduled = [];
    const newSportsData = {};

    for (const sportId of parsed.sportsInEntrants) {
      const settings = parsed.matchSettings[sportId];
      const sportEntrants = parsed.entrants.filter((e) => e.sport === sportId);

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
    setSportOrder(parsed.sportsInEntrants);
    setScheduled(newScheduled);
    setUnscheduled(newUnscheduled);
    setResults(new Map());
    setActiveTab('schedule');
    setSummary({
      entrantCount: parsed.entrants.length,
      sportCount: parsed.sportsInEntrants.length,
      venueCount: parsed.venues.length,
    });
  }, []);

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

  return (
    <>
      <Header />
      <main className="app-main">
        <UploadPanel onFile={handleFile} errors={parseErrors} summary={summary} />

        {hasData && (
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
    </>
  );
}
