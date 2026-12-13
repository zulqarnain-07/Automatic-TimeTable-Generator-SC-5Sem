import { DAYS, SHORT } from '../constants.js';

/**
 * Weekly timetable grid. Rows are periods, columns are days. A 3-hour lab is drawn as one tall cell.
 * `mode` decides which secondary details are shown: section view shows teacher + room, etc.
 */
export default function Grid({ periods, entries, mode = 'section', onSelect, selectedId }) {
  const byStart = new Map();
  const covered = new Set();
  let overlap = false;
  for (const e of entries) {
    const k = `${e.day}|${e.start}`;
    byStart.set(k, [...(byStart.get(k) || []), e]);
    for (let p = e.start + 1; p < e.start + e.length; p++) {
      const ck = `${e.day}|${p}`;
      if (covered.has(ck) || byStart.has(ck)) overlap = true;
      covered.add(ck);
    }
  }
  // Rare: a session starts inside another one's span (only possible in a conflicted draft) - draw every period separately.
  const flat = overlap;

  const detail = (e) => {
    if (mode === 'teacher') return `${e.sectionName} - ${e.roomNumber}`;
    if (mode === 'room') return `${e.sectionName} - ${e.teacherName}`;
    return `${e.teacherName} - ${e.roomNumber}`;
  };
  const Tag = onSelect ? 'button' : 'div';
  const Session = ({ e }) => (
    <Tag {...(onSelect ? { type: 'button', onClick: () => onSelect(e) } : {})} className={`sess ${e.isLab ? 'lab' : ''} ${selectedId === e.id ? 'selected' : ''} ${onSelect ? '' : 'static'}`}>
      <b>{e.courseCode}{e.isLab ? ' (Lab)' : ''}</b>
      {e.courseTitle}<br />{detail(e)}
      {e.locked && <><br />Locked</>}
    </Tag>
  );

  return (
    <div className="scroll">
      <table className="tt">
        <thead>
          <tr><th className="time">Time</th>{DAYS.map((d) => <th key={d}>{SHORT[d]}</th>)}</tr>
        </thead>
        <tbody>
          {periods.map((p, i) => (
            <tr key={i} className={p.isBreak ? 'break' : ''}>
              <td className="time">{p.isBreak ? 'Break' : p.label}</td>
              {p.isBreak ? <td colSpan={DAYS.length}>Break</td> : DAYS.map((d) => {
                const k = `${d}|${i}`;
                if (!flat && covered.has(k)) return null;
                const starting = byStart.get(k) || [];
                const continuing = flat ? entries.filter((e) => e.day === d && i > e.start && i < e.start + e.length) : [];
                const all = [...starting, ...continuing];
                const span = !flat && starting.length ? Math.max(...starting.map((e) => e.length)) : 1;
                return (
                  <td key={d} rowSpan={span}>
                    {all.map((e) => <Session key={e.id + i} e={e} />)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
