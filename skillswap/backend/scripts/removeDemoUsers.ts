import 'dotenv/config';
import mongoose, { Types } from 'mongoose';
import { readFile } from 'node:fs/promises';

type SeedStudent = {
  name: string;
  email: string;
  regNo: string;
};

type DemoUser = {
  _id: Types.ObjectId;
  name: string;
  email: string;
  department: string;
  regNo: string;
  seedSource?: string;
};

type CollectionPlan = {
  name: string;
  query?: Record<string, unknown>;
  documentIds?: Types.ObjectId[];
};

const dependentCollections = [
  'skills',
  'friendrequests',
  'messages',
  'exchangerequests',
  'stories',
  'aiconversations',
  'airoadmaps',
  'notifications',
  'reports',
  'reviews',
] as const;

const userReferenceKeys = new Set([
  'user',
  'userid',
  'userids',
  'owner',
  'ownerid',
  'studentid',
  'author',
  'sender',
  'receiver',
  'reviewer',
  'reviewee',
  'reporter',
  'targetuser',
  'createdby',
  'updatedby',
  'participant',
  'participantid',
  'participants',
  'participantids',
  'member',
  'memberid',
  'members',
  'memberids',
  'viewer',
  'viewers',
  'viewerid',
  'viewerids',
]);

function isObjectId(value: unknown): value is Types.ObjectId {
  return value instanceof Types.ObjectId ||
    (typeof value === 'object' &&
      value !== null &&
      '_bsontype' in value &&
      value._bsontype === 'ObjectId');
}

function hasDemoReference(value: unknown, demoIds: Set<string>, key = ''): boolean {
  if (isObjectId(value)) return demoIds.has(String(value));

  if (typeof value === 'string' && userReferenceKeys.has(key.toLowerCase())) {
    return demoIds.has(value);
  }

  if (Array.isArray(value)) {
    return value.some((entry) => hasDemoReference(entry, demoIds, key));
  }

  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).some(([childKey, childValue]) =>
      hasDemoReference(childValue, demoIds, childKey)
    );
  }

  return false;
}

function referenceQuery(fields: string[], ids: Types.ObjectId[]): Record<string, unknown> {
  return { $or: fields.map((field) => ({ [field]: { $in: ids } })) };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--apply')) {
    throw new Error('Usage: tsx skillswap/backend/scripts/removeDemoUsers.ts [--apply]');
  }

  const apply = args.includes('--apply');
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri || (!mongoUri.startsWith('mongodb://') && !mongoUri.startsWith('mongodb+srv://'))) {
    throw new Error('A valid MONGODB_URI is required; refusing to use the local store.');
  }

  const seedData = JSON.parse(
    await readFile(new URL('../seed/dummyStudents.json', import.meta.url), 'utf8')
  ) as { students: SeedStudent[] };
  const seedByEmail = new Map(
    seedData.students.map((student) => [student.email.toLowerCase(), student])
  );
  const seedEmails = [...seedByEmail.keys()];

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection has no selected database.');

    const candidateUsers = (await db
      .collection<DemoUser>('users')
      .find({
        $or: [{ seedSource: 'json-demo' }, { email: { $in: seedEmails } }],
      })
      .project({ name: 1, email: 1, department: 1, regNo: 1, seedSource: 1 })
      .toArray()) as DemoUser[];

    const demoUsers = candidateUsers.flatMap((user) => {
      const email = String(user.email ?? '').trim().toLowerCase();
      const seed = seedByEmail.get(email);
      const hasMarker = user.seedSource === 'json-demo';
      const hasExactIdentity =
        !!seed &&
        String(user.name ?? '').trim() === seed.name &&
        String(user.regNo ?? '').trim().toUpperCase() === seed.regNo.toUpperCase();
      if (!hasMarker && !hasExactIdentity) return [];

      const reasons = [
        hasMarker ? 'seedSource exactly equals "json-demo"' : '',
        hasExactIdentity ? 'exact seeded name, email, and registration number' : '',
      ].filter(Boolean);
      return [{ user, reason: reasons.join('; ') }];
    });

    const users = demoUsers.map(({ user }) => user);
    const objectIds = users.map(({ _id }) => new Types.ObjectId(String(_id)));
    const demoIdStrings = new Set(objectIds.map(String));
    const plans: CollectionPlan[] = [
      { name: 'skills', query: referenceQuery(['owner'], objectIds) },
      { name: 'friendrequests', query: referenceQuery(['sender', 'receiver'], objectIds) },
      { name: 'messages', query: referenceQuery(['sender', 'receiver'], objectIds) },
      { name: 'exchangerequests', query: referenceQuery(['sender', 'receiver'], objectIds) },
      { name: 'stories', query: referenceQuery(['author', 'viewers'], objectIds) },
      { name: 'notifications', query: referenceQuery(['user'], objectIds) },
      { name: 'reports', query: referenceQuery(['reporter', 'targetUser'], objectIds) },
      { name: 'reviews', query: referenceQuery(['reviewer', 'reviewee'], objectIds) },
    ];

    for (const name of ['aiconversations', 'airoadmaps']) {
      const documents = await db.collection(name).find({}).toArray();
      plans.push({
        name,
        documentIds: documents
          .filter((document) => hasDemoReference(document, demoIdStrings))
          .map(({ _id }) => _id as Types.ObjectId),
      });
    }

    console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}`);
    console.log(`Matched demo users: ${users.length}`);
    for (const { user, reason } of demoUsers) {
      console.log(
        `USER _id=${user._id} | name=${JSON.stringify(user.name)} | email=${JSON.stringify(user.email)} | department=${JSON.stringify(user.department)} | matched by: ${reason}`
      );
    }

    const counts = new Map<string, number>();
    for (const plan of plans) {
      const collection = db.collection(plan.name);
      const count = plan.documentIds
        ? plan.documentIds.length
        : objectIds.length
          ? await collection.countDocuments(plan.query)
          : 0;
      counts.set(plan.name, count);
      console.log(`DEPENDENTS ${plan.name}: ${count}`);
    }

    if (!apply) {
      console.log('DRY-RUN complete: no documents deleted.');
      return;
    }

    for (const plan of plans) {
      const collection = db.collection(plan.name);
      const result = plan.documentIds
        ? plan.documentIds.length
          ? await collection.deleteMany({ _id: { $in: plan.documentIds } })
          : { deletedCount: 0 }
        : objectIds.length
          ? await collection.deleteMany(plan.query)
          : { deletedCount: 0 };
      console.log(`DELETED ${plan.name}: ${result.deletedCount}`);
    }

    const userResult = objectIds.length
      ? await db.collection('users').deleteMany({ _id: { $in: objectIds } })
      : { deletedCount: 0 };
    console.log(`DELETED users: ${userResult.deletedCount}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('[removeDemoUsers] Failed:', error);
  process.exitCode = 1;
});
