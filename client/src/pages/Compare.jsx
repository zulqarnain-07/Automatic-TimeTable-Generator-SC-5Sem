import { useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

export default function Compare() {
  const { data: versions } = useLoad(() => api('/timetables'));
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');
  const run = async () => {
    setError(''); setRes(null);
    try { setRes(await api('/timetables/compare', { method: 'POST', body: { a, b } })); } catch (err) { setError(err.message); }
  };
  const Select = ({ id, label, value, set }) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Choose a version</option>
        {(versions || []).map((v) => <option key={v.id} value={v.id}>Version {v.version} ({v.status})</option>)}
      </select>
    </div>
  );
  return (
    <>
      <PageHead title="Compare versions" sub="See which sessions were removed or added between two timetable versions" />
      <Msg>{error}</Msg>
      <div className="panel">
        <div className="fields" style={{ maxWidth: 640 }}>
          <Select id="ca" label="From (older)" value={a} set={setA} />
          <Select id="cb" label="To (newer)" value={b} set={setB} />
        </div>
        <div style={{ marginTop: 16 }}><button className="btn" onClick={run} disabled={!a || !b || a === b}>Compare</button></div>
      </div>
      {res && (
        <div className="panel scroll">
          <h2>Version {res.a.version} to version {res.b.version}</h2>
          <p>{res.summary.unchanged} unchanged, {res.summary.removed} removed, {res.summary.added} added.</p>
          {res.changes.length > 0 && (
            <table className="list">
              <thead><tr><th>Change</th><th>Section</th><th>Course</th><th>Teacher</th><th>Day</th><th>Time</th><th>Room</th></tr></thead>
              <tbody>
                {res.changes.map((c, i) => (
                  <tr key={i}>
                    <td><span className={`tag ${c.type === 'added' ? 'teal' : 'brown'}`}>{c.type === 'added' ? 'Added' : 'Removed'}</span></td>
                    <td>{c.section}</td><td>{c.course}</td><td>{c.teacher}</td><td>{c.day}</td><td>{c.period}{c.length > 1 ? ` (+${c.length - 1} h)` : ''}</td><td>{c.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}
