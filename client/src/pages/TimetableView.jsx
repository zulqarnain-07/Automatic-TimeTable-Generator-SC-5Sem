import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../api.js';
import Grid from '../components/Grid.jsx';
import { exportCsv, exportPdf } from '../components/exporters.js';
import { Msg, PageHead, StatusTag, Violations, fmtDate, useLoad } from '../components/ui.jsx';

const MODES = [['section', 'Section', 'sectionName'], ['teacher', 'Teacher', 'teacherName'], ['room', 'Room', 'roomNumber']];

/** Lets the coordinator pick one of the server-validated positions (day + period + room). */
function PlacementPicker({ options, onApply, applyLabel, busy }) {
  const [slot, setSlot] = useState('');
  const [room, setRoom] = useState('');
  const periods = options.periods;
  const chosen = options.list.find((o) => `${o.day}|${o.start}` === slot);
  useEffect(() => { setRoom(chosen?.rooms[0]?.id || ''); }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!options.list.length) return <p>No valid position exists for this session. Free up a teacher, section or room first.</p>;
  return (
    <div className="fields" style={{ marginTop: 8 }}>
      <div>
        <label htmlFor="slot">New day and time ({options.list.length} valid)</label>
        <select id="slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
          <option value="">Choose</option>
          {options.list.map((o) => <option key={`${o.day}|${o.start}`} value={`${o.day}|${o.start}`}>{o.day}, {periods[o.start]?.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="roomsel">Room</label>
        <select id="roomsel" value={room} onChange={(e) => setRoom(e.target.value)} disabled={!chosen}>
          {chosen?.rooms.map((r) => <option key={r.id} value={r.id}>{r.roomNumber} ({r.capacity} seats)</option>)}
        </select>
      </div>
      <div><button className="btn" disabled={!chosen || !room || busy} onClick={() => onApply({ day: chosen.day, start: chosen.start, room })}>{applyLabel}</button></div>
    </div>
  );
}

export default function TimetableView() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: tt, error: loadError, reload } = useLoad(() => api(`/timetables/${id}`), [id]);
  const [mode, setMode] = useState('section');
  const [entity, setEntity] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [options, setOptions] = useState(null); // { list, periods, for }
  const [error, setError] = useState('');
  const [violations, setViolations] = useState([]);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');

  const editable = tt?.status === 'draft';
  const entities = useMemo(() => {
    if (!tt) return [];
    const [, , label] = MODES.find((m) => m[0] === mode);
    const map = new Map();
    tt.entries.forEach((e) => map.set(e[mode], e[label]));
    return [...map.entries()].map(([value, name]) => ({ value, name })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [tt, mode]);

  useEffect(() => { if (entities.length && !entities.some((e) => e.value === entity)) setEntity(entities[0].value); }, [entities, entity]);

  if (loadError) return <Msg>{loadError}</Msg>;
  if (!tt) return <p>Loading...</p>;

  const visible = tt.entries.filter((e) => e[mode] === entity);
  const selected = tt.entries.find((e) => e.id === selectedId);
  const entityName = entities.find((e) => e.value === entity)?.name || '';
  const modeLabel = MODES.find((m) => m[0] === mode)[1];
  const title = `Version ${tt.version}`;
  const subtitle = `${modeLabel}: ${entityName}`;

  const fail = (err) => {
    setError(err.message);
    setViolations(err instanceof ApiError ? err.data?.violations || [] : []);
  };
  const clear = () => { setError(''); setViolations([]); setInfo(''); };
  const refresh = async () => { await reload(); setOptions(null); };

  const findPositions = async (body, forKey) => {
    clear(); setBusy(true);
    try { setOptions({ list: await api(`/timetables/${tt.id}/options`, { method: 'POST', body }), periods: tt.periods, for: forKey }); } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const move = async (place) => {
    clear(); setBusy(true);
    try { await api(`/timetables/${tt.id}/entries/${selected.id}`, { method: 'PATCH', body: place }); setInfo('Session moved.'); await refresh(); } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const place = async (u, p) => {
    clear(); setBusy(true);
    try { await api(`/timetables/${tt.id}/entries`, { method: 'POST', body: { assignment: u.assignment, length: u.length, ...p } }); setInfo('Session placed.'); await refresh(); } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm('Remove this session from the draft? It will be listed as unallocated.')) return;
    clear();
    try { await api(`/timetables/${tt.id}/entries/${selected.id}`, { method: 'DELETE' }); setSelectedId(null); await refresh(); } catch (err) { fail(err); }
  };
  const toggleLock = async () => {
    clear();
    try { await api(`/timetables/${tt.id}/entries/${selected.id}/lock`, { method: 'PATCH', body: { locked: !selected.locked } }); await refresh(); } catch (err) { fail(err); }
  };
  const publish = async () => {
    if (!window.confirm(`Publish version ${tt.version}? Teachers and students will see it immediately, and the current published version will be archived.`)) return;
    clear();
    try { await api(`/timetables/${tt.id}/publish`, { method: 'POST' }); setInfo('Published. Connected teachers and students were notified.'); await refresh(); } catch (err) { fail(err); }
  };
  const del = async () => {
    if (!window.confirm(`Delete version ${tt.version}?`)) return;
    try { await api(`/timetables/${tt.id}`, { method: 'DELETE' }); nav('/timetables'); } catch (err) { fail(err); }
  };
  const base = { periods: tt.periods, entries: visible, mode, filename: `timetable_v${tt.version}_${entityName}.pdf`.replace(/\s+/g, '_') };

  return (
    <>
      <PageHead title={`${title} `} sub={<><StatusTag t={tt} /> generated {fmtDate(tt.createdAt)}{tt.publishedAt ? `, published ${fmtDate(tt.publishedAt)}` : ''}</>}>
        <button className="btn" onClick={() => window.print()}>Print</button>
        <button className="btn alt" onClick={() => exportPdf({ ...base, title: `Timetable ${title}`, subtitle })}>PDF</button>
        <button className="btn alt" onClick={() => exportCsv({ entries: tt.entries, periods: tt.periods, filename: `timetable_v${tt.version}.csv` })}>CSV (all)</button>
        {editable && <button className="btn" onClick={publish} disabled={!tt.complete || tt.violations.length > 0}>Publish</button>}
        {tt.status !== 'published' && <button className="btn plain warn" onClick={del}>Delete</button>}
      </PageHead>

      <Msg>{error}</Msg>
      <Violations list={violations} />
      <Msg kind="info">{info}</Msg>
      {editable && !tt.complete && <Msg kind="error">This draft is incomplete: {tt.unallocated.length} required session(s) are missing. It cannot be published until they are placed.</Msg>}
      {editable && tt.violations.length > 0 && <Violations list={tt.violations} title="This draft has conflicts and cannot be published:" />}
      {tt.generation?.message && editable && <Msg kind="plain">{tt.generation.message}</Msg>}

      <div className="panel no-print">
        <div className="fields" style={{ maxWidth: 640 }}>
          <div>
            <label htmlFor="vm">View by</label>
            <select id="vm" value={mode} onChange={(e) => { setMode(e.target.value); setEntity(''); setSelectedId(null); }}>
              {MODES.map((m) => <option key={m[0]} value={m[0]}>{m[1]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ve">{modeLabel}</label>
            <select id="ve" value={entity} onChange={(e) => { setEntity(e.target.value); setSelectedId(null); }}>
              {entities.map((e) => <option key={e.value} value={e.value}>{e.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2 className="print-only">{title} - {subtitle}</h2>
        <Grid periods={tt.periods} entries={visible} mode={mode} onSelect={editable ? (e) => { setSelectedId(e.id); setOptions(null); clear(); } : undefined} selectedId={selectedId} />
        {editable && <p className="small muted no-print" style={{ marginTop: 10 }}>Select a session to move, lock or remove it. Dark teal = theory session, brown = 3-hour lab.</p>}
      </div>

      {editable && selected && (
        <div className="panel no-print">
          <h2>{selected.courseCode} - {selected.courseTitle}</h2>
          <p>{selected.sectionName}, {selected.teacherName}, room {selected.roomNumber}<br />{selected.day}, {tt.periods[selected.start]?.start} to {tt.periods[selected.start + selected.length - 1]?.end} ({selected.length} h){selected.locked ? ', locked' : ''}</p>
          <div className="actions">
            <button className="btn" disabled={busy} onClick={() => findPositions({ entryId: selected.id }, selected.id)}>Find valid positions</button>
            <button className="btn alt" onClick={toggleLock}>{selected.locked ? 'Unlock' : 'Lock in place'}</button>
            <button className="btn plain warn" onClick={remove}>Remove session</button>
          </div>
          {options?.for === selected.id && <PlacementPicker options={options} onApply={move} applyLabel="Move here" busy={busy} />}
        </div>
      )}

      {editable && tt.unallocated.length > 0 && (
        <div className="panel no-print">
          <h2>Unallocated sessions ({tt.unallocated.length})</h2>
          {tt.unallocated.map((u, i) => {
            const key = `${u.assignment}|${u.length}|${i}`;
            return (
              <div key={key} style={{ marginBottom: 16 }}>
                <strong>{u.sectionName} - {u.courseCode} {u.courseTitle}</strong> ({u.length} h, {u.teacherName})
                <div className="small muted">{u.reason}</div>
                <button className="btn alt" style={{ marginTop: 6 }} disabled={busy} onClick={() => findPositions({ assignment: u.assignment, length: u.length }, key)}>Find valid positions</button>
                {options?.for === key && <PlacementPicker options={options} onApply={(p) => place(u, p)} applyLabel="Place here" busy={busy} />}
              </div>
            );
          })}
        </div>
      )}
      {!editable && tt.unallocated.length > 0 && (
        <div className="panel"><h2>Missing sessions</h2><ul>{tt.unallocated.map((u, i) => <li key={i}>{u.sectionName} - {u.courseCode} ({u.length} h)</li>)}</ul></div>
      )}
    </>
  );
}
