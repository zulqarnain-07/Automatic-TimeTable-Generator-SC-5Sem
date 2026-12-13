import { Router } from 'express';
import { Timetable, Settings } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { wrap, HttpError } from '../middleware/errors.js';
import { validateEntries } from '../scheduling/validator.js';
import {
  loadData, contextFrom, plainEntry, labels, refreshStatus, generateDraft, placementOptions, assertEditable, checkPlacement, compareTimetables,
} from '../services/timetableService.js';

const r = Router();
const coordinator = requireRole('coordinator');

const summary = (t) => ({
  id: t.id, version: t.version, status: t.status, complete: t.complete,
  sessions: t.entries.length, unallocated: t.unallocated.length, generation: t.generation,
  createdAt: t.createdAt, publishedAt: t.publishedAt, archivedAt: t.archivedAt,
});

const periodsOf = async (tt) => (tt.snapshot?.periods?.length ? tt.snapshot.periods : (await Settings.findOne({ key: 'main' })).periods);

/* ---------- Published timetable: visible to every signed-in role, filtered by role ---------- */
r.get('/published', wrap(async (req, res) => {
  const tt = await Timetable.findOne({ status: 'published' });
  if (!tt) return res.json({ published: null });
  let entries = tt.entries;
  let scope = { type: 'department' };
  if (req.user.role === 'teacher') {
    entries = entries.filter((e) => String(e.teacher) === String(req.user.teacher));
    scope = { type: 'teacher', id: String(req.user.teacher) };
  } else if (req.user.role === 'student') {
    entries = entries.filter((e) => String(e.section) === String(req.user.section));
    scope = { type: 'section', id: String(req.user.section) };
  }
  res.json({
    published: { id: tt.id, version: tt.version, publishedAt: tt.publishedAt },
    scope, periods: await periodsOf(tt), entries: entries.map((e) => e.toJSON()),
  });
}));

/* ---------- Coordinator-only below ---------- */
r.use(coordinator);

r.get('/', wrap(async (_req, res) => {
  const list = await Timetable.find().sort({ version: -1 });
  res.json(list.map(summary));
}));

r.post('/generate', wrap(async (req, res) => {
  const { sectionIds, baseId, keepLocked, seed } = req.body || {};
  const tt = await generateDraft({ sectionIds, baseId, keepLocked: !!keepLocked, seed: seed ? Number(seed) : undefined, userId: req.user.id });
  res.status(201).json(summary(tt));
}));

r.post('/compare', wrap(async (req, res) => {
  const [a, b] = await Promise.all([Timetable.findById(req.body.a), Timetable.findById(req.body.b)]);
  if (!a || !b) throw new HttpError(404, 'Choose two existing versions.');
  const ctx = contextFrom(await loadData());
  res.json(compareTimetables(a, b, { ...ctx, periods: await periodsOf(b) }));
}));

r.get('/:id', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  if (!tt) throw new HttpError(404, 'Timetable not found.');
  const data = await loadData();
  const ctx = contextFrom(data);
  const violations = tt.status === 'draft' ? validateEntries(tt.entries.map(plainEntry), ctx) : [];
  res.json({ ...tt.toJSON(), periods: await periodsOf(tt), violations });
}));

r.post('/:id/options', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const data = await loadData();
  res.json(placementOptions(tt, data, contextFrom(data), req.body));
}));

const readPlacement = (b) => {
  const start = Number(b.start);
  if (!b.day || !b.room || !Number.isInteger(start)) throw new HttpError(400, 'Choose a day, period and room.');
  return { day: b.day, start, room: String(b.room) };
};

r.post('/:id/entries/:eid/check', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const entry = tt.entries.id(req.params.eid);
  if (!entry) throw new HttpError(404, 'Session not found.');
  const ctx = contextFrom(await loadData());
  const violations = checkPlacement(tt, ctx, { ...plainEntry(entry), ...readPlacement(req.body) }, entry.id);
  res.json({ valid: violations.length === 0, violations });
}));

