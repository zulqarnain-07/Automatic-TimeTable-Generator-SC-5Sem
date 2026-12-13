import { DAYS, sessionPlan, roomSuits } from './core.js';

const label = (e, ctx) => {
  const c = ctx.coursesById.get(String(e.course));
  const s = ctx.sectionsById.get(String(e.section));
  return `${c?.code ?? 'Course'} (${s?.name ?? 'Section'}) on ${e.day}`;
};

/**
 * Check every hard constraint on a list of placed sessions ("entries").
 * Returns [{ code, message, entryIds }]. An empty array means the timetable is conflict-free.
 * Used for manual edits, for publishing, and as an independent check of generator output.
 */
export function validateEntries(entries, ctx) {
  const out = [];
  const add = (code, message, ids) => out.push({ code, message, entryIds: ids.map(String) });
  const nP = ctx.periods.length;
  const tSlots = new Map();
  const sSlots = new Map();
  const rSlots = new Map();
  const tLoad = new Map();
  const sLoad = new Map();
  const sameCourseDay = new Map();
  const reported = new Set();

  for (const e of entries) {
    const id = String(e.id);
    const section = ctx.sectionsById.get(String(e.section));
    const teacher = ctx.teachersById.get(String(e.teacher));
    const room = ctx.roomsById.get(String(e.room));
    const day = e.day;
    const name = label(e, ctx);

    if (!DAYS.includes(day)) { add('BAD_DAY', `${name}: invalid day.`, [id]); continue; }
    if (!section) { add('MISSING_SECTION', `${name}: section no longer exists.`, [id]); continue; }
    if (!teacher) { add('MISSING_TEACHER', `${name}: teacher no longer exists.`, [id]); continue; }
    if (!room) { add('MISSING_ROOM', `${name}: room no longer exists.`, [id]); continue; }

    // Period block must exist, be consecutive and not touch a break.
    let blockOk = e.start >= 0 && e.start + e.length <= nP;
    if (blockOk) for (let p = e.start; p < e.start + e.length; p++) if (ctx.periods[p].isBreak) blockOk = false;
    if (!blockOk) {
      add(e.length > 1 ? 'LAB_NOT_CONSECUTIVE' : 'BAD_PERIOD',
        e.length > 1
          ? `${name}: a ${e.length}-hour session needs ${e.length} consecutive teaching periods without a break in between.`
          : `${name}: the selected period is not a teaching period.`, [id]);
      continue;
    }

    if ((section.offDays || []).includes(day)) add('SECTION_OFF_DAY', `${name}: ${section.name} has ${day} off.`, [id]);
    if (teacher.dayOff === day) add('TEACHER_DAY_OFF', `${name}: ${teacher.name} has ${day} as their weekly day off.`, [id]);

    for (let p = e.start; p < e.start + e.length; p++) {
      if (teacher._unavail.has(`${day}|${p}`)) {
        add('TEACHER_UNAVAILABLE', `${name}: ${teacher.name} is unavailable in ${ctx.periods[p].label}.`, [id]);
        break;
      }
    }

    const wantedType = e.isLab ? 'Lab' : 'Lecture';
    if (room.type !== wantedType) {
      add('ROOM_TYPE', `${name}: ${room.roomNumber} is a ${room.type} room, a ${wantedType} room is needed.`, [id]);
    } else if (room.capacity < section.size) {
      add('ROOM_CAPACITY', `${name}: ${room.roomNumber} seats ${room.capacity} but ${section.name} has ${section.size} students.`, [id]);
    }

    for (let p = e.start; p < e.start + e.length; p++) {
      for (const [map, key, kind, who] of [
        [tSlots, `${e.teacher}|${day}|${p}`, 'TEACHER_CLASH', teacher.name],
        [sSlots, `${e.section}|${day}|${p}`, 'SECTION_CLASH', section.name],
        [rSlots, `${e.room}|${day}|${p}`, 'ROOM_CLASH', room.roomNumber],
      ]) {
        const prev = map.get(key);
        if (prev) {
          const pair = [kind, id, prev].sort().join('|');
          if (!reported.has(pair)) {
            reported.add(pair);
            const what = kind === 'TEACHER_CLASH' ? 'teaching' : kind === 'SECTION_CLASH' ? 'attending' : 'in use';
            add(kind, `${who} is double-booked on ${day}, ${ctx.periods[p].label} (${what} two sessions at once).`, [id, prev]);
          }
        } else map.set(key, id);
      }
    }

    const tk = `${e.teacher}|${day}`;
    const sk = `${e.section}|${day}`;
    tLoad.set(tk, [...(tLoad.get(tk) || []), e]);
    sLoad.set(sk, [...(sLoad.get(sk) || []), e]);
    if (!e.isLab) {
      const ck = `${e.section}|${e.course}|${day}`;
      sameCourseDay.set(ck, [...(sameCourseDay.get(ck) || []), e]);
    }
  }

  const sum = (list) => list.reduce((a, x) => a + x.length, 0);
  for (const [k, list] of tLoad) {
    if (sum(list) > ctx.settings.maxTeacherHoursPerDay) {
      const t = ctx.teachersById.get(k.split('|')[0]);
      add('TEACHER_DAILY_LIMIT', `${t?.name} would teach ${sum(list)} hours on ${k.split('|')[1]} (limit ${ctx.settings.maxTeacherHoursPerDay}).`, list.map((x) => x.id));
    }
  }
  for (const [k, list] of sLoad) {
    if (sum(list) > ctx.settings.maxSectionHoursPerDay) {
      const s = ctx.sectionsById.get(k.split('|')[0]);
      add('SECTION_DAILY_LIMIT', `${s?.name} would have ${sum(list)} hours on ${k.split('|')[1]} (limit ${ctx.settings.maxSectionHoursPerDay}).`, list.map((x) => x.id));
    }
  }
  for (const [, list] of sameCourseDay) {
    if (list.length > 1) add('COURSE_TWICE_A_DAY', `${label(list[0], ctx)}: the same course has more than one session on one day.`, list.map((x) => x.id));
  }
  return out;
}

/** Required sessions that are not present in `entries`, grouped per assignment and session length. */
export function findMissing(entries, assignments, ctx) {
  const byAssignment = new Map();
  for (const e of entries) {
    const k = String(e.assignment);
    byAssignment.set(k, [...(byAssignment.get(k) || []), e.length]);
  }
  const missing = [];
  for (const a of assignments) {
    const course = ctx.coursesById.get(String(a.course));
    if (!course) continue;
    const have = [...(byAssignment.get(String(a.id)) || [])];
    const need = new Map();
    for (const len of sessionPlan(course)) {
      const idx = have.indexOf(len);
      if (idx >= 0) have.splice(idx, 1);
      else need.set(len, (need.get(len) || 0) + 1);
    }
    for (const [length, count] of need) {
      missing.push({ assignment: String(a.id), section: String(a.section), course: String(a.course), teacher: String(a.teacher), length, count });
    }
  }
  return missing;
}

export { roomSuits };
