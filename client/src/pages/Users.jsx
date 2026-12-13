import { useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

const blank = { name: '', email: '', password: '', role: 'teacher', teacher: '', section: '' };

export default function Users() {
  const users = useLoad(() => api('/users'));
  const teachers = useLoad(() => api('/teachers'));
  const sections = useLoad(() => api('/sections'));
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const add = async (e) => {
    e.preventDefault(); setError(''); setInfo('');
    try { await api('/users', { method: 'POST', body: form }); setForm(blank); users.reload(); setInfo('Account created.'); } catch (err) { setError(err.message); }
  };
  const remove = async (u) => {
    if (!window.confirm(`Delete the account of ${u.name}?`)) return;
    try { await api(`/users/${u.id}`, { method: 'DELETE' }); users.reload(); } catch (err) { setError(err.message); }
  };
  const reset = async (u) => {
    const password = window.prompt(`New password for ${u.name} (at least 8 characters):`);
    if (!password) return;
    try { await api(`/users/${u.id}`, { method: 'PUT', body: { password } }); setInfo('Password updated.'); } catch (err) { setError(err.message); }
  };
  return (
    <>
      <PageHead title="User accounts" sub="Coordinator, teacher and student logins" />
      <Msg>{error}</Msg>
      <Msg kind="info">{info}</Msg>
      <form className="panel" onSubmit={add}>
        <h2>Create account</h2>
        <div className="fields">
          <div><label htmlFor="un">Name</label><input id="un" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label htmlFor="ue">Email</label><input id="ue" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
          <div><label htmlFor="up">Password (min 8)</label><input id="up" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
          <div>
            <label htmlFor="ur">Role</label>
            <select id="ur" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="teacher">Teacher</option><option value="student">Student</option><option value="coordinator">Coordinator</option>
            </select>
          </div>
          {form.role === 'teacher' && (
            <div><label htmlFor="ut">Teacher profile</label>
              <select id="ut" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })} required>
                <option value="">Choose</option>{(teachers.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></div>
          )}
          {form.role === 'student' && (
            <div><label htmlFor="us">Section</label>
              <select id="us" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} required>
                <option value="">Choose</option>{(sections.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></div>
          )}
        </div>
        <div style={{ marginTop: 16 }}><button className="btn">Create account</button></div>
      </form>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Linked to</th><th /></tr></thead>
          <tbody>
            {(users.data || []).map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.teacher?.name || u.section?.name || '-'}</td>
                <td className="actions"><button className="btn plain" onClick={() => reset(u)}>Reset password</button><button className="btn plain warn" onClick={() => remove(u)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
