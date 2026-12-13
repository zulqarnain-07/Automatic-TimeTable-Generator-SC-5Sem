import { useState } from 'react';
import { api } from '../api.js';
import { DAYS, SHORT } from '../constants.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

const blank = { name: '', email: '', dayOff: '', courseIds: [], unavailable: [] };

export default function Teachers() {
  const teachers = useLoad(() => api('/teachers'));
  const courses = useLoad(() => api('/courses'));
  const settings = useLoad(() => api('/settings'));
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const periods = (settings.data?.periods || []).map((p, i) => ({ ...p, i })).filter((p) => !p.isBreak);
  const unav = new Set(form.unavailable.map((u) => `${u.day}|${u.period}`));
  const toggle = (day, period) => {
    const k = `${day}|${period}`;
    const next = new Set(unav);
    if (next.has(k)) next.delete(k); else next.add(k);
    setForm({ ...form, unavailable: [...next].map((x) => { const [d, p] = x.split('|'); return { day: d, period: Number(p) }; }) });
  };
  const toggleCourse = (id) => setForm({ ...form, courseIds: form.courseIds.includes(id) ? form.courseIds.filter((c) => c !== id) : [...form.courseIds, id] });

  const edit = (t) => {
    setEditing(t.id); setError('');
    setForm({ name: t.name, email: t.email || '', dayOff: t.dayOff || '', courseIds: t.courses.map((c) => c.id), unavailable: t.unavailable || [] });
    window.scrollTo({ top: 0 });
  };
  const reset = () => { setEditing(null); setForm(blank); };
  const save = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api(editing ? `/teachers/${editing}` : '/teachers', { method: editing ? 'PUT' : 'POST', body: form });
      reset(); teachers.reload(); courses.reload();
    } catch (err) { setError(err.message); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete ${t.name}?`)) return;
    try { await api(`/teachers/${t.id}`, { method: 'DELETE' }); teachers.reload(); courses.reload(); } catch (err) { setError(err.message); }
  };

  return (
    <>
      <PageHead title="Teachers" sub="Teachers, the courses they teach, one weekly day off and period availability" />
      <Msg>{error}</Msg>
      <form className="panel" onSubmit={save}>
        <h2>{editing ? 'Edit teacher' : 'Add teacher'}</h2>
        <div className="fields">
          <div><label htmlFor="tn">Name</label><input id="tn" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label htmlFor="te">Email (optional)</label><input id="te" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div>
            <label htmlFor="td">Weekly day off</label>
            <select id="td" value={form.dayOff} onChange={(e) => setForm({ ...form, dayOff: e.target.value })}>
              <option value="">No day off</option>
              {DAYS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
        </div>
        {form.dayOff && <p className="small muted" style={{ marginTop: 8 }}>No class will be scheduled for this teacher on {form.dayOff}.</p>}

        <h3 style={{ marginTop: 18 }}>Courses this teacher teaches</h3>
        {courses.data?.length ? (
          <div className="checks">
            {courses.data.map((c) => (
              <label className="check" key={c.id}>
                <input type="checkbox" checked={form.courseIds.includes(c.id)} onChange={() => toggleCourse(c.id)} />
                {c.code} {c.title}{c.teacher && c.teacher !== editing && !form.courseIds.includes(c.id) ? ' (has another teacher)' : ''}
              </label>
            ))}
          </div>
        ) : <p className="muted">Add courses first, or set the teacher from the Courses page.</p>}

        <h3 style={{ marginTop: 18 }}>Unavailable periods</h3>
        <p className="small muted">Tick the periods when this teacher cannot teach. A full day off is set above.</p>
        <div className="scroll">
          <table className="list" style={{ maxWidth: 640 }}>
            <thead><tr><th>Period</th>{DAYS.map((d) => <th key={d}>{SHORT[d]}</th>)}</tr></thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.i}>
                  <td>{p.label}</td>
                  {DAYS.map((d) => (
                    <td key={d}>
                      <input type="checkbox" aria-label={`${d} ${p.label} unavailable`} checked={form.dayOff === d || unav.has(`${d}|${p.i}`)} disabled={form.dayOff === d} onChange={() => toggle(d, p.i)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn">{editing ? 'Save changes' : 'Add teacher'}</button>
          {editing && <button type="button" className="btn plain" onClick={reset}>Cancel</button>}
        </div>
      </form>

      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Name</th><th>Day off</th><th>Courses</th><th>Unavailable periods</th><th /></tr></thead>
          <tbody>
            {(teachers.data || []).map((t) => (
              <tr key={t.id}>
                <td>{t.name}<div className="small muted">{t.email}</div></td>
                <td>{t.dayOff || '-'}</td>
                <td>{t.courses.map((c) => c.code).join(', ') || '-'}</td>
                <td>{t.unavailable?.length || 0}</td>
                <td className="actions"><button className="btn plain" onClick={() => edit(t)}>Edit</button><button className="btn plain warn" onClick={() => remove(t)}>Delete</button></td>
              </tr>
            ))}
            {teachers.data?.length === 0 && <tr><td colSpan="5" className="muted">No teachers yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
