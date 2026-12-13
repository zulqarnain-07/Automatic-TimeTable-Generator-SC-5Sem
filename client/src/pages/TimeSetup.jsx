import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

export default function TimeSetup() {
  const { data, reload } = useLoad(() => api('/settings'));
  const [periods, setPeriods] = useState([]);
  const [limits, setLimits] = useState({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (data) {
      setPeriods(data.periods.map((p) => ({ start: p.start, end: p.end, isBreak: p.isBreak })));
      setLimits({ maxTeacherHoursPerDay: data.maxTeacherHoursPerDay, maxSectionHoursPerDay: data.maxSectionHoursPerDay, searchLimitNodes: data.searchLimitNodes, searchLimitSeconds: data.searchLimitSeconds });
    }
  }, [data]);

  const set = (i, patch) => setPeriods(periods.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const addRow = () => {
    const last = periods[periods.length - 1];
    const [h, m] = (last?.end || '08:30').split(':').map(Number);
    const end = `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    setPeriods([...periods, { start: last?.end || '08:30', end, isBreak: false }]);
  };
  const save = async (e) => {
    e.preventDefault(); setError(''); setSaved('');
    try { await api('/settings', { method: 'PUT', body: { periods, ...limits } }); setSaved('Saved. Existing drafts keep their sessions; regenerate to use new periods.'); reload(); } catch (err) { setError(err.message); }
  };
  if (!data) return <p>Loading...</p>;
  return (
    <>
      <PageHead title="Time setup" sub="Working days are Monday to Friday. Define the teaching periods, breaks and daily limits." />
      <Msg>{error}</Msg>
      <Msg kind="info">{saved}</Msg>
      <form onSubmit={save}>
        <div className="panel scroll">
          <h2>Periods and breaks</h2>
          <p className="small muted">Mark a row as a break to keep it free of classes. A 3-hour lab always needs three consecutive teaching periods with no break between them.</p>
          <table className="list" style={{ maxWidth: 640 }}>
            <thead><tr><th>#</th><th>Start</th><th>End</th><th>Break</th><th /></tr></thead>
            <tbody>
              {periods.map((p, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td><input type="time" aria-label={`Period ${i + 1} start`} value={p.start} onChange={(e) => set(i, { start: e.target.value })} required /></td>
                  <td><input type="time" aria-label={`Period ${i + 1} end`} value={p.end} onChange={(e) => set(i, { end: e.target.value })} required /></td>
                  <td><input type="checkbox" aria-label={`Period ${i + 1} is a break`} checked={p.isBreak} onChange={(e) => set(i, { isBreak: e.target.checked })} /></td>
                  <td><button type="button" className="btn plain warn" onClick={() => setPeriods(periods.filter((_, j) => j !== i))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 12 }}><button type="button" className="btn alt" onClick={addRow}>Add period</button></div>
        </div>
        <div className="panel">
          <h2>Limits</h2>
          <div className="fields">
            <div><label htmlFor="l1">Max teaching hours per teacher per day</label><input id="l1" type="number" min="1" max="9" value={limits.maxTeacherHoursPerDay ?? ''} onChange={(e) => setLimits({ ...limits, maxTeacherHoursPerDay: e.target.value })} /></div>
            <div><label htmlFor="l2">Max class hours per section per day</label><input id="l2" type="number" min="1" max="9" value={limits.maxSectionHoursPerDay ?? ''} onChange={(e) => setLimits({ ...limits, maxSectionHoursPerDay: e.target.value })} /></div>
            <div><label htmlFor="l3">Search limit (steps)</label><input id="l3" type="number" min="100" value={limits.searchLimitNodes ?? ''} onChange={(e) => setLimits({ ...limits, searchLimitNodes: e.target.value })} /></div>
            <div><label htmlFor="l4">Search limit (seconds)</label><input id="l4" type="number" min="1" max="60" value={limits.searchLimitSeconds ?? ''} onChange={(e) => setLimits({ ...limits, searchLimitSeconds: e.target.value })} /></div>
          </div>
        </div>
        <button className="btn">Save time setup</button>
      </form>
    </>
  );
}
