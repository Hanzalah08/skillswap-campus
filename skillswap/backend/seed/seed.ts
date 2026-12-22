import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB, isMongoConnected } from '../config/db.ts';
import { seedDatabase } from './seedData.ts';

async function run() {
  await connectDB();
  const result = await seedDatabase(true);
  console.log('[SkillSwap Seed] Completed:', result);
  if (isMongoConnected()) {
    await mongoose.disconnect();
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('[SkillSwap Seed] Failed:', err);
  process.exit(1);
});
