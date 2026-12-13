import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Msg, PageHead, useLoad } from '../components/ui.jsx';

export default function Generate() {
  const pre = useLoad(() => api('/preflight'));
  const sections = useLoad(() => api('/sections'));
  const versions = useLoad(() => api('/timetables'));
  const [picked, setPicked] = useState(null); // null = all sections
  const [keepLocked, setKeepLocked] = useState(false);
  const [baseId, setBaseId] = useState('');
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const all = sections.data || [];
  const chosen = picked ?? all.map((s) => s.id);
  const toggle = (id) => setPicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  const run = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      const body = { sectionIds: chosen, keepLocked, baseId: baseId || undefined, seed: seed || undefined };
      const r = await api('/timetables/generate', { method: 'POST', body });
      const detail = await api(`/timetables/${r.id}`);
      setResult(detail); versions.reload();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const partial = chosen.length > 0 && chosen.length < all.length;
  const outcomeText = { complete: 'Complete timetable found', incomplete: 'Draft is incomplete', limit_reached: 'Search limit reached' };

  return (
    <>
      <PageHead title="Generate timetable" sub="Each run creates a new draft. The published timetable is not changed until you publish." />
      <div className="panel">
        <h2>Input data check</h2>
        <button className="btn alt" onClick={pre.reload}>Check again</button>
        {pre.data && (pre.data.issues.length === 0
          ? <p style={{ marginTop: 10 }}>No known conflicts in the scheduling data.</p>
          : <ul style={{ marginTop: 10 }}>{pre.data.issues.map((i, k) => <li key={k}><strong>{i.severity === 'error' ? 'Conflict:' : 'Warning:'}</strong> {i.message}</li>)}</ul>)}
        {pre.data?.errors > 0 && <p className="small muted">Sessions affected by a conflict cannot be placed; the draft will list them as unallocated.</p>}
      </div>

      <div className="panel">
        <h2>Options</h2>
        <h3>Sections to generate</h3>
        <div className="checks">
          {all.map((s) => <label className="check" key={s.id}><input type="checkbox" checked={chosen.includes(s.id)} onChange={() => toggle(s.id)} />{s.name}</label>)}
        </div>
        {partial && (
          <div style={{ marginTop: 14, maxWidth: 420 }}>
            <label htmlFor="base">Keep other sections as in</label>
            <select id="base" value={baseId} onChange={(e) => setBaseId(e.target.value)}>
              <option value="">Published version (or latest draft)</option>
              {(versions.data || []).map((v) => <option key={v.id} value={v.id}>Version {v.version} ({v.status})</option>)}
            </select>
            <p className="small muted">Sections you do not select keep their sessions, and new sessions avoid their teachers and rooms.</p>
          </div>
        )}
        <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={keepLocked} onChange={(e) => setKeepLocked(e.target.checked)} />Keep sessions that were locked in the base timetable</label>
        <div style={{ marginTop: 14, maxWidth: 220 }}>
          <label htmlFor="seed">Variant number (optional)</label>
          <input id="seed" type="number" min="1" value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="random" />
        </div>
        <div style={{ marginTop: 18 }}>
          <button className="btn" onClick={run} disabled={busy || !chosen.length}>{busy ? 'Generating...' : 'Generate draft'}</button>
        </div>
      </div>

      <Msg>{error}</Msg>
      {result && (
        <div className="panel">
          <h2>Version {result.version}: {outcomeText[result.generation.outcome] || result.generation.outcome}</h2>
          <p>{result.generation.message}</p>
          <p className="small muted">{result.entries.length} sessions placed - {result.generation.nodes} search steps - {result.generation.ms} ms - variant {result.generation.seed}</p>
          {result.unallocated.length > 0 && (
            <>
              <h3>Unallocated sessions ({result.unallocated.length})</h3>
              <ul>{result.unallocated.map((u, i) => <li key={i}><strong>{u.sectionName} - {u.courseCode}</strong> ({u.length} h, {u.teacherName}): {u.reason}</li>)}</ul>
            </>
          )}
          <Link className="btn" to={`/timetables/${result.id}`} style={{ textDecoration: 'none', display: 'inline-block' }}>Open draft</Link>
        </div>
      )}
    </>
  );
}
