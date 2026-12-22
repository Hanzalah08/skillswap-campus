import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { mock, test } from 'node:test';

const ownerId = '507f1f77bcf86cd799439011';
const friendId = '507f1f77bcf86cd799439012';
const strangerId = '507f1f77bcf86cd799439013';
const now = Date.now();

type TestStory = {
  _id: string;
  author: string;
  text: string;
  imageUrl: string;
  bgTheme: string;
  createdAt: Date;
  expiresAt: Date;
  viewers: string[];
};

const users = new Map([
  [ownerId, { _id: ownerId, name: 'Hanzalah', avatarUrl: '/hanzalah.png' }],
  [friendId, { _id: friendId, name: 'Sara', avatarUrl: '/sara.png' }],
  [strangerId, { _id: strangerId, name: 'Stranger', avatarUrl: '/stranger.png' }],
]);

let stories: TestStory[] = [];
let friendships: Array<{ sender: string; receiver: string; status: string }> = [];

function copyStory(story: TestStory): TestStory {
  return { ...story, viewers: [...story.viewers] };
}

function populatedStory(story: TestStory) {
  const fields = { ...copyStory(story), author: users.get(story.author) };
  const document = { $__: {}, _doc: fields };
  Object.defineProperties(document, {
    author: { get: () => fields.author },
    viewers: { get: () => fields.viewers },
    toObject: { value: () => fields },
    toJSON: { value: () => fields },
  });
  return document;
}

const Story = {
  find(query: {
    author?: { $in?: string[] };
    expiresAt?: { $gt?: Date };
  }) {
    const filtered = stories.filter((story) => {
      const ownerAllowed = !query.author?.$in || query.author.$in.includes(story.author);
      const unexpired = !query.expiresAt?.$gt || story.expiresAt > query.expiresAt.$gt;
      return ownerAllowed && unexpired;
    });
    return {
      populate() {
        return this;
      },
      sort() {
        return Promise.resolve(
          filtered
            .slice()
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .map(populatedStory)
        );
      },
    };
  },
  findById(id: string) {
    const story = stories.find((item) => item._id === id);
    return {
      populate() {
        return Promise.resolve(story ? populatedStory(story) : null);
      },
      then(resolve: (value: TestStory | null) => unknown, reject: (reason: unknown) => unknown) {
        return Promise.resolve(story ? copyStory(story) : null).then(resolve, reject);
      },
    };
  },
  async create(input: Omit<TestStory, '_id' | 'createdAt'>) {
    const story: TestStory = {
      ...input,
      _id: '507f1f77bcf86cd799439106',
      createdAt: new Date(),
      author: String(input.author),
      viewers: [...input.viewers],
    };
    stories.push(story);
    return copyStory(story);
  },
  async findByIdAndUpdate(id: string, update: { $addToSet: { viewers: string } }) {
    const story = stories.find((item) => item._id === id);
    if (!story) return null;
    if (!story.viewers.includes(update.$addToSet.viewers)) {
      story.viewers.push(update.$addToSet.viewers);
    }
    return copyStory(story);
  },
};

const FriendRequest = {
  async find(query: {
    status: string;
    $or: Array<{ sender?: string; receiver?: string }>;
  }) {
    return friendships.filter(
      (friendship) =>
        friendship.status === query.status &&
        query.$or.some(
          (condition) =>
            (!condition.sender || condition.sender === friendship.sender) &&
            (!condition.receiver || condition.receiver === friendship.receiver)
        )
    );
  },
};

const User = {
  find(query: { _id: { $in: string[] } }) {
    const matchedUsers = query._id.$in
      .map((id) => users.get(id))
      .filter((user): user is NonNullable<typeof user> => Boolean(user));
    return {
      select() {
        return Promise.resolve(matchedUsers);
      },
    };
  },
};

