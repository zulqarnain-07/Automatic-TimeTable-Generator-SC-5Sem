import { useState } from 'react';
import { api } from '../api.js';
import { DAYS } from '../constants.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

const blank = { name: '', semester: 5, size: 40, offDays: [] };

export default function Sections() {
  const { data, reload } = useLoad(() => api('/sections'));
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const reset = () => { setEditing(null); setForm(blank); };
  const save = async (e) => {
    e.preventDefault(); setError('');
    try { await api(editing ? `/sections/${editing}` : '/sections', { method: editing ? 'PUT' : 'POST', body: form }); reset(); reload(); } catch (err) { setError(err.message); }
  };
  const remove = async (s) => {
    if (!window.confirm(`Delete section ${s.name}?`)) return;
    try { await api(`/sections/${s.id}`, { method: 'DELETE' }); reload(); } catch (err) { setError(err.message); }
  };
  const toggleDay = (d) => setForm({ ...form, offDays: form.offDays.includes(d) ? form.offDays.filter((x) => x !== d) : [...form.offDays, d] });
  return (
    <>
      <PageHead title="Sections" sub="Student groups, their size (used for room capacity) and days without classes" />
      <Msg>{error}</Msg>
      <form className="panel" onSubmit={save}>
        <h2>{editing ? 'Edit section' : 'Add section'}</h2>
        <div className="fields">
          <div><label htmlFor="sn">Name</label><input id="sn" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label htmlFor="ss">Semester</label><input id="ss" type="number" min="1" max="8" value={form.semester} onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })} /></div>
          <div><label htmlFor="sz">Number of students</label><input id="sz" type="number" min="1" value={form.size} onChange={(e) => setForm({ ...form, size: Number(e.target.value) })} required /></div>
        </div>
        <h3 style={{ marginTop: 16 }}>Off days (no classes for this section)</h3>
        <div className="checks">{DAYS.map((d) => <label className="check" key={d}><input type="checkbox" checked={form.offDays.includes(d)} onChange={() => toggleDay(d)} />{d}</label>)}</div>
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn">{editing ? 'Save changes' : 'Add section'}</button>
          {editing && <button type="button" className="btn plain" onClick={reset}>Cancel</button>}
        </div>
      </form>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Name</th><th>Semester</th><th>Students</th><th>Off days</th><th /></tr></thead>
          <tbody>
            {(data || []).map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td><td>{s.semester}</td><td>{s.size}</td><td>{s.offDays.join(', ') || '-'}</td>
                <td className="actions"><button className="btn plain" onClick={() => { setEditing(s.id); setForm({ name: s.name, semester: s.semester, size: s.size, offDays: s.offDays }); window.scrollTo({ top: 0 }); }}>Edit</button><button className="btn plain warn" onClick={() => remove(s)}>Delete</button></td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan="5" className="muted">No sections yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
