import { useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

export default function Assignments() {
  const list = useLoad(() => api('/assignments'));
  const sections = useLoad(() => api('/sections'));
  const courses = useLoad(() => api('/courses'));
  const teachers = useLoad(() => api('/teachers'));
  const [section, setSection] = useState('');
  const [picked, setPicked] = useState([]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const assigned = new Set((list.data || []).filter((a) => a.section === section).map((a) => a.course));
  const available = (courses.data || []).filter((c) => !assigned.has(c.id));
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);

  const add = async (e) => {
    e.preventDefault(); setError(''); setInfo('');
    try {
      const r = await api('/assignments/bulk', { method: 'POST', body: { section, courseIds: picked } });
      setPicked([]); list.reload();
      setInfo(`${r.created} assignment(s) added.${r.skipped.length ? ` Skipped: ${r.skipped.join(' ')}` : ''}`);
    } catch (err) { setError(err.message); }
  };
  const setTeacher = async (a, teacher) => {
    try { await api(`/assignments/${a.id}`, { method: 'PUT', body: { teacher } }); list.reload(); } catch (err) { setError(err.message); }
  };
  const remove = async (a) => {
    try { await api(`/assignments/${a.id}`, { method: 'DELETE' }); list.reload(); } catch (err) { setError(err.message); }
  };

  const totals = {};
  (list.data || []).forEach((a) => { totals[a.sectionName] = (totals[a.sectionName] || 0) + a.weeklyHours; });

  return (
    <>
      <PageHead title="Teaching assignments" sub="Which teacher teaches which course to which section. Weekly sessions follow the course." />
      <Msg>{error}</Msg>
      <Msg kind="info">{info}</Msg>
      <form className="panel" onSubmit={add}>
        <h2>Assign courses to a section</h2>
        <div className="fields" style={{ maxWidth: 360 }}>
          <div>
            <label htmlFor="as">Section</label>
            <select id="as" value={section} onChange={(e) => { setSection(e.target.value); setPicked([]); }} required>
              <option value="">Choose a section</option>
              {(sections.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
        {section && (
          <>
            <h3 style={{ marginTop: 16 }}>Courses (taught by each course's teacher; change it in the table below)</h3>
            {available.length === 0 ? <p className="muted">Every course is already assigned to this section.</p> : (
              <div className="checks">
                {available.map((c) => (
                  <label className="check" key={c.id}>
                    <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />
                    {c.code} {c.title} ({c.weeklyHours} h){!c.teacher && ' - no teacher set'}
                  </label>
                ))}
              </div>
            )}
            <div style={{ marginTop: 14 }}><button className="btn" disabled={!picked.length}>Add selected</button></div>
          </>
        )}
      </form>
      <div className="panel">
        <h2>Weekly hours per section</h2>
        <div className="stats">{Object.entries(totals).map(([k, v]) => <div className="stat" key={k}><b>{v}</b>{k} hours/week</div>)}{!Object.keys(totals).length && <span className="muted">No assignments yet.</span>}</div>
      </div>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Section</th><th>Course</th><th>Weekly hours</th><th>Teacher</th><th /></tr></thead>
          <tbody>
            {(list.data || []).map((a) => (
              <tr key={a.id}>
                <td>{a.sectionName}</td>
                <td>{a.courseCode} {a.courseTitle}{a.isLab ? ' (Lab)' : ''}</td>
                <td>{a.weeklyHours}</td>
                <td>
                  <select aria-label={`Teacher for ${a.courseCode} in ${a.sectionName}`} value={a.teacher} onChange={(e) => setTeacher(a, e.target.value)}>
                    {(teachers.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </td>
                <td><button className="btn plain warn" onClick={() => remove(a)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
