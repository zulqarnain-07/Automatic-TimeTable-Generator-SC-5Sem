import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { wrap, HttpError } from '../middleware/errors.js';

const r = Router();

r.get('/', wrap(async (_req, res) => res.json(await User.find().populate('teacher', 'name').populate('section', 'name').sort('role name'))));

r.post('/', wrap(async (req, res) => {
  const { name, email, password, role, teacher, section } = req.body;
  if (!password || String(password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (role === 'teacher' && !teacher) throw new HttpError(400, 'Link a teacher profile to a teacher account.');
  if (role === 'student' && !section) throw new HttpError(400, 'Link a section to a student account.');
  const u = await User.create({
    name, email, role, passwordHash: await bcrypt.hash(String(password), 10),
    teacher: role === 'teacher' ? teacher : null, section: role === 'student' ? section : null,
  });
  res.status(201).json(u);
}));

r.put('/:id', wrap(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found.');
  if (req.body.name) u.name = req.body.name;
  if (req.body.password) {
    if (String(req.body.password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
    u.passwordHash = await bcrypt.hash(String(req.body.password), 10);
  }
  if (u.role === 'teacher' && req.body.teacher) u.teacher = req.body.teacher;
  if (u.role === 'student' && req.body.section) u.section = req.body.section;
  await u.save();
  res.json(u);
}));

r.delete('/:id', wrap(async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(400, 'You cannot delete your own account.');
  await User.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

export default r;
