import { Router } from 'express';
import { Teacher, Course, Section, Room, Assignment, Timetable } from '../models/index.js';
import { wrap } from '../middleware/errors.js';
import { loadData, runPreflight } from '../services/timetableService.js';

const r = Router();

r.get('/', wrap(async (_req, res) => {
  const [teachers, courses, sections, rooms, assignments, all, data] = await Promise.all([
    Teacher.countDocuments(), Course.countDocuments(), Section.countDocuments(), Room.countDocuments(), Assignment.countDocuments(),
    Timetable.find().sort({ version: -1 }), loadData(),
  ]);
  const published = all.find((t) => t.status === 'published');
  const latestDraft = all.find((t) => t.status === 'draft');

  // Generation activity for the last 7 days
  const days = [];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const next = new Date(d); next.setDate(next.getDate() + 1);
    days.push({ label: d.toLocaleDateString('en-GB', { weekday: 'short' }), date: d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }), count: all.filter((t) => t.createdAt >= d && t.createdAt < next).length });
  }
  const issues = runPreflight(data);
  res.json({
    counts: { teachers, courses, sections, rooms, assignments, versions: all.length },
    published: published && { id: published.id, version: published.version, publishedAt: published.publishedAt, sessions: published.entries.length },
    latestDraft: latestDraft && { id: latestDraft.id, version: latestDraft.version, complete: latestDraft.complete, unallocated: latestDraft.unallocated.length },
    activity: days,
    issues: { errors: issues.filter((i) => i.severity === 'error').length, warnings: issues.filter((i) => i.severity === 'warning').length },
  });
}));

export default r;
