import { useMemo, useState } from 'react';

const COLUMNS = [
  { key: 'Day', label: 'Day' },
  { key: 'StartTime', label: 'Start' },
  { key: 'EndTime', label: 'End' },
  { key: 'Sport', label: 'Sport' },
  { key: 'Stage', label: 'Stage' },
  { key: 'Venue', label: 'Venue' },
  { key: 'EntrantA', label: 'Entrant A' },
  { key: 'EntrantB', label: 'Entrant B' },
  { key: 'Winner', label: 'Winner' },
];

export default function ScheduleTable({ rows }) {
  const [sortKey, setSortKey] = useState('Day');
  const [sortDir, setSortDir] = useState('asc');
  const [filters, setFilters] = useState({ Day: '', Venue: '', Sport: '' });

  const options = useMemo(() => {
    const uniq = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort();
    return { Day: uniq('Day'), Venue: uniq('Venue'), Sport: uniq('Sport') };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) =>
      Object.entries(filters).every(([k, v]) => !v || r[k] === v)
    );
  }, [rows, filters]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = `${a[sortKey] ?? ''}${a.StartTime ?? ''}`;
      const bv = `${b[sortKey] ?? ''}${b.StartTime ?? ''}`;
      const cmp = av.localeCompare(bv, undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sortKey, sortDir]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  return (
    <div className="schedule-wrap">
      <div className="schedule-filters">
        {['Day', 'Venue', 'Sport'].map((key) => (
          <label key={key} className="filter-field">
            <span>{key}</span>
            <select
              value={filters[key]}
              onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}
            >
              <option value="">All</option>
              {options[key].map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        ))}
        <span className="schedule-count">{sorted.length} matches</span>
      </div>
      <div className="schedule-table-scroll">
        <table className="schedule-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} onClick={() => toggleSort(c.key)}>
                  {c.label} {sortKey === c.key ? (sortDir === 'asc' ? '▲' : '▼') : ''}
                </th>
              ))}
              <th>Clash</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.MatchId} className={r.DelegationClash ? 'row-clash' : ''}>
                {COLUMNS.map((c) => (
                  <td key={c.key}>{r[c.key] || '—'}</td>
                ))}
                <td>{r.DelegationClash || ''}</td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="empty-row">
                  No matches match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
