import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './middleware/auth.js';

/** Socket.IO channel used for live "a revised timetable was published" notifications. */
export function attachSocket(httpServer, app) {
  const io = new Server(httpServer, { cors: { origin: process.env.CLIENT_ORIGIN?.split(',') || true } });
  io.use((socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth?.token || '', JWT_SECRET());
      socket.data.user = { id: payload.sub, role: payload.role };
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });
  io.on('connection', (socket) => socket.join(`role:${socket.data.user.role}`));
  app.set('io', io);
  return io;
}
