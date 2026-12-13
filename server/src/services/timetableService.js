import { Teacher, Course, Section, Room, Assignment, Settings, Timetable } from '../models/index.js';
import { DAYS, buildTasks, makeContext, blockStarts, roomSuits } from '../scheduling/core.js';
import { generateSchedule } from '../scheduling/generator.js';
import { validateEntries, findMissing } from '../scheduling/validator.js';
import { preflight } from '../scheduling/preflight.js';
import { demoPeriods } from '../demoData.js';
import { HttpError } from '../middleware/errors.js';

const str = (v) => (v == null ? null : String(v));
const plain = (d) => ({ ...d, id: String(d._id) });

export async function getSettings() {
  let s = await Settings.findOne({ key: 'main' });
  if (!s) s = await Settings.create({ key: 'main', periods: demoPeriods });
  return s;
}

/** Load all master data as plain objects with string ids. */
export async function loadData() {
  const [teachers, courses, sections, rooms, assignments, settingsDoc] = await Promise.all([
    Teacher.find().lean(), Course.find().lean(), Section.find().lean(), Room.find().lean(), Assignment.find().lean(), getSettings(),
  ]);
  const settings = settingsDoc.toJSON();
  return {
    teachers: teachers.map(plain),
    courses: courses.map((c) => ({ ...plain(c), teacher: str(c.teacher) })),
    sections: sections.map(plain),
    rooms: rooms.map(plain),
    assignments: assignments.map((a) => ({ ...plain(a), section: str(a.section), course: str(a.course), teacher: str(a.teacher) })),
    settings,
  };
}

export const contextFrom = (data) => makeContext({
  periods: data.settings.periods, sections: data.sections, rooms: data.rooms, teachers: data.teachers, courses: data.courses, settings: data.settings,
});

export const plainEntry = (e) => ({
  id: String(e._id ?? e.id), assignment: str(e.assignment), section: str(e.section), course: str(e.course), teacher: str(e.teacher), room: str(e.room),
  day: e.day, start: e.start, length: e.length, isLab: !!e.isLab, locked: !!e.locked,
});

export function labels(e, ctx) {
  const s = ctx.sectionsById.get(String(e.section));
  const c = ctx.coursesById.get(String(e.course));
  const t = ctx.teachersById.get(String(e.teacher));
  const r = ctx.roomsById.get(String(e.room));
  return { sectionName: s?.name, courseCode: c?.code, courseTitle: c?.title, teacherName: t?.name, roomNumber: r?.roomNumber };
}

export const runPreflight = (data) => preflight({ ctx: contextFrom(data), assignments: data.assignments });

function toUnallocated(list, ctx, reasons = new Map()) {
  return list.map((m) => ({
    assignment: m.assignment, section: m.section, course: m.course, teacher: m.teacher, length: m.length,
    reason: m.reason ?? reasons.get(`${m.assignment}|${m.length}`) ?? 'Not placed yet.',
    ...labels(m, ctx),
  }));
}

/** Recompute completeness and the missing-sessions list of a draft after a manual change. */
export function refreshStatus(tt, data, ctx) {
  const reasons = new Map(tt.unallocated.map((u) => [`${u.assignment}|${u.length}`, u.reason]));
  const missing = [];
  for (const m of findMissing(tt.entries.map(plainEntry), data.assignments, ctx)) {
    for (let i = 0; i < m.count; i++) missing.push(m);
  }
  tt.unallocated = toUnallocated(missing, ctx, reasons);
  tt.complete = tt.unallocated.length === 0;
}

export async function nextVersion() {
  const last = await Timetable.findOne().sort({ version: -1 }).select('version').lean();
  return (last?.version ?? 0) + 1;
}

