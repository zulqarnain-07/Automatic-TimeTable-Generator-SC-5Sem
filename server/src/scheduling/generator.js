import { DAYS, blockStarts, roomSuits } from './core.js';

/**
 * Constraint-based backtracking timetable generator.
 *
 * Every required weekly session is a task. The search repeatedly picks the most
 * constrained unplaced task (fewest feasible day/period options - "MRV"), tries its
 * options best-first, and backtracks when a choice leaves another task with no option
 * (forward checking). A node limit and a time limit bound the search; if either is hit the
 * result says so ("limit_reached") and never claims that no timetable exists.
 *
 * Hard constraints (all checked before a session is placed):
 *   - teacher / section / room never in two places at once
 *   - room type (Lecture/Lab) and capacity >= section size
 *   - teacher weekly day off + teacher unavailable periods
 *   - section off days
 *   - breaks are never used; lab sessions need 3 consecutive teaching periods
 *   - the same theory course at most once per day per section
 *   - daily hour limits for teachers and sections
 * Soft preferences (ordering heuristics only): balance load over the week, avoid gaps in a
 * section's day, use the smallest room that fits.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSchedule({ ctx, tasks, fixed = [], limits = {} }) {
  const startedAt = Date.now();
  const nP = ctx.periods.length;
  const maxT = ctx.settings.maxTeacherHoursPerDay;
  const maxS = ctx.settings.maxSectionHoursPerDay;
  const maxNodes = limits.maxNodes ?? 20000;
  const maxAttempts = limits.attempts ?? 6;
  const deadline = startedAt + (limits.maxSeconds ?? 10) * 1000;
  const baseSeed = limits.seed ?? 1;
  const allRooms = [...ctx.roomsById.values()].sort((a, b) => a.capacity - b.capacity);

  const n = tasks.length;
  const T = tasks;
  const sectionOf = T.map((t) => ctx.sectionsById.get(t.section));
  const teacherOf = T.map((t) => ctx.teachersById.get(t.teacher));

  // ---- static pre-processing: options that can never change during the search ----
  const staticOpts = T.map((t, i) => {
    const sec = sectionOf[i];
    const tea = teacherOf[i];
    const opts = [];
    if (!sec || !tea) return opts;
    for (let d = 0; d < DAYS.length; d++) {
      if ((sec.offDays || []).includes(DAYS[d])) continue;
      if (tea.dayOff === DAYS[d]) continue;
      for (const s of blockStarts(ctx.periods, t.length)) {
        let ok = true;
        for (let p = s; p < s + t.length; p++) if (tea._unavail.has(`${DAYS[d]}|${p}`)) { ok = false; break; }
        if (ok) opts.push({ d, s });
      }
    }
    return opts;
  });
  const compatRooms = T.map((t, i) => (sectionOf[i] ? allRooms.filter((r) => roomSuits(r, t, sectionOf[i])) : []));
  const siblings = T.map((t, i) => T.map((u, j) => (j !== i && u.assignment === t.assignment ? j : -1)).filter((j) => j >= 0));

  const impossible = new Set();
  T.forEach((_, i) => { if (!staticOpts[i].length || !compatRooms[i].length) impossible.add(i); });
  const active = T.map((_, i) => i).filter((i) => !impossible.has(i));

  // ---- search state ----
  const newState = () => {
    const st = { tBusy: new Set(), sBusy: new Set(), rBusy: new Set(), tLoad: new Map(), sLoad: new Map(), scDays: new Set(), placed: new Array(n).fill(null), count: 0 };
    for (const f of fixed) apply(st, f, DAYS.indexOf(f.day), f.start, String(f.room), true);
    return st;
  };
  function apply(st, t, d, s, roomId, add) {
    const op = add ? 'add' : 'delete';
    for (let p = s; p < s + t.length; p++) {
      st.tBusy[op](`${t.teacher}|${d}|${p}`);
      st.sBusy[op](`${t.section}|${d}|${p}`);
      st.rBusy[op](`${roomId}|${d}|${p}`);
    }
    const bump = (map, key) => map.set(key, (map.get(key) || 0) + (add ? t.length : -t.length));
    bump(st.tLoad, `${t.teacher}|${d}`);
    bump(st.sLoad, `${t.section}|${d}`);
    if (!t.isLab) st.scDays[op](`${t.section}|${t.course}|${d}`);
  }

  function slotOk(st, i, o) {
    const t = T[i];
    if (!t.isLab && st.scDays.has(`${t.section}|${t.course}|${o.d}`)) return false;
    if ((st.tLoad.get(`${t.teacher}|${o.d}`) || 0) + t.length > maxT) return false;
    if ((st.sLoad.get(`${t.section}|${o.d}`) || 0) + t.length > maxS) return false;
    for (let p = o.s; p < o.s + t.length; p++) {
      if (st.tBusy.has(`${t.teacher}|${o.d}|${p}`) || st.sBusy.has(`${t.section}|${o.d}|${p}`)) return false;
    }
    for (const j of siblings[i]) { // symmetry breaking between identical 1-hour sessions
      const pl = st.placed[j];
      if (!pl) continue;
      if (j < i && !(o.d > pl.d)) return false;
      if (j > i && !(o.d < pl.d)) return false;
    }
    return true;
  }
  const freeRooms = (st, i, o) => compatRooms[i].filter((r) => {
    for (let p = o.s; p < o.s + T[i].length; p++) if (st.rBusy.has(`${r.id}|${o.d}|${p}`)) return false;
    return true;
  });
  const hasFreeRoom = (st, i, o) => {
    for (const r of compatRooms[i]) {
      let free = true;
      for (let p = o.s; p < o.s + T[i].length; p++) if (st.rBusy.has(`${r.id}|${o.d}|${p}`)) { free = false; break; }
      if (free) return true;
    }
    return false;
  };
  const countOptions = (st, i, cap) => {
    let c = 0;
    for (const o of staticOpts[i]) {
      if (slotOk(st, i, o) && hasFreeRoom(st, i, o)) { c++; if (c >= cap) return c; }
    }
    return c;
  };

  function gapPenalty(st, t, o) {
    let lo = -1; let hi = -1; let any = false;
    for (let p = 0; p < nP; p++) {
      if (st.sBusy.has(`${t.section}|${o.d}|${p}`)) {
        any = true;
        if (p < o.s) lo = p; else if (p >= o.s + t.length && hi < 0) hi = p;
      }
    }
    if (!any) return o.s * 0.3;
    const between = (a, b) => { let c = 0; for (let p = a; p < b; p++) if (!ctxBreak[p]) c++; return c; };
    let gap = Infinity;
    if (lo >= 0) gap = Math.min(gap, between(lo + 1, o.s));
    if (hi >= 0) gap = Math.min(gap, between(o.s + t.length, hi));
    return (gap === Infinity ? 0 : gap) * 2;
  }
  const ctxBreak = ctx.periods.map((p) => !!p.isBreak);

  function candidates(st, i, rng) {
    const t = T[i];
    const list = [];
    for (const o of staticOpts[i]) {
      if (!slotOk(st, i, o)) continue;
      const rooms = freeRooms(st, i, o);
      if (!rooms.length) continue;
      const score = (st.sLoad.get(`${t.section}|${o.d}`) || 0) * 3 + (st.tLoad.get(`${t.teacher}|${o.d}`) || 0) + gapPenalty(st, t, o) + rng() * 0.8;
      list.push({ d: o.d, s: o.s, room: rooms[0], score });
    }
    return list.sort((a, b) => a.score - b.score);
  }

  // ---- backtracking search ----
  let totalNodes = 0;
  let anyAborted = false;
  let exhausted = false;
  let best = { count: -1, snapshot: null };

  function runAttempt(seed) {
    const rng = mulberry32(seed);
    const st = newState();
    let nodes = 0;
    let aborted = false;
    const remaining = new Set(active);

    const snapshot = () => st.placed.map((p) => (p ? { ...p } : null));

    function dfs() {
      nodes++; totalNodes++;
      if (nodes > maxNodes || Date.now() > deadline) { aborted = true; return false; }
      const placedHere = active.length - remaining.size;
      if (placedHere > best.count) best = { count: placedHere, snapshot: snapshot() };
      if (remaining.size === 0) return true;

      let pick = -1; let pickCount = Infinity;
      for (const i of remaining) {
        const c = countOptions(st, i, pickCount);
        if (c === 0) return false; // forward check: some task can no longer be placed
        if (c < pickCount || (c === pickCount && T[i].length > T[pick].length)) { pick = i; pickCount = c; }
      }
      const cands = candidates(st, pick, rng);
      remaining.delete(pick);
      for (const c of cands) {
        st.placed[pick] = { d: c.d, s: c.s, room: String(c.room.id) };
        apply(st, T[pick], c.d, c.s, String(c.room.id), true);
        if (dfs()) return true;
        apply(st, T[pick], c.d, c.s, String(c.room.id), false);
        st.placed[pick] = null;
        if (aborted) break;
      }
      remaining.add(pick);
      return false;
    }
    const ok = dfs();
    if (ok) best = { count: active.length, snapshot: snapshot() };
    return { ok, aborted };
  }

  let solved = active.length === 0;
  if (active.length) {
    for (let a = 0; a < maxAttempts && Date.now() < deadline; a++) {
      const { ok, aborted } = runAttempt(baseSeed + a * 7919);
      if (ok) { solved = true; break; }
      if (!aborted) { exhausted = true; break; } // whole space explored, retrying cannot help
      anyAborted = true;
    }
    if (!solved && !exhausted) anyAborted = true;
  }

  // ---- build final state from best snapshot, then greedily fill what is still missing ----
  const st = newState();
  if (best.snapshot) {
    best.snapshot.forEach((p, i) => {
      if (p) { st.placed[i] = p; apply(st, T[i], p.d, p.s, p.room, true); }
    });
  }
  const rngFill = mulberry32(baseSeed + 99);
  if (!solved) {
    let progress = true;
    while (progress) {
      progress = false;
      for (const i of active) {
        if (st.placed[i]) continue;
        const c = candidates(st, i, rngFill)[0];
        if (c) {
          st.placed[i] = { d: c.d, s: c.s, room: String(c.room.id) };
          apply(st, T[i], c.d, c.s, String(c.room.id), true);
          progress = true;
        }
      }
    }
  }

  const entries = [];
  const unallocated = [];
  T.forEach((t, i) => {
    const p = st.placed[i];
    if (p) {
      entries.push({ assignment: t.assignment, section: t.section, course: t.course, teacher: t.teacher, isLab: t.isLab, length: t.length, room: p.room, day: DAYS[p.d], start: p.s });
    } else {
      unallocated.push({ assignment: t.assignment, section: t.section, course: t.course, teacher: t.teacher, length: t.length, reason: explain(st, i) });
    }
  });

  function explain(state, i) {
    const t = T[i];
    const sec = sectionOf[i]; const tea = teacherOf[i];
    if (!sec || !tea) return 'Section or teacher is missing.';
    if (!compatRooms[i].length) return `No ${t.isLab ? 'lab' : 'lecture'} room has at least ${sec.size} seats.`;
    const counts = new Map();
    const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
    for (let d = 0; d < DAYS.length; d++) {
      for (const s of blockStarts(ctx.periods, t.length)) {
        const o = { d, s };
        if ((sec.offDays || []).includes(DAYS[d])) { bump(`${sec.name} has the day off`); continue; }
        if (tea.dayOff === DAYS[d]) { bump(`${tea.name} has the day off`); continue; }
        let un = false;
        for (let p = s; p < s + t.length; p++) if (tea._unavail.has(`${DAYS[d]}|${p}`)) un = true;
        if (un) { bump(`${tea.name} is unavailable`); continue; }
        if (!t.isLab && state.scDays.has(`${t.section}|${t.course}|${d}`)) { bump('course already has a session that day'); continue; }
        if ((state.tLoad.get(`${t.teacher}|${d}`) || 0) + t.length > maxT) { bump('teacher daily hour limit reached'); continue; }
        if ((state.sLoad.get(`${t.section}|${d}`) || 0) + t.length > maxS) { bump('section daily hour limit reached'); continue; }
        let tb = false; let sb = false;
        for (let p = s; p < s + t.length; p++) {
          if (state.tBusy.has(`${t.teacher}|${d}|${p}`)) tb = true;
          if (state.sBusy.has(`${t.section}|${d}|${p}`)) sb = true;
        }
        if (tb) { bump(`${tea.name} is already teaching`); continue; }
        if (sb) { bump(`${sec.name} already has a class`); continue; }
        if (!hasFreeRoom(state, i, o)) { bump('all suitable rooms are occupied'); continue; }
        bump('blocked by symmetry/order rules');
      }
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${v} slots)`);
    return top.length ? `No free slot left. Main blockers: ${top.join('; ')}.` : 'No valid slot found.';
  }

  const ms = Date.now() - startedAt;
  let outcome; let message;
  if (!unallocated.length) {
    outcome = 'complete';
    message = `A complete timetable was found (${entries.length + fixed.length} sessions).`;
  } else if (anyAborted && !exhausted) {
    outcome = 'limit_reached';
    message = `The search limit was reached before a complete timetable was found. This does NOT mean that no valid timetable exists. ${unallocated.length} session(s) are unallocated; try generating again (a different variant is tried each time) or raise the search limit.`;
  } else if (impossible.size && active.length && solved) {
    outcome = 'incomplete';
    message = `${unallocated.length} session(s) cannot be placed because of the input data (see reasons). Everything else was placed.`;
  } else {
    outcome = 'incomplete';
    message = `The search finished and could not place ${unallocated.length} session(s) under the current rules. Review the reasons, or adjust days off, rooms or assignments.`;
  }
  return { outcome, message, entries, unallocated, nodes: totalNodes, ms, seed: baseSeed };
}
