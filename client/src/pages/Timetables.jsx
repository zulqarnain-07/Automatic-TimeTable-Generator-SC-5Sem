import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Msg, PageHead, StatusTag, fmtDate, useLoad } from '../components/ui.jsx';

export default function Timetables() {
  const { data, reload, error: loadError } = useLoad(() => api('/timetables'));
  const [error, setError] = useState('');
  const publish = async (t) => {
    if (!window.confirm(`Publish version ${t.version}? Teachers and students will see it immediately.`)) return;
    try { await api(`/timetables/${t.id}/publish`, { method: 'POST' }); reload(); } catch (err) { setError(err.message); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete version ${t.version}?`)) return;
    try { await api(`/timetables/${t.id}`, { method: 'DELETE' }); reload(); } catch (err) { setError(err.message); }
  };
  return (
    <>
      <PageHead title="Timetable versions" sub="Drafts, the live published timetable, and earlier published versions">
        <Link className="btn" to="/generate" style={{ textDecoration: 'none' }}>Generate new draft</Link>
        <Link className="btn alt" to="/compare" style={{ textDecoration: 'none' }}>Compare versions</Link>
      </PageHead>
      <Msg>{error || loadError}</Msg>
      <div className="panel scroll">
        <table className="list">
          <thead><tr><th>Version</th><th>Status</th><th>Sessions</th><th>Generated</th><th>Published</th><th /></tr></thead>
          <tbody>
            {(data || []).map((t) => (
              <tr key={t.id}>
                <td>{t.version}</td>
                <td><StatusTag t={t} /></td>
                <td>{t.sessions}</td>
                <td>{fmtDate(t.createdAt)}</td>
                <td>{fmtDate(t.publishedAt)}</td>
                <td className="actions">
                  <Link to={`/timetables/${t.id}`}>Open</Link>
                  {t.status === 'draft' && <button className="btn plain" onClick={() => publish(t)}>Publish</button>}
                  {t.status !== 'published' && <button className="btn plain warn" onClick={() => remove(t)}>Delete</button>}
                </td>
              </tr>
            ))}
            {data?.length === 0 && <tr><td colSpan="6" className="muted">No timetables yet. Generate your first draft.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
