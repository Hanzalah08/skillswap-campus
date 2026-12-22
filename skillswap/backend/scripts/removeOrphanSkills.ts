import 'dotenv/config';
import mongoose, { Types } from 'mongoose';

type SkillDocument = {
  _id: Types.ObjectId;
  owner?: unknown;
  userId?: unknown;
  name?: unknown;
  title?: unknown;
};

type Candidate = {
  _id: Types.ObjectId;
  ownerId: string;
  title: string;
  reason: string;
};

function referenceId(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  return String(value).trim();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--apply')) {
    throw new Error('Usage: tsx skillswap/backend/scripts/removeOrphanSkills.ts [--apply]');
  }

  const apply = args.includes('--apply');
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri || (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://'))) {
    throw new Error('A valid MONGODB_URI is required; refusing to use the local store.');
  }

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection has no selected database.');

    const [users, skills] = await Promise.all([
      db.collection('users').find({}).project({ _id: 1 }).toArray(),
      db
        .collection<SkillDocument>('skills')
        .find({})
        .project({ owner: 1, userId: 1, name: 1, title: 1 })
        .toArray(),
    ]);
    const userIds = new Set(users.map((user) => String(user._id)));
    const candidates: Candidate[] = [];

    for (const skill of skills) {
      const ownerId = referenceId(skill.owner) || referenceId(skill.userId);
      let reason = '';

      if (!ownerId) {
        reason = 'both owner and userId are missing, null, or empty';
      } else if (!userIds.has(ownerId)) {
        reason = 'owner/userId ObjectId does not exist in users';
      }

      if (reason) {
        candidates.push({
          _id: skill._id,
          ownerId: ownerId || '(missing)',
          title: String(skill.title ?? skill.name ?? '(untitled)'),
          reason,
        });
      }
    }

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Skills scanned: ${skills.length}`);
    console.log(`Target skills: ${candidates.length}`);
    for (const candidate of candidates) {
      console.log(
        `SKILL _id=${candidate._id} | ownerId=${candidate.ownerId} | title=${JSON.stringify(candidate.title)} | reason=${candidate.reason}`
      );
    }

    if (!apply) {
      console.log('DRY-RUN complete: no documents deleted.');
      return;
    }

    const deleteResult = candidates.length
      ? await db.collection('skills').deleteMany({
          _id: { $in: candidates.map((candidate) => candidate._id) },
        })
      : { deletedCount: 0 };
    const remaining = await db.collection('skills').countDocuments({});
    console.log(`DELETED skills: ${deleteResult.deletedCount}`);
    console.log(`SKILLS remaining: ${remaining}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('[removeOrphanSkills] Failed:', error);
  process.exitCode = 1;
});
