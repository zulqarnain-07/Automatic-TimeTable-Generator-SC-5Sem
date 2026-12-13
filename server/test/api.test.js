// Integration test. Needs a MongoDB: set MONGO_URI (CI provides one). Skipped otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as client } from 'socket.io-client';

const URI = process.env.MONGO_URI;
const skip = !URI && 'MONGO_URI not set';

test('API: full coordinator, teacher and student flow', { skip }, async (t) => {
  process.env.JWT_SECRET = 'test-secret';
  await mongoose.connect(URI);
  const { createApp } = await import('../src/app.js');
  const { attachSocket } = await import('../src/realtime.js');
  const { seedDemo } = await import('../src/seed.js');
  await seedDemo();
  const app = createApp();
  const server = http.createServer(app);
  attachSocket(server, app);
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  t.after(async () => { server.close(); await mongoose.disconnect(); });
  const api = request(app);
  const login = async (email, password) => (await api.post('/api/auth/login').send({ email, password })).body;

  const coord = await login('coordinator@bahria.edu.pk', 'ChangeMe123!');
  assert.ok(coord.token);
  const C = { Authorization: `Bearer ${coord.token}` };

  // wrong password / no token / wrong role
  assert.equal((await api.post('/api/auth/login').send({ email: 'coordinator@bahria.edu.pk', password: 'nope' })).status, 401);
  assert.equal((await api.get('/api/teachers')).status, 401);
  const teacherLogin = await login('ayesha.khan@bahria.edu.pk', 'password123');
  assert.equal((await api.get('/api/teachers').set({ Authorization: `Bearer ${teacherLogin.token}` })).status, 403);

  // teacher + course + day off
  const courses = (await api.get('/api/courses').set(C)).body;
  const se = courses.find((c) => c.code === 'SE-301');
  assert.equal(se.weeklyHours, 3);
  assert.equal(courses.find((c) => c.code === 'SEL-311').weeklyHours, 3);
  assert.equal(courses.find((c) => c.code === 'HU-340').weeklyHours, 2);
  const created = await api.post('/api/teachers').set(C).send({ name: 'Test Teacher', dayOff: 'Tuesday', courseIds: [] });
  assert.equal(created.status, 201);
  assert.equal(created.body.dayOff, 'Tuesday');
  assert.equal((await api.post('/api/teachers').set(C).send({ name: 'Bad', dayOff: 'Sunday' })).status, 400);
  assert.equal((await api.delete(`/api/teachers/${created.body.id}`).set(C)).status, 200);
  // referential integrity
  assert.equal((await api.delete(`/api/courses/${se.id}`).set(C)).status, 409);

  // preflight, generate
  const pre = (await api.get('/api/preflight').set(C)).body;
  assert.equal(pre.errors, 0);
  const gen = await api.post('/api/timetables/generate').set(C).send({});
  assert.equal(gen.status, 201, JSON.stringify(gen.body));
  assert.equal(gen.body.complete, true);
  assert.equal(gen.body.sessions, 48); // per section: 3+1(lab)+3+1(lab)+3+2+2+1 sessions, 3 sections
  const draft = (await api.get(`/api/timetables/${gen.body.id}`).set(C)).body;
  assert.equal(draft.violations.length, 0);
  assert.equal(draft.entries.length, 48); // a 3-hour lab is ONE session entry
  const teachers = (await api.get('/api/teachers').set(C)).body;
  for (const e of draft.entries) {
    const tch = teachers.find((x) => x.id === e.teacher);
    assert.notEqual(tch.dayOff, e.day, `${tch.name} scheduled on day off`);
  }

  // manual edit: valid options only, invalid move rejected
  const target = draft.entries.find((e) => !e.isLab);
  const opts = (await api.post(`/api/timetables/${draft.id}/options`).set(C).send({ entryId: target.id })).body;
  assert.ok(Array.isArray(opts));
  const ok = opts.find((o) => !(o.day === target.day && o.start === target.start));
  if (ok) {
    const mv = await api.patch(`/api/timetables/${draft.id}/entries/${target.id}`).set(C).send({ day: ok.day, start: ok.start, room: ok.rooms[0].id });
    assert.equal(mv.status, 200, JSON.stringify(mv.body));
  }
  const dayOffDay = teachers.find((x) => x.id === target.teacher).dayOff;
  if (dayOffDay) {
    const bad = await api.patch(`/api/timetables/${draft.id}/entries/${target.id}`).set(C).send({ day: dayOffDay, start: 0, room: target.room });
    assert.equal(bad.status, 422);
    assert.ok(bad.body.violations.some((v) => v.code === 'TEACHER_DAY_OFF'));
  }

  // incomplete drafts cannot be published
  const lab = draft.entries.find((e) => e.isLab);
  assert.equal((await api.delete(`/api/timetables/${draft.id}/entries/${lab.id}`).set(C)).status, 200);
  const blocked = await api.post(`/api/timetables/${draft.id}/publish`).set(C);
  assert.equal(blocked.status, 422);
  const again = (await api.get(`/api/timetables/${draft.id}`).set(C)).body;
  assert.equal(again.complete, false);
  assert.equal(again.unallocated.length, 1);
  const labOpts = (await api.post(`/api/timetables/${draft.id}/options`).set(C).send({ assignment: again.unallocated[0].assignment, length: 3 })).body;
  assert.ok(labOpts.length > 0);
  const place = await api.post(`/api/timetables/${draft.id}/entries`).set(C).send({ assignment: again.unallocated[0].assignment, length: 3, day: labOpts[0].day, start: labOpts[0].start, room: labOpts[0].rooms[0].id });
  assert.equal(place.status, 201, JSON.stringify(place.body));
  assert.equal(place.body.complete, true);

  // sockets: connected students are notified on publish
  const studentLogin = await login('student.bse-5a@bahria.edu.pk', 'password123');
  const sock = client(`http://127.0.0.1:${port}`, { auth: { token: studentLogin.token } });
  const got = new Promise((res) => sock.on('timetable:published', res));
  await new Promise((res) => sock.on('connect', res));
  const pub = await api.post(`/api/timetables/${draft.id}/publish`).set(C);
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  const note = await Promise.race([got, new Promise((r) => setTimeout(() => r(null), 3000))]);
  sock.close();
  assert.ok(note && note.version === draft.version, 'student received publish notification');

  // role-filtered published views
  const sv = (await api.get('/api/timetables/published').set({ Authorization: `Bearer ${studentLogin.token}` })).body;
  assert.ok(sv.entries.length > 0 && sv.entries.every((e) => e.sectionName === 'BSE-5A'));
  const tv = (await api.get('/api/timetables/published').set({ Authorization: `Bearer ${teacherLogin.token}` })).body;
  assert.ok(tv.entries.length > 0 && tv.entries.every((e) => e.teacherName === 'Dr. Ayesha Khan'));
  assert.equal((await api.patch(`/api/timetables/${draft.id}/entries/${target.id}`).set(C).send({ day: 'Monday', start: 0, room: target.room })).status, 409);

  // revision: a second version is generated, published, and the first is preserved as archived
  const gen2 = (await api.post('/api/timetables/generate').set(C).send({})).body;
  assert.equal((await api.post(`/api/timetables/${gen2.id}/publish`).set(C)).status, 200);
  const list = (await api.get('/api/timetables').set(C)).body;
  assert.equal(list.find((x) => x.id === draft.id).status, 'archived');
  assert.equal(list.find((x) => x.id === gen2.id).status, 'published');
  assert.equal((await api.delete(`/api/timetables/${gen2.id}`).set(C)).status, 409);
  const cmp = (await api.post('/api/timetables/compare').set(C).send({ a: draft.id, b: gen2.id })).body;
  assert.ok(cmp.summary.unchanged + cmp.summary.removed > 0);

  // regenerate one section, keeping the others where they are
  const secs = (await api.get('/api/sections').set(C)).body;
  const part = await api.post('/api/timetables/generate').set(C).send({ sectionIds: [secs[0].id] });
  assert.equal(part.status, 201);
  assert.equal(part.body.complete, true);
});