r.patch('/:id/entries/:eid', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const entry = tt.entries.id(req.params.eid);
  if (!entry) throw new HttpError(404, 'Session not found.');
  const data = await loadData();
  const ctx = contextFrom(data);
  const place = readPlacement(req.body);
  const violations = checkPlacement(tt, ctx, { ...plainEntry(entry), ...place }, entry.id);
  if (violations.length) throw new HttpError(422, 'That change would break a rule, so it was not saved.', { violations });
  entry.set({ ...place, ...labels({ ...plainEntry(entry), ...place }, ctx) });
  await tt.save();
  res.json({ ok: true });
}));

r.patch('/:id/entries/:eid/lock', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const entry = tt.entries.id(req.params.eid);
  if (!entry) throw new HttpError(404, 'Session not found.');
  entry.locked = !!req.body.locked;
  await tt.save();
  res.json({ ok: true });
}));

r.post('/:id/entries', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const data = await loadData();
  const ctx = contextFrom(data);
  const a = data.assignments.find((x) => x.id === String(req.body.assignment));
  const course = a && ctx.coursesById.get(a.course);
  if (!a || !course) throw new HttpError(404, 'Assignment not found.');
  const length = Number(req.body.length);
  if (!tt.unallocated.some((u) => u.assignment === a.id && u.length === length)) throw new HttpError(409, 'That session is not missing from this draft.');
  const place = readPlacement(req.body);
  const cand = { assignment: a.id, section: a.section, course: a.course, teacher: a.teacher, isLab: !!course.isLab, length, ...place };
  const violations = checkPlacement(tt, ctx, cand, null);
  if (violations.length) throw new HttpError(422, 'That placement would break a rule, so it was not saved.', { violations });
  tt.set('entries', [...tt.entries.map((e) => e.toObject()), { ...cand, ...labels(cand, ctx) }]);
  refreshStatus(tt, data, ctx);
  await tt.save();
  res.status(201).json({ ok: true, complete: tt.complete });
}));

r.delete('/:id/entries/:eid', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const entry = tt.entries.id(req.params.eid);
  if (!entry) throw new HttpError(404, 'Session not found.');
  tt.set('entries', tt.entries.filter((e) => e.id !== entry.id).map((e) => e.toObject()));
  const data = await loadData();
  refreshStatus(tt, data, contextFrom(data));
  tt.unallocated.forEach((u) => { if (!u.reason || u.reason === 'Not placed yet.') u.reason = 'Removed manually.'; });
  await tt.save();
  res.json({ ok: true, complete: tt.complete });
}));

r.post('/:id/publish', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  assertEditable(tt);
  const data = await loadData();
  const ctx = contextFrom(data);
  refreshStatus(tt, data, ctx);
  if (!tt.complete) {
    await tt.save();
    throw new HttpError(422, `This draft is incomplete (${tt.unallocated.length} session(s) missing). Only complete timetables can be published.`, { unallocated: tt.unallocated });
  }
  const violations = validateEntries(tt.entries.map(plainEntry), ctx);
  if (violations.length) throw new HttpError(422, 'This draft still has conflicts, so it cannot be published.', { violations });

  await Timetable.updateMany({ status: 'published' }, { status: 'archived', archivedAt: new Date() });
  tt.status = 'published';
  tt.publishedAt = new Date();
  tt.snapshot = { periods: data.settings.periods };
  await tt.save();

  const io = req.app.get('io');
  if (io) io.emit('timetable:published', { version: tt.version, publishedAt: tt.publishedAt, message: `Timetable version ${tt.version} has been published.` });
  res.json(summary(tt));
}));

r.delete('/:id', wrap(async (req, res) => {
  const tt = await Timetable.findById(req.params.id);
  if (!tt) throw new HttpError(404, 'Timetable not found.');
  if (tt.status === 'published') throw new HttpError(409, 'The live published timetable cannot be deleted. Publish a newer version first.');
  await tt.deleteOne();
  res.json({ ok: true });
}));

export default r;