export async function generateDraft({ sectionIds, baseId, keepLocked, seed, userId }) {
  const data = await loadData();
  const ctx = contextFrom(data);
  if (!data.assignments.length) throw new HttpError(400, 'Add teaching assignments first.');

  const withAssignments = [...new Set(data.assignments.map((a) => a.section))];
  const selected = new Set((sectionIds?.length ? sectionIds : withAssignments).map(String));
  const partial = selected.size < withAssignments.length;

  // Existing sessions that must stay where they are: other sections' sessions and (optionally) locked ones.
  let fixed = [];
  let droppedFixed = 0;
  if (partial || keepLocked) {
    let base = null;
    if (baseId) base = await Timetable.findById(baseId);
    else base = (await Timetable.findOne({ status: 'published' })) || (await Timetable.findOne({ status: 'draft' }).sort({ version: -1 }));
    if (base) {
      const assignmentIds = new Set(data.assignments.map((a) => a.id));
      fixed = base.entries.map(plainEntry).filter((e) => assignmentIds.has(e.assignment) && (!selected.has(e.section) || (keepLocked && e.locked)));
      const bad = new Set(validateEntries(fixed, ctx).flatMap((v) => v.entryIds));
      droppedFixed = bad.size;
      fixed = fixed.filter((e) => !bad.has(e.id));
    }
  }

  // Tasks = required sessions of selected sections minus sessions already covered by fixed entries.
  const selectedAssignments = data.assignments.filter((a) => selected.has(a.section));
  const all = buildTasks(selectedAssignments, ctx.coursesById);
  const used = new Map();
  for (const f of fixed) used.set(f.assignment, [...(used.get(f.assignment) || []), f.length]);
  const tasks = all.filter((t) => {
    const arr = used.get(t.assignment);
    const idx = arr ? arr.indexOf(t.length) : -1;
    if (idx >= 0) { arr.splice(idx, 1); return false; }
    return true;
  });

  const result = generateSchedule({
    ctx, tasks, fixed,
    limits: { maxNodes: data.settings.searchLimitNodes, maxSeconds: data.settings.searchLimitSeconds, seed: seed ?? Math.floor(Math.random() * 100000) + 1 },
  });

  const entries = [
    ...fixed.map((f) => ({ ...f, id: undefined })),
    ...result.entries,
  ].map((e) => ({ ...e, ...labels(e, ctx) }));

  const check = validateEntries(entries.map((e, i) => ({ ...e, id: `n${i}` })), ctx);
  if (check.length) throw new HttpError(500, `Internal consistency check failed: ${check[0].message}`);

  const reasons = new Map(result.unallocated.map((u) => [`${u.assignment}|${u.length}`, u.reason]));
  const notRun = data.assignments.filter((a) => !selected.has(a.section));
  const missingOutside = findMissing(entries, notRun, ctx).flatMap((m) => Array.from({ length: m.count }, () => ({ ...m, reason: 'Section was not part of this generation run.' })));
  const unallocated = [...toUnallocated(result.unallocated, ctx, reasons), ...toUnallocated(missingOutside, ctx)];

  let message = result.message;
  if (droppedFixed) message += ` ${droppedFixed} previously fixed session(s) conflicted with current data and were released.`;

  const tt = await Timetable.create({
    version: await nextVersion(),
    status: 'draft',
    complete: unallocated.length === 0,
    entries,
    unallocated,
    generation: { outcome: unallocated.length ? (result.outcome === 'complete' ? 'incomplete' : result.outcome) : 'complete', message, nodes: result.nodes, ms: result.ms, seed: result.seed, sections: [...selected] },
    snapshot: { periods: data.settings.periods },
    createdBy: userId,
  });
  return tt;
}