mock.module(new URL('../config/db.ts', import.meta.url), {
  namedExports: { Story, FriendRequest, User },
});
mock.module(new URL('../middleware/auth.ts', import.meta.url), {
  namedExports: {
    requireAuth: (req: Request, _res: Response, next: NextFunction) => {
      const userId = String(req.headers['x-test-user'] ?? '');
      Object.assign(req, {
        user: {
          userId,
          role: 'student',
          email: '',
          name: users.get(userId)?.name ?? '',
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
  namedExports: { uploadImage: { single: () => (_req: Request, _res: Response, next: NextFunction) => next() } },
});
mock.module(new URL('../sockets/socketHandler.ts', import.meta.url), {
  namedExports: { broadcastEvent: () => undefined },
});

const { default: storyRoutes } = await import('./storyRoutes.ts');
const express = (await import('express')).default;

function resetFixtures() {
  stories = [
    {
      _id: '507f1f77bcf86cd799439101',
      author: ownerId,
      text: 'Hanzalah older story',
      imageUrl: '',
      bgTheme: 'indigo',
      createdAt: new Date(now - 60 * 60 * 1000),
      expiresAt: new Date(now + 23 * 60 * 60 * 1000),
      viewers: [ownerId],
    },
    {
      _id: '507f1f77bcf86cd799439102',
      author: ownerId,
      text: 'Hanzalah newest story',
      imageUrl: '',
      bgTheme: 'indigo',
      createdAt: new Date(now - 30 * 60 * 1000),
      expiresAt: new Date(now + 23.5 * 60 * 60 * 1000),
      viewers: [ownerId, friendId, friendId],
    },
    {
      _id: '507f1f77bcf86cd799439103',
      author: strangerId,
      text: 'Private story',
      imageUrl: '',
      bgTheme: 'indigo',
      createdAt: new Date(now - 20 * 60 * 1000),
      expiresAt: new Date(now + 23 * 60 * 60 * 1000),
      viewers: [],
    },
    {
      _id: '507f1f77bcf86cd799439104',
      author: ownerId,
      text: 'Expired story',
      imageUrl: '',
      bgTheme: 'indigo',
      createdAt: new Date(now - 25 * 60 * 60 * 1000),
      expiresAt: new Date(now - 60 * 1000),
      viewers: [],
    },
    {
      _id: '507f1f77bcf86cd799439105',
      author: friendId,
      text: 'Sara story',
      imageUrl: '',
      bgTheme: 'indigo',
      createdAt: new Date(now - 10 * 60 * 1000),
      expiresAt: new Date(now + 23 * 60 * 60 * 1000),
      viewers: [],
    },
  ];
  friendships = [
    { sender: ownerId, receiver: friendId, status: 'accepted' },
    { sender: friendId, receiver: strangerId, status: 'pending' },
  ];
}

async function withStoriesServer(
  userId: string,
  run: (baseUrl: string) => Promise<void>,
  after: (fn: () => void) => void
) {
  const app = express();
  app.use(express.json());
  app.use('/stories', storyRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  after(() => server.close());
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/stories`;
  await run(`${baseUrl}|${userId}`);
}

function request(
  urlAndUser: string,
  path = '',
  method = 'GET',
  body?: Record<string, unknown>
) {
  const [baseUrl, userId] = urlAndUser.split('|');
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'x-test-user': userId,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test('a newly posted story is visible to an accepted friend without counting its owner', async (t) => {
  resetFixtures();
  await withStoriesServer(
    ownerId,
    async (url) => {
      const createResponse = await request(url, '', 'POST', { text: 'New update' });
      assert.equal(createResponse.status, 201);
      const { story: createdStory } = (await createResponse.json()) as {
        story: { _id: string; viewers: string[]; expiresAt: string };
      };
      assert.deepEqual(createdStory.viewers, []);
      assert.ok(new Date(createdStory.expiresAt).getTime() > Date.now());
      assert.deepEqual(stories.find((story) => story._id === createdStory._id)?.viewers, []);

      const friendUrl = url.replace(`|${ownerId}`, `|${friendId}`);
      const listResponse = await request(friendUrl);
      const { stories: visibleStories } = (await listResponse.json()) as {
        stories: Array<{ _id: string; viewCount: number }>;
      };
      const visibleStory = visibleStories.find((story) => story._id === createdStory._id);
      assert.ok(visibleStory);
      assert.equal(visibleStory.viewCount, 0);
    },
    (fn) => t.after(fn)
  );
});

test('lists only active own and accepted-friend stories, grouped newest-first', async (t) => {
  resetFixtures();
  await withStoriesServer(
    friendId,
    async (url) => {
      const response = await request(url);
      assert.equal(response.status, 200);
      const { stories: visibleStories } = (await response.json()) as {
        stories: Array<{
          _id: string;
          author: { _id: string; name: string; avatarUrl: string };
          hasViewed: boolean;
          viewCount: number;
        }>;
      };
      assert.deepEqual(
        visibleStories.map((story) => story._id),
        [
          '507f1f77bcf86cd799439105',
          '507f1f77bcf86cd799439102',
          '507f1f77bcf86cd799439101',
        ]
      );
      assert.equal(visibleStories[0].author.name, 'Sara');
      assert.equal(visibleStories[1].author.avatarUrl, '/hanzalah.png');
      assert.equal(visibleStories[1].hasViewed, true);
      assert.equal(visibleStories[1].viewCount, 1);
      assert.ok(visibleStories.every((story) => story._id !== '507f1f77bcf86cd799439103'));
      assert.ok(visibleStories.every((story) => story._id !== '507f1f77bcf86cd799439104'));

      const ownerUrl = url.replace(`|${friendId}`, `|${ownerId}`);
      const ownerResponse = await request(ownerUrl);
      const { stories: ownerStories } = (await ownerResponse.json()) as {
        stories: Array<{ _id: string }>;
      };
      assert.deepEqual(
        ownerStories.map((story) => story._id),
        [
          '507f1f77bcf86cd799439102',
          '507f1f77bcf86cd799439101',
          '507f1f77bcf86cd799439105',
        ]
      );

      const strangerUrl = url.replace(`|${friendId}`, `|${strangerId}`);
      const strangerResponse = await request(strangerUrl);
      const { stories: strangerStories } = (await strangerResponse.json()) as {
        stories: Array<{ _id: string }>;
      };
      assert.ok(strangerStories.every((story) => story._id !== '507f1f77bcf86cd799439102'));
    },
    (fn) => t.after(fn)
  );
});

test('counts one view per friend and never counts the owner', async (t) => {
  resetFixtures();
  stories[1].viewers = [];
  await withStoriesServer(
    friendId,
    async (url) => {
      const storyId = '/507f1f77bcf86cd799439102/view';
      const firstView = await request(url, storyId, 'POST');
      assert.equal(firstView.status, 200);
      assert.equal((await firstView.json() as { viewCount: number }).viewCount, 1);
      const secondView = await request(url, storyId, 'POST');
      assert.equal((await secondView.json() as { viewCount: number }).viewCount, 1);
      const refreshedResponse = await request(url);
      const { stories: refreshedStories } = (await refreshedResponse.json()) as {
        stories: Array<{ _id: string; viewCount: number }>;
      };
      assert.equal(
        refreshedStories.find((story) => story._id === '507f1f77bcf86cd799439102')?.viewCount,
        1
      );

      const ownerUrl = url.replace(`|${friendId}`, `|${ownerId}`);
      const ownerView = await request(ownerUrl, storyId, 'POST');
      assert.equal((await ownerView.json() as { viewCount: number }).viewCount, 1);
      assert.deepEqual(stories[1].viewers, [friendId]);

      const strangerUrl = url.replace(`|${friendId}`, `|${strangerId}`);
      const strangerView = await request(strangerUrl, storyId, 'POST');
      assert.equal(strangerView.status, 404);
    },
    (fn) => t.after(fn)
  );
});

test('only the owner can fetch a unique list of story viewers', async (t) => {
  resetFixtures();
  stories[1].viewers = [ownerId, friendId, friendId];
  await withStoriesServer(
    ownerId,
    async (url) => {
      const storyId = '/507f1f77bcf86cd799439102/viewers';
      const response = await request(url, storyId);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        viewCount: 1,
        viewers: [{ _id: friendId, name: 'Sara', avatarUrl: '/sara.png' }],
      });

      const friendUrl = url.replace(`|${ownerId}`, `|${friendId}`);
      const unauthorizedResponse = await request(friendUrl, storyId);
      assert.equal(unauthorizedResponse.status, 403);
    },
    (fn) => t.after(fn)
  );
});
