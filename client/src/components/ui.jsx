import { useCallback, useEffect, useState } from 'react';

/** Load data from the API and expose reload/loading/error. */
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await fn()); setError(''); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function Msg({ kind = 'error', children, onClose }) {
  if (!children) return null;
  const prefix = kind === 'error' ? 'Error: ' : kind === 'info' ? 'Note: ' : '';
  return (
    <div className={`msg ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {prefix}{children}
      {onClose && <> <button className="btn plain" style={{ color: 'inherit' }} onClick={onClose}>Dismiss</button></>}
    </div>
  );
}

export function Violations({ list, title = 'This change would break these rules:' }) {
  if (!list?.length) return null;
  return (
    <div className="msg error" role="alert">
      {title}
      <ul>{list.map((v, i) => <li key={i}>{v.message}</li>)}</ul>
    </div>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="head">
      <div><h1>{title}</h1>{sub && <div className="muted">{sub}</div>}</div>
      <div className="actions no-print">{children}</div>
    </div>
  );
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

export function StatusTag({ t }) {
  if (t.status === 'published') return <span className="tag teal">Published</span>;
  if (t.status === 'archived') return <span className="tag">Archived</span>;
  return t.complete ? <span className="tag">Draft (complete)</span> : <span className="tag brown">Draft - incomplete ({t.unallocated?.length ?? t.unallocated} missing)</span>;
}
