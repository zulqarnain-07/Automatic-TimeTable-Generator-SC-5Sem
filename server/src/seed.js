import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { User, Teacher, Course, Section, Room, Assignment, Settings, Timetable } from './models/index.js';
import { demoPeriods, demoTeachers, demoCourses, demoRooms, demoSections, demoAssignments } from './demoData.js';

export const DEMO_PASSWORD = 'password123';

/** Wipe everything and load the demo department (3 sections, 6 teachers, 8 courses, 6 rooms). */
export async function seedDemo() {
  await Promise.all([User, Teacher, Course, Section, Room, Assignment, Settings, Timetable].map((M) => M.deleteMany({})));
  await Settings.create({ key: 'main', periods: demoPeriods });

  const teacherIds = {};
  for (const t of demoTeachers) teacherIds[t.key] = (await Teacher.create({ name: t.name, email: t.email, dayOff: t.dayOff })).id;
  const courseIds = {};
  for (const c of demoCourses) {
    courseIds[c.key] = (await Course.create({ code: c.code, title: c.title, creditHours: c.creditHours, isLab: c.isLab, teacher: teacherIds[c.teacher] })).id;
  }
  await Room.insertMany(demoRooms);
  const sectionIds = {};
  for (const s of demoSections) sectionIds[s.key] = (await Section.create({ name: s.name, semester: s.semester, size: s.size, offDays: s.offDays })).id;
  for (const a of demoAssignments) {
    await Assignment.create({ section: sectionIds[a.section], course: courseIds[a.course], teacher: teacherIds[a.teacher] });
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const coordEmail = (process.env.COORDINATOR_EMAIL || 'coordinator@bahria.edu.pk').toLowerCase();
  const users = [{ name: 'Timetable Coordinator', email: coordEmail, role: 'coordinator', passwordHash: await bcrypt.hash(process.env.COORDINATOR_PASSWORD || 'ChangeMe123!', 10) }];
  for (const t of demoTeachers) users.push({ name: t.name, email: t.email, role: 'teacher', teacher: teacherIds[t.key], passwordHash: hash });
  for (const s of demoSections) users.push({ name: `Student ${s.name}`, email: `student.${s.name.toLowerCase()}@bahria.edu.pk`, role: 'student', section: sectionIds[s.key], passwordHash: hash });
  await User.insertMany(users);
  return { teacherIds, courseIds, sectionIds };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/timetable');
  await seedDemo();
  console.log('Demo data loaded.');
  console.log(`Coordinator: ${(process.env.COORDINATOR_EMAIL || 'coordinator@bahria.edu.pk')} / ${process.env.COORDINATOR_PASSWORD || 'ChangeMe123!'}`);
  console.log(`Teachers: <name>@bahria.edu.pk (e.g. ayesha.khan@bahria.edu.pk) / ${DEMO_PASSWORD}`);
  console.log(`Students: student.bse-5a@bahria.edu.pk (5b, 5c) / ${DEMO_PASSWORD}`);
  await mongoose.disconnect();
}
