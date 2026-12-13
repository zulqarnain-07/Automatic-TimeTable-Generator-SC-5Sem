import 'dotenv/config';
import http from 'http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { attachSocket } from './realtime.js';
import { bootstrap } from './bootstrap.js';

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/timetable';

async function main() {
  await mongoose.connect(MONGO_URI);
  console.log('MongoDB connected');
  await bootstrap();
  const app = createApp();
  const server = http.createServer(app);
  attachSocket(server, app);
  server.listen(PORT, () => console.log(`API and Socket.IO listening on port ${PORT}`));
}
main().catch((e) => { console.error(e); process.exit(1); });
