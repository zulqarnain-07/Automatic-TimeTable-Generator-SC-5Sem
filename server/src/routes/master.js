import { Router } from 'express';
import { Teacher, Course, Section, Room, Assignment, Settings, User } from '../models/index.js';
import { wrap, HttpError } from '../middleware/errors.js';
import { DAYS, weeklyHours } from '../scheduling/core.js';
import { getSettings, loadData, runPreflight } from '../services/timetableService.js';

const r = Router();
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

async function syncTeacherCourses(teacherId, courseIds) {
  if (!Array.isArray(courseIds)) return;
  await Course.updateMany({ teacher: teacherId, _id: { $nin: courseIds } }, { teacher: null });
  if (courseIds.length) await Course.updateMany({ _id: { $in: courseIds } }, { teacher: teacherId });
}
const withCourses = async (t) => {
  const courses = await Course.find({ teacher: t.id }).select('code title').sort('code');
  return { ...t.toJSON(), courses: courses.map((c) => ({ id: c.id, code: c.code, title: c.title })) };
};

/* ---------------- Teachers ---------------- */
r.get('/teachers', wrap(async (_req, res) => {
  const [teachers, courses] = await Promise.all([Teacher.find().sort('name'), Course.find().select('code title teacher')]);
  res.json(teachers.map((t) => ({
    ...t.toJSON(),
    courses: courses.filter((c) => String(c.teacher) === t.id).map((c) => ({ id: c.id, code: c.code, title: c.title })),
  })));
}));
const teacherBody = (b) => {
  const body = pick(b, ['name', 'email', 'dayOff', 'unavailable']);
  if (body.dayOff === '' || body.dayOff === undefined) body.dayOff = null;
  if (body.dayOff && !DAYS.includes(body.dayOff)) throw new HttpError(400, 'Day off must be Monday to Friday.');
  return body;
};
r.post('/teachers', wrap(async (req, res) => {
  const t = await Teacher.create(teacherBody(req.body));
  await syncTeacherCourses(t.id, req.body.courseIds);
  res.status(201).json(await withCourses(t));
}));
r.put('/teachers/:id', wrap(async (req, res) => {
  const t = await Teacher.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Teacher not found.');
  t.set(teacherBody({ dayOff: t.dayOff, ...req.body }));
  await t.save();
  await syncTeacherCourses(t.id, req.body.courseIds);
  res.json(await withCourses(t));
}));
r.delete('/teachers/:id', wrap(async (req, res) => {
  if (await Assignment.exists({ teacher: req.params.id })) throw new HttpError(409, 'This teacher still has teaching assignments. Remove them first.');
  if (await User.exists({ teacher: req.params.id })) throw new HttpError(409, 'A user account is linked to this teacher. Delete the account first.');
  await Course.updateMany({ teacher: req.params.id }, { teacher: null });
  await Teacher.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

/* ---------------- Courses ---------------- */
const decorateCourse = (c) => ({ ...c.toJSON(), weeklyHours: weeklyHours(c), sessions: c.isLab ? '1 x 3 h consecutive' : `${c.creditHours} x 1 h` });
r.get('/courses', wrap(async (_req, res) => res.json((await Course.find().sort('code')).map(decorateCourse))));
const courseBody = (b) => {
  const body = pick(b, ['code', 'title', 'creditHours', 'isLab', 'teacher']);
  if (body.teacher === '') body.teacher = null;
  if (body.isLab) body.creditHours = 1; // a lab is one 3-hour consecutive session per week
  return body;
};
r.post('/courses', wrap(async (req, res) => res.status(201).json(decorateCourse(await Course.create(courseBody(req.body))))));
r.put('/courses/:id', wrap(async (req, res) => {
  const c = await Course.findById(req.params.id);
  if (!c) throw new HttpError(404, 'Course not found.');
  c.set(courseBody(req.body));
  await c.save();
  res.json(decorateCourse(c));
}));
r.delete('/courses/:id', wrap(async (req, res) => {
  if (await Assignment.exists({ course: req.params.id })) throw new HttpError(409, 'This course is used in teaching assignments. Remove them first.');
  await Course.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

/* ---------------- Sections ---------------- */
const sectionBody = (b) => {
  const body = pick(b, ['name', 'semester', 'size', 'offDays']);
  if (body.offDays) {
    if (body.offDays.some((d) => !DAYS.includes(d))) throw new HttpError(400, 'Off days must be Monday to Friday.');
    if (body.offDays.length >= DAYS.length) throw new HttpError(400, 'A section needs at least one working day.');
  }
  return body;
};
r.get('/sections', wrap(async (_req, res) => res.json(await Section.find().sort('name'))));
r.post('/sections', wrap(async (req, res) => res.status(201).json(await Section.create(sectionBody(req.body)))));
r.put('/sections/:id', wrap(async (req, res) => {
  const s = await Section.findById(req.params.id);
  if (!s) throw new HttpError(404, 'Section not found.');
  s.set(sectionBody(req.body));
  await s.save();
  res.json(s);
}));
r.delete('/sections/:id', wrap(async (req, res) => {
  if (await Assignment.exists({ section: req.params.id })) throw new HttpError(409, 'This section still has teaching assignments. Remove them first.');
  if (await User.exists({ section: req.params.id })) throw new HttpError(409, 'Student accounts are linked to this section.');
  await Section.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

/* ---------------- Rooms ---------------- */
r.get('/rooms', wrap(async (_req, res) => res.json(await Room.find().sort('roomNumber'))));
r.post('/rooms', wrap(async (req, res) => res.status(201).json(await Room.create(pick(req.body, ['roomNumber', 'type', 'capacity'])))));
r.put('/rooms/:id', wrap(async (req, res) => {
  const room = await Room.findById(req.params.id);
  if (!room) throw new HttpError(404, 'Room not found.');
  room.set(pick(req.body, ['roomNumber', 'type', 'capacity']));
  await room.save();
  res.json(room);
}));
r.delete('/rooms/:id', wrap(async (req, res) => { await Room.findByIdAndDelete(req.params.id); res.json({ ok: true }); }));

/* ---------------- Assignments (teacher - course - section) ---------------- */
const decorateAssignments = async () => {
  const [list, courses, sections, teachers] = await Promise.all([Assignment.find(), Course.find(), Section.find(), Teacher.find()]);
  const byId = (arr) => new Map(arr.map((x) => [x.id, x]));
  const C = byId(courses); const S = byId(sections); const T = byId(teachers);
  return list.map((a) => {
    const c = C.get(String(a.course));
    return {
      ...a.toJSON(),
      sectionName: S.get(String(a.section))?.name, courseCode: c?.code, courseTitle: c?.title, isLab: c?.isLab,
      teacherName: T.get(String(a.teacher))?.name, weeklyHours: c ? weeklyHours(c) : 0,
    };
  }).sort((x, y) => `${x.sectionName}${x.courseCode}`.localeCompare(`${y.sectionName}${y.courseCode}`));
};
r.get('/assignments', wrap(async (_req, res) => res.json(await decorateAssignments())));
async function createAssignment({ section, course, teacher }) {
  const c = await Course.findById(course);
  if (!c) throw new HttpError(400, 'Choose a valid course.');
  const teacherId = teacher || c.teacher;
  if (!teacherId) throw new HttpError(400, `${c.code} has no teacher. Choose a teacher for this assignment.`);
  if (await Assignment.exists({ section, course })) throw new HttpError(409, `${c.code} is already assigned to this section.`);
  return Assignment.create({ section, course, teacher: teacherId });
}
r.post('/assignments', wrap(async (req, res) => { await createAssignment(req.body); res.status(201).json({ ok: true }); }));
r.post('/assignments/bulk', wrap(async (req, res) => {
  const { section, courseIds = [] } = req.body;
  const created = []; const skipped = [];
  for (const course of courseIds) {
    try { await createAssignment({ section, course }); created.push(course); } catch (e) { skipped.push(e.message); }
  }
  res.status(201).json({ created: created.length, skipped });
}));
r.put('/assignments/:id', wrap(async (req, res) => {
  const a = await Assignment.findById(req.params.id);
  if (!a) throw new HttpError(404, 'Assignment not found.');
  if (req.body.teacher) a.teacher = req.body.teacher;
  await a.save();
  res.json(a);
}));
r.delete('/assignments/:id', wrap(async (req, res) => { await Assignment.findByIdAndDelete(req.params.id); res.json({ ok: true }); }));

/* ---------------- Academic time configuration ---------------- */
r.put('/settings', wrap(async (req, res) => {
  const s = await getSettings();
  const b = req.body;
  if (Array.isArray(b.periods)) {
    const periods = b.periods.map((p) => ({ start: String(p.start || ''), end: String(p.end || ''), isBreak: !!p.isBreak }));
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
    periods.forEach((p, i) => {
      if (!hhmm.test(p.start) || !hhmm.test(p.end)) throw new HttpError(400, `Period ${i + 1}: use HH:MM times.`);
      if (p.start >= p.end) throw new HttpError(400, `Period ${i + 1}: end time must be after start time.`);
      if (i > 0 && p.start < periods[i - 1].end) throw new HttpError(400, `Period ${i + 1} starts before the previous period ends.`);
      p.label = `${p.start} - ${p.end}${p.isBreak ? ' (Break)' : ''}`;
    });
    if (!periods.some((p) => !p.isBreak)) throw new HttpError(400, 'At least one teaching period is required.');
    s.periods = periods;
  }
  for (const k of ['maxTeacherHoursPerDay', 'maxSectionHoursPerDay', 'searchLimitNodes', 'searchLimitSeconds']) if (b[k] !== undefined) s[k] = Number(b[k]);
  await s.save();
  res.json(s);
}));
r.get('/preflight', wrap(async (_req, res) => {
  const data = await loadData();
  const issues = runPreflight(data);
  res.json({ issues, errors: issues.filter((i) => i.severity === 'error').length, warnings: issues.filter((i) => i.severity === 'warning').length });
}));

export { Settings };
export default r;
