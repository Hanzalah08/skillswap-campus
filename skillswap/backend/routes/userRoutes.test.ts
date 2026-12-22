import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { mock, test } from 'node:test';

const demoUser = {
  _id: '507f1f77bcf86cd799439021',
  name: 'Demo Student One',
  email: 'demo.student.one@example.test',
  role: 'student',
  isBlocked: false,
  seedSource: 'json-demo',
  skillsToTeach: [],
  skillsToLearn: [],
};
const realUser = {
  _id: '507f1f77bcf86cd799439022',
  name: 'Campus Student',
  email: 'student@example.test',
  role: 'student',
  isBlocked: false,
  seedSource: '',
  skillsToTeach: [],
  skillsToLearn: [],
};

const User = {
  find(query: Record<string, unknown>) {
    const seedSourceFilter = query.seedSource as { $ne?: unknown } | undefined;
    const rows = [demoUser, realUser].filter(
      (user) =>
        user.role === query.role &&
        user.isBlocked === query.isBlocked &&
        (!seedSourceFilter || user.seedSource !== seedSourceFilter.$ne)
    );
    return {
      select() {
        return this;
      },
      sort() {
        return Promise.resolve(rows);
      },
    };
  },
};

mock.module(new URL('../config/db.ts', import.meta.url), {
  namedExports: {
    User,
    Skill: {},
    Review: {},
    ExchangeRequest: {},
    Report: {},
    Notification: {},
    isMongoConnected: () => false,
  },
});
mock.module(new URL('../middleware/auth.ts', import.meta.url), {
  namedExports: {
    requireAuth: (req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, {
        user: {
          userId: realUser._id,
          role: 'student',
          email: realUser.email,
          name: realUser.name,
          department: '',
          regNo: '',
          isBlocked: false,
        },
      });
      next();
    },
  },
});
mock.module(new URL('../middleware/upload.ts', import.meta.url), {
  namedExports: {
    uploadImage: { single: () => (_req: Request, _res: Response, next: NextFunction) => next() },
    safeDeleteUpload: () => undefined,
    validateMagicBytes: () => true,
  },
});
mock.module(new URL('../sockets/socketHandler.ts', import.meta.url), {
  namedExports: { emitToUser: () => undefined },
});

const { default: userRoutes } = await import('./userRoutes.ts');
const express = (await import('express')).default;

test('excludes JSON-seeded demo students from the peer directory', async (t) => {
  const app = express();
  app.use('/users', userRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(() => server.close());

  const address = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${address.port}/users`);
  assert.equal(response.status, 200);
  const { users } = (await response.json()) as { users: Array<{ name: string }> };
  assert.deepEqual(users.map((user) => user.name), ['Campus Student']);
});
