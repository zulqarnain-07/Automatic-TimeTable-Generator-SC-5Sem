import { useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

const blank = { code: '', title: '', creditHours: 3, isLab: false, teacher: '' };

export default function Courses() {
  const courses = useLoad(() => api('/courses'));
  const teachers = useLoad(() => api('/teachers'));
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const tname = (id) => teachers.data?.find((t) => t.id === id)?.name || '-';

  const reset = () => { setEditing(null); setForm(blank); };
  const save = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api(editing ? `/courses/${editing}` : '/courses', { method: editing ? 'PUT' : 'POST', body: form });
      reset(); courses.reload(); teachers.reload();
    } catch (err) { setError(err.message); }
  };
  const edit = (c) => { setEditing(c.id); setForm({ code: c.code, title: c.title, creditHours: c.creditHours, isLab: c.isLab, teacher: c.teacher || '' }); window.scrollTo({ top: 0 }); };
  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.code}?`)) return;
    try { await api(`/courses/${c.id}`, { method: 'DELETE' }); courses.reload(); teachers.reload(); } catch (err) { setError(err.message); }
  };

  return (
    <>
      <PageHead title="Courses" sub="Weekly hours follow credit hours: 3 cr = 3 h, 2 cr = 2 h, 1 cr = 1 h. A lab is one 3-hour consecutive class." />
      <Msg>{error}</Msg>
      <form className="panel" onSubmit={save}>
        <h2>{editing ? 'Edit course' : 'Add course'}</h2>
        <div className="fields">
          <div><label htmlFor="cc">Code</label><input id="cc" type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></div>
          <div><label htmlFor="ct">Title</label><input id="ct" type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></div>
          <div>
            <label htmlFor="ch">Credit hours</label>
            <select id="ch" value={form.isLab ? 1 : form.creditHours} disabled={form.isLab} onChange={(e) => setForm({ ...form, creditHours: Number(e.target.value) })}>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cteacher">Teacher</label>
            <select id="cteacher" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })}>
              <option value="">Not set</option>
              {(teachers.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <label className="check"><input type="checkbox" checked={form.isLab} onChange={(e) => setForm({ ...form, isLab: e.target.checked, creditHours: 1 })} />Lab course (one 3-hour block per week, lab room)</label>
        </div>
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn">{editing ? 'Save changes' : 'Add course'}</button>
          {editing && <button type="button" className="btn plain" onClick={reset}>Cancel</button>}
        </div>
      </form>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Code</th><th>Title</th><th>Type</th><th>Credit hrs</th><th>Hours per week</th><th>Sessions</th><th>Teacher</th><th /></tr></thead>
          <tbody>
            {(courses.data || []).map((c) => (
              <tr key={c.id}>
                <td>{c.code}</td><td>{c.title}</td><td>{c.isLab ? 'Lab' : 'Theory'}</td><td>{c.creditHours}</td><td>{c.weeklyHours}</td><td>{c.sessions}</td><td>{tname(c.teacher)}</td>
                <td className="actions"><button className="btn plain" onClick={() => edit(c)}>Edit</button><button className="btn plain warn" onClick={() => remove(c)}>Delete</button></td>
              </tr>
            ))}
            {courses.data?.length === 0 && <tr><td colSpan="8" className="muted">No courses yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
