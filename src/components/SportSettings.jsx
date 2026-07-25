// SportSettings.jsx
// In-app replacement for hand-filling the MatchSettings sheet. One row per
// bare sport name (settings apply to both the Male and Female brackets the
// engine splits out automatically).

export default function SportSettings({ sports, settings, onChange }) {
  if (!sports.length) return null;

  return (
    <div className="setup-block">
      <h3>Match settings</h3>
      <p className="setup-hint">
        One row per sport — the same settings apply to both the Male and Female brackets.
      </p>
      <div className="sport-settings-table">
        {sports.map((sport) => {
          const s = settings[sport] || {};
          const update = (patch) => onChange(sport, { ...s, ...patch });
          return (
            <div className="sport-settings-row" key={sport}>
              <span className="sport-settings-name">{sport}</span>

              <label>
                Format
                <select value={s.format || 'Knockout'} onChange={(e) => update({ format: e.target.value })}>
                  <option value="Knockout">Knockout</option>
                  <option value="GroupKnockout">Group + Knockout</option>
                </select>
              </label>

              <label>
                Match duration (min)
                <input
                  type="number"
                  min="1"
                  value={s.durationMinutes ?? 30}
                  onChange={(e) => update({ durationMinutes: Number(e.target.value) || 0 })}
                />
              </label>

              <label>
                Buffer after (min)
                <input
                  type="number"
                  min="0"
                  value={s.bufferMinutes ?? 5}
                  onChange={(e) => update({ bufferMinutes: Number(e.target.value) || 0 })}
                />
              </label>

              {s.format === 'GroupKnockout' && (
                <>
                  <label>
                    Group size
                    <input
                      type="number"
                      min="2"
                      value={s.groupSize ?? 4}
                      onChange={(e) => update({ groupSize: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label>
                    Advance per group
                    <input
                      type="number"
                      min="1"
                      value={s.advancePerGroup ?? 2}
                      onChange={(e) => update({ advancePerGroup: Number(e.target.value) || 0 })}
                    />
                  </label>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
