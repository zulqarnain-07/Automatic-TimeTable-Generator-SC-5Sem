import { DAYS, blockStarts, roomSuits, sessionPlan, weeklyHours, buildTasks } from './core.js';

/**
 * Detects known input conflicts before searching, so the coordinator can fix data early.
 * Returns [{ severity: 'error' | 'warning', code, message }].
 */
export function preflight({ ctx, assignments }) {
  const issues = [];
  const add = (severity, code, message) => issues.push({ severity, code, message });
  const nTeaching = ctx.periods.filter((p) => !p.isBreak).length;
  const maxT = ctx.settings.maxTeacherHoursPerDay;
  const maxS = ctx.settings.maxSectionHoursPerDay;

  const seen = new Set();
  for (const a of assignments) {
    const course = ctx.coursesById.get(String(a.course));
    const section = ctx.sectionsById.get(String(a.section));
    const teacher = ctx.teachersById.get(String(a.teacher));
    if (!course || !section || !teacher) { add('error', 'BROKEN_ASSIGNMENT', 'An assignment refers to a deleted course, section or teacher.'); continue; }
    const name = `${course.code} for ${section.name}`;
    const key = `${a.section}|${a.course}`;
    if (seen.has(key)) add('error', 'DUPLICATE_ASSIGNMENT', `${name} is assigned more than once.`);
    seen.add(key);

    const days = DAYS.filter((d) => !(section.offDays || []).includes(d) && teacher.dayOff !== d);
    if (!course.isLab && days.length < course.creditHours) {
      add('error', 'NOT_ENOUGH_DAYS', `${name}: needs ${course.creditHours} different days but only ${days.length} day(s) are open for both ${section.name} and ${teacher.name}.`);
    }
    const wantedType = course.isLab ? 'Lab' : 'Lecture';
    const rooms = [...ctx.roomsById.values()].filter((r) => roomSuits(r, { isLab: course.isLab }, section));
    if (!rooms.length) add('error', 'NO_SUITABLE_ROOM', `${name}: no ${wantedType.toLowerCase()} room seats ${section.size} students.`);

    const len = sessionPlan(course)[0];
    const usable = days.some((d) => blockStarts(ctx.periods, len).some((s) => {
      for (let p = s; p < s + len; p++) if (teacher._unavail.has(`${d}|${p}`)) return false;
      return true;
    }));
    if (!usable) add('error', 'NO_TEACHING_BLOCK', `${name}: ${teacher.name} has no free ${len}-period block on a day that ${section.name} is also free.`);
  }

  // Teacher workload vs. capacity
  const byTeacher = new Map();
  const bySection = new Map();
  for (const a of assignments) {
    const course = ctx.coursesById.get(String(a.course));
    if (!course) continue;
    byTeacher.set(String(a.teacher), (byTeacher.get(String(a.teacher)) || 0) + weeklyHours(course));
    bySection.set(String(a.section), (bySection.get(String(a.section)) || 0) + weeklyHours(course));
  }
  for (const [id, hours] of byTeacher) {
    const t = ctx.teachersById.get(id);
    if (!t) continue;
    const openDays = DAYS.filter((d) => t.dayOff !== d).length;
    let freeSlots = 0;
    for (const d of DAYS) {
      if (t.dayOff === d) continue;
      let dayFree = 0;
      ctx.periods.forEach((p, i) => { if (!p.isBreak && !t._unavail.has(`${d}|${i}`)) dayFree++; });
      freeSlots += Math.min(dayFree, maxT);
    }
    if (hours > freeSlots) add('error', 'TEACHER_OVERLOADED', `${t.name} must teach ${hours} h/week but can teach at most ${freeSlots} h/week (${openDays} open day(s), ${maxT} h/day limit, availability).`);
    else if (hours > freeSlots * 0.85) add('warning', 'TEACHER_NEARLY_FULL', `${t.name} is nearly fully loaded (${hours} of ${freeSlots} possible h/week); generation may be hard.`);
  }
  for (const [id, hours] of bySection) {
    const s = ctx.sectionsById.get(id);
    if (!s) continue;
    const openDays = DAYS.filter((d) => !(s.offDays || []).includes(d)).length;
    const cap = Math.min(nTeaching, maxS) * openDays;
    if (hours > cap) add('error', 'SECTION_OVERLOADED', `${s.name} needs ${hours} h/week but only ${cap} h/week fit (${openDays} open day(s), ${maxS} h/day limit).`);
  }

  // Room supply vs. demand per type (hours)
  for (const type of ['Lecture', 'Lab']) {
    const supply = [...ctx.roomsById.values()].filter((r) => r.type === type).length * nTeaching * DAYS.length;
    let demand = 0;
    for (const a of assignments) {
      const c = ctx.coursesById.get(String(a.course));
      if (c && (c.isLab ? 'Lab' : 'Lecture') === type) demand += weeklyHours(c);
    }
    if (demand > supply) add('error', 'ROOM_SHORTAGE', `${type} sessions need ${demand} room-hours/week but rooms only offer ${supply}.`);
    else if (demand > supply * 0.85) add('warning', 'ROOM_TIGHT', `${type} rooms are above 85% utilisation (${demand} of ${supply} room-hours).`);
  }
  if (!ctx.periods.some((p) => !p.isBreak)) add('error', 'NO_PERIODS', 'No teaching periods are configured.');
  return issues;
}

export { buildTasks };
