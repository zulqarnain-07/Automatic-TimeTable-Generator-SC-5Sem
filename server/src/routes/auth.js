import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { wrap, HttpError } from '../middleware/errors.js';

const r = Router();

r.post('/login', wrap(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.passwordHash))) {
    throw new HttpError(401, 'Incorrect email or password.');
  }
  res.json({ token: signToken(user), user: user.toJSON() });
}));

r.get('/me', authenticate, (req, res) => res.json({ user: req.user.toJSON() }));

r.post('/change-password', authenticate, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || String(newPassword).length < 8) throw new HttpError(400, 'New password must be at least 8 characters.');
  const user = await User.findById(req.user.id).select('+passwordHash');
  if (!(await bcrypt.compare(String(currentPassword || ''), user.passwordHash))) throw new HttpError(400, 'Current password is incorrect.');
  user.passwordHash = await bcrypt.hash(String(newPassword), 10);
  await user.save();
  res.json({ ok: true });
}));

export default r;
