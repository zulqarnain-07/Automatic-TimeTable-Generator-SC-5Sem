// Shared, framework-free scheduling rules. Used by the generator, the validator
// and the pre-flight checker so that every part of the system agrees on the rules.

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const LAB_HOURS = 3;

/**
 * Weekly session plan for a course.
 *  - Theory course: one 1-hour session per credit hour (3 cr = 3 h, 2 cr = 2 h, 1 cr = 1 h),
 *    each on a different day.
 *  - Lab course: a single session of 3 consecutive hours per week.
 */
export function sessionPlan(course) {
  if (course.isLab) return [LAB_HOURS];
  return Array.from({ length: course.creditHours }, () => 1);
}

export function weeklyHours(course) {
  return sessionPlan(course).reduce((a, b) => a + b, 0);
}

/** Expand teaching assignments into individual schedulable sessions ("tasks"). */
export function buildTasks(assignments, coursesById) {
  const tasks = [];
  for (const a of assignments) {
    const course = coursesById.get(String(a.course));
    if (!course) continue;
    sessionPlan(course).forEach((length, ordinal) => {
      tasks.push({
        id: `${a.id}#${ordinal}`,
        assignment: String(a.id),
        ordinal,
        section: String(a.section),
        course: String(a.course),
        teacher: String(a.teacher),
        length,
        isLab: !!course.isLab,
      });
    });
  }
  return tasks;
}

/** Start periods where a block of `length` consecutive teaching periods fits (breaks interrupt blocks). */
export function blockStarts(periods, length) {
  const starts = [];
  for (let s = 0; s + length <= periods.length; s++) {
    let ok = true;
    for (let p = s; p < s + length; p++) {
      if (periods[p].isBreak) { ok = false; break; }
    }
    if (ok) starts.push(s);
  }
  return starts;
}

export function roomSuits(room, task, section) {
  const wantedType = task.isLab ? 'Lab' : 'Lecture';
  return room.type === wantedType && room.capacity >= section.size;
}

export function teacherUnavailableSet(teacher) {
  return new Set((teacher.unavailable || []).map((u) => `${u.day}|${u.period}`));
}

/** Context object used by all pure scheduling functions. All ids are strings. */
export function makeContext({ periods, sections, rooms, teachers, courses, settings }) {
  return {
    periods: periods.map((p, i) => ({ ...p, index: i })),
    sectionsById: new Map(sections.map((s) => [String(s.id), s])),
    roomsById: new Map(rooms.map((r) => [String(r.id), r])),
    teachersById: new Map(teachers.map((t) => [String(t.id), { ...t, _unavail: teacherUnavailableSet(t) }])),
    coursesById: new Map(courses.map((c) => [String(c.id), c])),
    settings: {
      maxTeacherHoursPerDay: settings.maxTeacherHoursPerDay ?? 5,
      maxSectionHoursPerDay: settings.maxSectionHoursPerDay ?? 6,
    },
  };
}
