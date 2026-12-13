import test from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, buildTasks, makeContext, sessionPlan } from '../src/scheduling/core.js';
import { generateSchedule } from '../src/scheduling/generator.js';
import { validateEntries, findMissing } from '../src/scheduling/validator.js';
import { preflight } from '../src/scheduling/preflight.js';
import * as demo from '../src/demoData.js';

function build(over = {}) {
  const teachers = (over.teachers || demo.demoTeachers).map((t) => ({ id: t.key, name: t.name, dayOff: t.dayOff, unavailable: t.unavailable || [] }));
  const courses = demo.demoCourses.map((c) => ({ id: c.key, ...c }));
  const rooms = (over.rooms || demo.demoRooms).map((r, i) => ({ id: `r${i}`, ...r }));
  const sections = (over.sections || demo.demoSections).map((s) => ({ id: s.key, ...s }));
  const assignments = (over.assignments || demo.demoAssignments).map((a, i) => ({ id: `a${i}`, ...a }));
  const settings = { maxTeacherHoursPerDay: 5, maxSectionHoursPerDay: 6, ...(over.settings || {}) };
  const ctx = makeContext({ periods: demo.demoPeriods, sections, rooms, teachers, courses, settings });
  const tasks = buildTasks(assignments, ctx.coursesById);
  return { ctx, tasks, assignments };
}

test('session plan follows credit hours; labs are one 3-hour block', () => {
  assert.deepEqual(sessionPlan({ creditHours: 3, isLab: false }), [1, 1, 1]);
  assert.deepEqual(sessionPlan({ creditHours: 2, isLab: false }), [1, 1]);
  assert.deepEqual(sessionPlan({ creditHours: 1, isLab: false }), [1]);
  assert.deepEqual(sessionPlan({ creditHours: 1, isLab: true }), [3]);
});

test('demo department generates a complete, conflict-free timetable', () => {
  const { ctx, tasks, assignments } = build();
  const r = generateSchedule({ ctx, tasks });
  assert.equal(r.outcome, 'complete', r.message);
  const entries = r.entries.map((e, i) => ({ ...e, id: `e${i}` }));
  assert.deepEqual(validateEntries(entries, ctx), []);
  assert.deepEqual(findMissing(entries, assignments, ctx), []);
});

test('teacher day off is never used, labs are 3 consecutive periods and avoid the break', () => {
  const { ctx, tasks } = build();
  const r = generateSchedule({ ctx, tasks, limits: { seed: 7 } });
  assert.equal(r.outcome, 'complete');
  for (const e of r.entries) {
    assert.notEqual(ctx.teachersById.get(e.teacher).dayOff, e.day);
    if (e.isLab) {
      assert.equal(e.length, 3);
      for (let p = e.start; p < e.start + 3; p++) assert.equal(ctx.periods[p].isBreak, false);
    }
  }
});

test('theory course sessions land on different days', () => {
  const { ctx, tasks } = build();
  const r = generateSchedule({ ctx, tasks });
  const seen = new Set();
  for (const e of r.entries.filter((x) => !x.isLab)) {
    const k = `${e.section}|${e.course}|${e.day}`;
    assert.ok(!seen.has(k), `duplicate ${k}`);
    seen.add(k);
  }
});

test('different seeds give valid, usually different, variants', () => {
  const { ctx, tasks } = build();
  const a = generateSchedule({ ctx, tasks, limits: { seed: 1 } });
  const b = generateSchedule({ ctx, tasks, limits: { seed: 2 } });
  assert.equal(a.outcome, 'complete');
  assert.equal(b.outcome, 'complete');
  assert.notDeepEqual(a.entries, b.entries);
});

test('impossible input is reported, not silently dropped', () => {
  // 5 sessions for a teacher who only has 4 open days and 3 of them are needed distinct... use a 3-credit course for a section with 3 off days
  const { ctx, tasks, assignments } = build({
    sections: [{ key: 's1', name: 'BSE-5A', semester: 5, size: 45, offDays: ['Monday', 'Tuesday', 'Wednesday'] }],
    assignments: [{ section: 's1', course: 'c1', teacher: 't1' }],
  });
  const issues = preflight({ ctx, assignments });
  assert.ok(issues.some((i) => i.code === 'NOT_ENOUGH_DAYS'));
  const r = generateSchedule({ ctx, tasks });
  assert.equal(r.outcome, 'incomplete');
  assert.ok(r.unallocated.length >= 1);
});

test('no lab room large enough is a known input conflict', () => {
  const { ctx, tasks, assignments } = build({
    rooms: demo.demoRooms.map((r) => (r.type === 'Lab' ? { ...r, capacity: 20 } : r)),
  });
  assert.ok(preflight({ ctx, assignments }).some((i) => i.code === 'NO_SUITABLE_ROOM'));
  const r = generateSchedule({ ctx, tasks });
  assert.ok(r.unallocated.some((u) => u.length === 3));
});

test('search limit is reported honestly', () => {
  const { ctx, tasks } = build();
  const r = generateSchedule({ ctx, tasks, limits: { maxNodes: 3, attempts: 1 } });
  if (r.outcome !== 'complete') {
    assert.equal(r.outcome, 'limit_reached');
    assert.match(r.message, /does NOT mean/);
  }
});

test('validator catches teacher, room and section clashes and day-off violations', () => {
  const { ctx } = build();
  const base = { section: 's1', course: 'c1', teacher: 't1', isLab: false, length: 1, assignment: 'a0' };
  const entries = [
    { id: 'x1', ...base, room: 'r0', day: 'Monday', start: 0 },
    { id: 'x2', ...base, section: 's2', course: 'c5', room: 'r0', day: 'Monday', start: 0 }, // same room + same teacher
    { id: 'x3', ...base, day: 'Friday', start: 1, room: 'r1' }, // t1 day off is Friday
  ];
  const codes = validateEntries(entries, ctx).map((v) => v.code);
  assert.ok(codes.includes('ROOM_CLASH'));
  assert.ok(codes.includes('TEACHER_CLASH'));
  assert.ok(codes.includes('TEACHER_DAY_OFF'));
});

test('a lab split across the break is rejected', () => {
  const { ctx } = build();
  const lab = { id: 'l', section: 's1', course: 'c2', teacher: 't2', isLab: true, length: 3, assignment: 'a1', room: 'r4', day: 'Tuesday', start: 3 };
  assert.ok(validateEntries([lab], ctx).some((v) => v.code === 'LAB_NOT_CONSECUTIVE'));
});
