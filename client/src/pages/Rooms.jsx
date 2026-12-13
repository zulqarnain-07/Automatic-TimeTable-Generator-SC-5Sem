import { useState } from 'react';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

const blank = { roomNumber: '', type: 'Lecture', capacity: 50 };

export default function Rooms() {
  const { data, reload } = useLoad(() => api('/rooms'));
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const reset = () => { setEditing(null); setForm(blank); };
  const save = async (e) => {
    e.preventDefault(); setError('');
    try { await api(editing ? `/rooms/${editing}` : '/rooms', { method: editing ? 'PUT' : 'POST', body: form }); reset(); reload(); } catch (err) { setError(err.message); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Delete room ${r.roomNumber}?`)) return;
    try { await api(`/rooms/${r.id}`, { method: 'DELETE' }); reload(); } catch (err) { setError(err.message); }
  };
  return (
    <>
      <PageHead title="Rooms" sub="Lecture rooms and laboratories with their seating capacity" />
      <Msg>{error}</Msg>
      <form className="panel" onSubmit={save}>
        <h2>{editing ? 'Edit room' : 'Add room'}</h2>
        <div className="fields">
          <div><label htmlFor="rn">Room number</label><input id="rn" type="text" value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} required /></div>
          <div><label htmlFor="rt">Type</label><select id="rt" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option>Lecture</option><option>Lab</option></select></div>
          <div><label htmlFor="rc">Capacity (seats)</label><input id="rc" type="number" min="1" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} required /></div>
        </div>
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn">{editing ? 'Save changes' : 'Add room'}</button>
          {editing && <button type="button" className="btn plain" onClick={reset}>Cancel</button>}
        </div>
      </form>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Room</th><th>Type</th><th>Capacity</th><th /></tr></thead>
          <tbody>
            {(data || []).map((r) => (
              <tr key={r.id}>
                <td>{r.roomNumber}</td><td>{r.type}</td><td>{r.capacity}</td>
                <td className="actions"><button className="btn plain" onClick={() => { setEditing(r.id); setForm({ roomNumber: r.roomNumber, type: r.type, capacity: r.capacity }); window.scrollTo({ top: 0 }); }}>Edit</button><button className="btn plain warn" onClick={() => remove(r)}>Delete</button></td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan="4" className="muted">No rooms yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