/** All valid (day, period, room) positions for a session (existing entry or a missing one). */
export function placementOptions(tt, data, ctx, { entryId, assignment, length }) {
  const entries = tt.entries.map(plainEntry);
  let template; let others;
  if (entryId) {
    const cur = entries.find((e) => e.id === String(entryId));
    if (!cur) throw new HttpError(404, 'Session not found.');
    template = cur; others = entries.filter((e) => e.id !== cur.id);
  } else {
    const a = data.assignments.find((x) => x.id === String(assignment));
    const course = a && ctx.coursesById.get(a.course);
    if (!a || !course) throw new HttpError(404, 'Assignment not found.');
    template = { assignment: a.id, section: a.section, course: a.course, teacher: a.teacher, isLab: !!course.isLab, length: Number(length) };
    others = entries;
  }
  const section = ctx.sectionsById.get(template.section);
  const rooms = [...ctx.roomsById.values()].filter((r) => roomSuits(r, template, section)).sort((a, b) => a.capacity - b.capacity);
  const out = [];
  for (const day of DAYS) {
    for (const start of blockStarts(ctx.periods, template.length)) {
      const okRooms = [];
      for (const room of rooms) {
        const cand = { ...template, id: '__candidate', room: room.id, day, start };
        const v = validateEntries([...others, cand], ctx).filter((x) => x.entryIds.includes('__candidate'));
        if (!v.length) okRooms.push({ id: room.id, roomNumber: room.roomNumber, capacity: room.capacity });
      }
      if (okRooms.length) out.push({ day, start, rooms: okRooms });
    }
  }
  return out;
}

export function assertEditable(tt) {
  if (!tt) throw new HttpError(404, 'Timetable not found.');
  if (tt.status !== 'draft') throw new HttpError(409, 'Only drafts can be changed. Published and archived versions are read-only.');
}

export function checkPlacement(tt, ctx, candidate, excludeId) {
  const others = tt.entries.map(plainEntry).filter((e) => e.id !== String(excludeId));
  return validateEntries([...others, { ...candidate, id: '__candidate' }], ctx).filter((v) => v.entryIds.includes('__candidate'));
}

export function compareTimetables(a, b, ctx) {
  const keyOf = (e) => `${e.day}|${e.start}|${e.room}|${e.length}`;
  const groups = new Map();
  const slot = (e, side) => {
    const k = `${e.section}|${e.course}`;
    if (!groups.has(k)) groups.set(k, { A: [], B: [], e });
    groups.get(k)[side].push(e);
  };
  a.entries.forEach((e) => slot(plainEntryWithLabels(e), 'A'));
  b.entries.forEach((e) => slot(plainEntryWithLabels(e), 'B'));
  const changes = [];
  let unchanged = 0;
  const periodLabel = (e) => (ctx.periods[e.start] ? ctx.periods[e.start].label : `Period ${e.start + 1}`);
  for (const g of groups.values()) {
    const remB = [...g.B];
    const onlyA = [];
    for (const ea of g.A) {
      const i = remB.findIndex((eb) => keyOf(eb) === keyOf(ea));
      if (i >= 0) { remB.splice(i, 1); unchanged++; } else onlyA.push(ea);
    }
    const d = (e, type) => ({ type, section: e.sectionName, course: `${e.courseCode} ${e.courseTitle ?? ''}`.trim(), teacher: e.teacherName, day: e.day, period: periodLabel(e), length: e.length, room: e.roomNumber });
    onlyA.forEach((e) => changes.push(d(e, 'removed')));
    remB.forEach((e) => changes.push(d(e, 'added')));
  }
  return {
    a: { id: String(a._id), version: a.version, status: a.status },
    b: { id: String(b._id), version: b.version, status: b.status },
    summary: { unchanged, removed: changes.filter((c) => c.type === 'removed').length, added: changes.filter((c) => c.type === 'added').length },
    changes: changes.sort((x, y) => (x.section + x.course).localeCompare(y.section + y.course)),
  };
}
const plainEntryWithLabels = (e) => ({ ...plainEntry(e), sectionName: e.sectionName, courseCode: e.courseCode, courseTitle: e.courseTitle, teacherName: e.teacherName, roomNumber: e.roomNumber });
