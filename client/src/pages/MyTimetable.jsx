import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Grid from '../components/Grid.jsx';
import { exportCsv, exportPdf } from '../components/exporters.js';
import { Msg, PageHead, fmtDate, useLoad } from '../components/ui.jsx';

/** Teacher: own published schedule. Student: published timetable of their section. */
export default function MyTimetable() {
  const { user, publishTick } = useAuth();
  const { data, error } = useLoad(() => api('/timetables/published'), [publishTick]);
  if (error) return <Msg>{error}</Msg>;
  if (!data) return <p>Loading...</p>;
  if (!data.published) return (<><PageHead title="Timetable" /><div className="panel">No timetable has been published yet. You will be notified here when one is.</div></>);

  const mode = user.role === 'teacher' ? 'teacher' : 'section';
  const title = user.role === 'teacher' ? `Teaching schedule - ${user.name}` : `Timetable - ${data.entries[0]?.sectionName || 'your section'}`;
  const subtitle = `Version ${data.published.version}, published ${fmtDate(data.published.publishedAt)}`;
  return (
    <>
      <PageHead title={title} sub={subtitle}>
        <button className="btn" onClick={() => window.print()}>Print</button>
        <button className="btn alt" onClick={() => exportPdf({ title, subtitle, periods: data.periods, entries: data.entries, mode, filename: 'timetable.pdf' })}>PDF</button>
        <button className="btn alt" onClick={() => exportCsv({ entries: data.entries, periods: data.periods, filename: 'timetable.csv' })}>CSV</button>
      </PageHead>
      {data.entries.length === 0 ? <div className="panel">You have no sessions in the published timetable.</div> : (
        <div className="panel"><Grid periods={data.periods} entries={data.entries} mode={mode} /></div>
      )}
    </>
  );
}
