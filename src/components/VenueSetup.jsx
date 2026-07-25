// VenueSetup.jsx
// In-app replacement for hand-filling the Venues sheet. Each venue is a
// name + which sport it's used for, plus one or more "day" rows (day,
// open/close time, optional lunch/prayer break) — the same shape the engine
// scheduler already consumes, just built with a form instead of Excel.

import { useState } from 'react';
import { emptyDay, makeVenue } from '../engine/venueSetupIO.js';

export default function VenueSetup({ sports, venues, onChange }) {
  const [quickName, setQuickName] = useState('Court');
  const [quickCount, setQuickCount] = useState(1);

  const addVenues = () => {
    const count = Math.max(1, Number(quickCount) || 1);
    const baseName = quickName.trim() || 'Venue';
    const startIdx = venues.length + 1;
    const additions = Array.from({ length: count }, (_, i) =>
      makeVenue(count === 1 ? baseName : `${baseName} ${startIdx + i}`, sports[0] || 'ALL')
    );
    onChange([...venues, ...additions]);
    setQuickCount(1);
  };

  const updateVenue = (id, patch) => onChange(venues.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  const removeVenue = (id) => onChange(venues.filter((v) => v.id !== id));
  const updateDay = (venueId, dayId, patch) =>
    onChange(
      venues.map((v) =>
        v.id !== venueId ? v : { ...v, days: v.days.map((d) => (d.id === dayId ? { ...d, ...patch } : d)) }
      )
    );
  const addDay = (venueId) =>
    onChange(venues.map((v) => (v.id !== venueId ? v : { ...v, days: [...v.days, emptyDay()] })));
  const removeDay = (venueId, dayId) =>
    onChange(venues.map((v) => (v.id !== venueId ? v : { ...v, days: v.days.filter((d) => d.id !== dayId) })));

  return (
    <div className="setup-block">
      <h3>Venues</h3>
      <p className="setup-hint">
        Add each court or ground, the sport it hosts, and the day windows it's open — including any lunch or
        prayer break. "All sports" lets a venue take any match that needs a slot.
      </p>

      <div className="venue-quick-add">
        <input
          className="lock-input setup-input"
          style={{ maxWidth: 160 }}
          value={quickName}
          onChange={(e) => setQuickName(e.target.value)}
          placeholder="Venue name"
        />
        <input
          className="lock-input setup-input"
          style={{ maxWidth: 80 }}
          type="number"
          min="1"
          value={quickCount}
          onChange={(e) => setQuickCount(e.target.value)}
        />
        <button className="btn" onClick={addVenues}>
          + Add venue{Number(quickCount) > 1 ? 's' : ''}
        </button>
      </div>

      {venues.length === 0 && <p className="empty-row">No venues yet — add at least one above.</p>}

      {venues.map((v) => (
        <div className="venue-card" key={v.id}>
          <div className="venue-card-header">
            <label>
              Name
              <input
                className="lock-input setup-input"
                value={v.venueName}
                onChange={(e) => updateVenue(v.id, { venueName: e.target.value })}
              />
            </label>
            <label>
              Sport
              <select value={v.sport} onChange={(e) => updateVenue(v.id, { sport: e.target.value })}>
                <option value="ALL">All sports</option>
                {sports.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn btn-ghost btn-sm" onClick={() => removeVenue(v.id)}>
              Remove venue
            </button>
          </div>

          {v.days.map((d) => (
            <div className="venue-day-row" key={d.id}>
              <label>
                Day
                <input type="date" value={d.day} onChange={(e) => updateDay(v.id, d.id, { day: e.target.value })} />
              </label>
              <label>
                Start
                <input
                  type="time"
                  value={d.dayStart}
                  onChange={(e) => updateDay(v.id, d.id, { dayStart: e.target.value })}
                />
              </label>
              <label>
                End
                <input
                  type="time"
                  value={d.dayEnd}
                  onChange={(e) => updateDay(v.id, d.id, { dayEnd: e.target.value })}
                />
              </label>
              <label className="venue-break-toggle">
                <input
                  type="checkbox"
                  checked={d.breakEnabled}
                  onChange={(e) => updateDay(v.id, d.id, { breakEnabled: e.target.checked })}
                />
                Break
              </label>
              {d.breakEnabled && (
                <>
                  <label>
                    From
                    <input
                      type="time"
                      value={d.breakStart}
                      onChange={(e) => updateDay(v.id, d.id, { breakStart: e.target.value })}
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="time"
                      value={d.breakEnd}
                      onChange={(e) => updateDay(v.id, d.id, { breakEnd: e.target.value })}
                    />
                  </label>
                </>
              )}
              {v.days.length > 1 && (
                <button className="btn btn-ghost btn-sm" onClick={() => removeDay(v.id, d.id)}>
                  Remove day
                </button>
              )}
            </div>
          ))}
          <button className="btn btn-ghost btn-sm" onClick={() => addDay(v.id)}>
            + Add another day
          </button>
        </div>
      ))}
    </div>
  );
}
