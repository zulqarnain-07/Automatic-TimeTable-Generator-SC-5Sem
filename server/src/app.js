import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.js';
import masterRoutes from './routes/master.js';
import userRoutes from './routes/users.js';
import timetableRoutes from './routes/timetables.js';
import dashboardRoutes from './routes/dashboard.js';
import { authenticate, requireRole } from './middleware/auth.js';
import { errorHandler, wrap } from './middleware/errors.js';
import { getSettings } from './services/timetableService.js';

export function createApp() {
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') || true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);

  // Academic time configuration is readable by every role (needed to draw timetables).
  app.get('/api/settings', authenticate, wrap(async (_req, res) => res.json(await getSettings())));

  const coordinatorOnly = [authenticate, requireRole('coordinator')];
  app.use('/api/users', ...coordinatorOnly, userRoutes);
  app.use('/api/dashboard', ...coordinatorOnly, dashboardRoutes);
  app.use('/api/timetables', authenticate, timetableRoutes);
  app.use('/api', ...coordinatorOnly, masterRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(errorHandler);
  return app;
}
