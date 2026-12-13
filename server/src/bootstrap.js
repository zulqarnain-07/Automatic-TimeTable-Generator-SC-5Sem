import bcrypt from 'bcryptjs';
import { User } from './models/index.js';
import { getSettings } from './services/timetableService.js';

/** Make sure a first coordinator account and the default academic settings exist. */
export async function bootstrap() {
  await getSettings();
  if (await User.exists({ role: 'coordinator' })) return;
  const email = (process.env.COORDINATOR_EMAIL || 'coordinator@bahria.edu.pk').toLowerCase();
  const password = process.env.COORDINATOR_PASSWORD || 'ChangeMe123!';
  await User.create({ name: 'Timetable Coordinator', email, role: 'coordinator', passwordHash: await bcrypt.hash(password, 10) });
  console.log(`First coordinator account created: ${email}${process.env.COORDINATOR_PASSWORD ? '' : ' (default password "ChangeMe123!" - change it)'}`);
}
