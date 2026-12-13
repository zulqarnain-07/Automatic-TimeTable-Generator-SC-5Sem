import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Msg, PageHead, useLoad, fmtDate } from '../components/ui.jsx';

export default function Dashboard() {
  const { publishTick } = useAuth();
  const { data, error } = useLoad(() => api('/dashboard'), [publishTick]);
  if (error) return <Msg>{error}</Msg>;
  if (!data) return <p>Loading...</p>;
  const { counts, published, latestDraft, activity, issues } = data;
  const max = Math.max(1, ...activity.map((a) => a.count));
  return (
    <>
      <PageHead title="Dashboard" sub="Department overview" />
      <div className="panel">
        <div className="stats">
          {[['teachers', 'Teachers'], ['courses', 'Courses'], ['sections', 'Sections'], ['rooms', 'Rooms'], ['assignments', 'Assignments'], ['versions', 'Timetable versions']].map(([k, label]) => (
            <div className="stat" key={k}><b>{counts[k]}</b>{label}</div>
          ))}
        </div>
      </div>
      <div className="grid2">
        <div className="panel">
          <h2>Timetable status</h2>
          <p><strong>Published:</strong> {published ? <>version {published.version}, {published.sessions} sessions, {fmtDate(published.publishedAt)} - <Link to={`/timetables/${published.id}`}>open</Link></> : 'nothing published yet.'}</p>
          <p><strong>Latest draft:</strong> {latestDraft ? <>version {latestDraft.version}, {latestDraft.complete ? 'complete' : `incomplete (${latestDraft.unallocated} missing)`} - <Link to={`/timetables/${latestDraft.id}`}>open</Link></> : 'none.'}</p>
          <Link className="btn" to="/generate" style={{ textDecoration: 'none', display: 'inline-block' }}>Generate a new draft</Link>
        </div>
        <div className="panel">
          <h2>Input data check</h2>
          {issues.errors + issues.warnings === 0
            ? <p>No known conflicts in the scheduling data.</p>
            : <p>{issues.errors} conflict(s) and {issues.warnings} warning(s) found. <Link to="/generate">Review on the Generate page</Link>.</p>}
        </div>
      </div>
      <div className="panel">
        <h2>Drafts generated in the last 7 days</h2>
        <div className="bars" role="img" aria-label="Drafts generated per day">
          {activity.map((a) => (
            <div className="bar" key={a.date}>
              <span>{a.count}</span>
              <i style={{ height: `${(a.count / max) * 80}%` }} />
              <span className="muted">{a.label}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
