import { normalizeRegistration } from '../utils/registration.ts';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface DocRecord {
  _id: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  [key: string]: unknown;
}

type PopulateSpec = {
  path: string;
  select?: string;
};

type CollectionName =
  | 'users'
  | 'skills'
  | 'exchangeRequests'
  | 'friendRequests'
  | 'messages'
  | 'reviews'
  | 'stories'
  | 'reports'
  | 'notifications'
  | 'settings';

type StoreData = Record<CollectionName, DocRecord[]>;

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'skillswap-db.json');

const EMPTY_DB: StoreData = {
  users: [],
  skills: [],
  exchangeRequests: [],
  friendRequests: [],
  messages: [],
  reviews: [],
  stories: [],
  reports: [],
  notifications: [],
  settings: [],
};

function generateObjectId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(EMPTY_DB, null, 2), 'utf8');
      return structuredClone(EMPTY_DB);
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: parsed.users ?? [],
      skills: parsed.skills ?? [],
      exchangeRequests: parsed.exchangeRequests ?? [],
      friendRequests: parsed.friendRequests ?? [],
      messages: parsed.messages ?? [],
      reviews: parsed.reviews ?? [],
      stories: parsed.stories ?? [],
      reports: parsed.reports ?? [],
      notifications: parsed.notifications ?? [],
      settings: parsed.settings ?? [],
    };
  } catch {
    return structuredClone(EMPTY_DB);
  }
}

let memoryStore: StoreData = loadStore();

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(memoryStore, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist local store:', err);
  }
}

function pruneExpiredStories(): void {
  const now = Date.now();
  const before = memoryStore.stories.length;
  memoryStore.stories = memoryStore.stories.filter((s) => {
    if (!s.expiresAt) return true;
    return new Date(String(s.expiresAt)).getTime() > now;
  });
  if (memoryStore.stories.length !== before) {
    persistStore();
  }
}

function matchesCondition(docValue: unknown, condition: unknown): boolean {
  if (condition instanceof RegExp) {
    return condition.test(String(docValue ?? ''));
  }
  if (condition && typeof condition === 'object' && !Array.isArray(condition) && !(condition instanceof Date)) {
    const condObj = condition as Record<string, unknown>;
    if ('$regex' in condObj) {
      const flags = typeof condObj.$options === 'string' ? condObj.$options : '';
      const regex = new RegExp(String(condObj.$regex), flags);
      if (Array.isArray(docValue)) {
        return docValue.some((item) => regex.test(String(item)));
      }
      return regex.test(String(docValue ?? ''));
    }
    if ('$in' in condObj && Array.isArray(condObj.$in)) {
      const list = condObj.$in.map((v) => String(v));
      if (Array.isArray(docValue)) {
        return docValue.some((item) => list.includes(String(item)));
      }
      return list.includes(String(docValue));
    }
    if ('$nin' in condObj && Array.isArray(condObj.$nin)) {
      const list = condObj.$nin.map((v) => String(v));
      if (Array.isArray(docValue)) {
        return !docValue.some((item) => list.includes(String(item)));
      }
      return !list.includes(String(docValue));
    }
    if ('$ne' in condObj) {
      return String(docValue) !== String(condObj.$ne);
    }
    if ('$gt' in condObj || '$gte' in condObj || '$lt' in condObj || '$lte' in condObj) {
      const valTime = docValue instanceof Date ? docValue.getTime() : typeof docValue === 'string' && !Number.isNaN(Date.parse(docValue)) ? Date.parse(docValue) : Number(docValue);
      if ('$gt' in condObj) {
        const c = condObj.$gt instanceof Date ? condObj.$gt.getTime() : typeof condObj.$gt === 'string' ? Date.parse(condObj.$gt) : Number(condObj.$gt);
        if (!(valTime > c)) return false;
      }
      if ('$gte' in condObj) {
        const c = condObj.$gte instanceof Date ? condObj.$gte.getTime() : typeof condObj.$gte === 'string' ? Date.parse(condObj.$gte) : Number(condObj.$gte);
        if (!(valTime >= c)) return false;
      }
      if ('$lt' in condObj) {
        const c = condObj.$lt instanceof Date ? condObj.$lt.getTime() : typeof condObj.$lt === 'string' ? Date.parse(condObj.$lt) : Number(condObj.$lt);
        if (!(valTime < c)) return false;
      }
      if ('$lte' in condObj) {
        const c = condObj.$lte instanceof Date ? condObj.$lte.getTime() : typeof condObj.$lte === 'string' ? Date.parse(condObj.$lte) : Number(condObj.$lte);
        if (!(valTime <= c)) return false;
      }
      return true;
    }
  }

  if (Array.isArray(docValue)) {
    return docValue.some((item) => String(item) === String(condition));
  }
  if (condition === null) {
    return docValue === null || docValue === undefined;
  }
  return String(docValue) === String(condition);
}

function assertUniqueRegistration(next: DocRecord, previous?: DocRecord) {
  if (!next.registrationClaimed || next.regNo === previous?.regNo) return;
  if (memoryStore.users.some(user => user._id !== next._id &&
    normalizeRegistration(String(user.regNo || '')) === next.regNo)) {
    throw Object.assign(new Error('Duplicate registration'), { code: 11000, keyPattern: { regNo: 1 } });
  }
}

function matchesQuery(doc: DocRecord, query: Record<string, unknown>): boolean {
  for (const [key, val] of Object.entries(query)) {
    if (val === undefined) continue;
    if (key === '$or' && Array.isArray(val)) {
      const anyMatch = val.some((sub) => matchesQuery(doc, sub as Record<string, unknown>));
      if (!anyMatch) return false;
      continue;
    }
    if (key === '$and' && Array.isArray(val)) {
      const allMatch = val.every((sub) => matchesQuery(doc, sub as Record<string, unknown>));
      if (!allMatch) return false;
      continue;
    }
    if (!matchesCondition(doc[key], val)) {
      return false;
    }
  }
  return true;
}

function pickSelect(doc: DocRecord, selectStr?: string): DocRecord {
  if (!selectStr) return structuredClone(doc);
  const parts = selectStr.trim().split(/\s+/).filter(Boolean);
  const excludes = parts.filter((p) => p.startsWith('-')).map((p) => p.slice(1));
  const includes = parts.filter((p) => !p.startsWith('-'));

  const cloned = structuredClone(doc);
  if (includes.length > 0) {
    const out: DocRecord = { _id: cloned._id };
    for (const field of includes) {
      if (field in cloned) out[field] = cloned[field];
    }
    return out;
  }
  for (const field of excludes) {
    delete cloned[field];
  }
  return cloned;
}

function resolvePopulation(
  doc: DocRecord,
  populates: PopulateSpec[],
  refMap: Record<string, CollectionName>
): DocRecord {
  const result = structuredClone(doc);
  for (const pop of populates) {
    const targetCollection = refMap[pop.path];
    if (!targetCollection) continue;
    const rawVal = result[pop.path];
    if (!rawVal) continue;
    const targetDocs = memoryStore[targetCollection];
    if (Array.isArray(rawVal)) {
      result[pop.path] = rawVal
        .map((id) => {
          const found = targetDocs.find((d) => String(d._id) === String(id));
          return found ? pickSelect(found, pop.select) : null;
        })
        .filter(Boolean);
    } else {
      const found = targetDocs.find((d) => String(d._id) === String(rawVal));
      result[pop.path] = found ? pickSelect(found, pop.select) : null;
    }
  }
  return result;
}

function applyUpdate(doc: DocRecord, update: Record<string, unknown>): DocRecord {
  const next = structuredClone(doc);
  const now = new Date().toISOString();

  const applyPlain = (obj: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith('$')) continue;
      next[k] = v;
    }
  };

  applyPlain(update);

  if (update.$set && typeof update.$set === 'object') {
    for (const [k, v] of Object.entries(update.$set as Record<string, unknown>)) {
      next[k] = v;
    }
  }
  if (update.$inc && typeof update.$inc === 'object') {
    for (const [k, v] of Object.entries(update.$inc as Record<string, unknown>)) {
      next[k] = (Number(next[k]) || 0) + Number(v);
    }
  }
  if (update.$addToSet && typeof update.$addToSet === 'object') {
    for (const [k, v] of Object.entries(update.$addToSet as Record<string, unknown>)) {
      const arr = Array.isArray(next[k]) ? [...(next[k] as unknown[])] : [];
      if (!arr.some((item) => String(item) === String(v))) {
        arr.push(v);
      }
      next[k] = arr;
    }
  }
  if (update.$push && typeof update.$push === 'object') {
    for (const [k, v] of Object.entries(update.$push as Record<string, unknown>)) {
      const arr = Array.isArray(next[k]) ? [...(next[k] as unknown[])] : [];
      arr.push(v);
      next[k] = arr;
    }
  }
  if (update.$pull && typeof update.$pull === 'object') {
    for (const [k, v] of Object.entries(update.$pull as Record<string, unknown>)) {
      const arr = Array.isArray(next[k]) ? (next[k] as unknown[]) : [];
      next[k] = arr.filter((item) => String(item) !== String(v));
    }
  }
  next.updatedAt = now;
  return next;
}

class LocalQuery {
  private collection: CollectionName;
  private query: Record<string, unknown>;
  private refMap: Record<string, CollectionName>;
  private single: boolean;
  private populates: PopulateSpec[] = [];
  private sortSpec: Record<string, number> | null = null;
  private limitVal: number | null = null;
  private skipVal = 0;
  private selectStr?: string;

  constructor(
    collection: CollectionName,
    query: Record<string, unknown>,
    refMap: Record<string, CollectionName>,
    single = false
  ) {
    this.collection = collection;
    this.query = query;
    this.refMap = refMap;
    this.single = single;
  }

  populate(pathOrSpec: string | PopulateSpec, select?: string): this {
    if (typeof pathOrSpec === 'string') {
      this.populates.push({ path: pathOrSpec, select });
    } else {
      this.populates.push(pathOrSpec);
    }
    return this;
  }

  sort(spec: Record<string, number>): this {
    this.sortSpec = spec;
    return this;
  }

  limit(n: number): this {
    this.limitVal = n;
    return this;
  }

  skip(n: number): this {
    this.skipVal = n;
    return this;
  }

  select(str: string): this {
    this.selectStr = str;
    return this;
  }

  lean(): this {
    return this;
  }

  async exec(): Promise<DocRecord | DocRecord[] | null> {
    if (this.collection === 'stories') {
      pruneExpiredStories();
    }
    let items = memoryStore[this.collection].filter((d) => matchesQuery(d, this.query));

    if (this.sortSpec) {
      const entries = Object.entries(this.sortSpec);
      items = [...items].sort((a, b) => {
        for (const [field, dir] of entries) {
          const av = a[field];
          const bv = b[field];
          const cmp =
            typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av ?? '').localeCompare(String(bv ?? ''));
          if (cmp !== 0) return dir >= 0 ? cmp : -cmp;
        }
        return 0;
      });
    }

    if (this.skipVal > 0) {
      items = items.slice(this.skipVal);
    }
    if (this.limitVal !== null) {
      items = items.slice(0, this.limitVal);
    }

    const mapped = items.map((item) => {
      const selected = pickSelect(item, this.selectStr);
      return this.populates.length > 0 ? resolvePopulation(selected, this.populates, this.refMap) : selected;
    });

    if (this.single) {
      return mapped[0] ?? null;
    }
    return mapped;
  }

  then<TResult1 = DocRecord | DocRecord[] | null, TResult2 = never>(
    onfulfilled?: ((value: DocRecord | DocRecord[] | null) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

class LocalSingleQuery {
  private doc: DocRecord | null;
  private refMap: Record<string, CollectionName>;
  private populates: PopulateSpec[] = [];
  private selectStr?: string;

  constructor(doc: DocRecord | null, refMap: Record<string, CollectionName>) {
    this.doc = doc;
    this.refMap = refMap;
  }

  populate(pathOrSpec: string | PopulateSpec, select?: string): this {
    if (typeof pathOrSpec === 'string') {
      this.populates.push({ path: pathOrSpec, select });
    } else {
      this.populates.push(pathOrSpec);
    }
    return this;
  }

  select(str: string): this {
    this.selectStr = str;
    return this;
  }

  lean(): this {
    return this;
  }

  async exec(): Promise<DocRecord | null> {
    if (!this.doc) return null;
    const selected = pickSelect(this.doc, this.selectStr);
    return this.populates.length > 0
      ? resolvePopulation(selected, this.populates, this.refMap)
      : selected;
  }

  then<TResult1 = DocRecord | null, TResult2 = never>(
    onfulfilled?: ((value: DocRecord | null) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }
}

export class LocalCollection {
  private name: CollectionName;
  private refMap: Record<string, CollectionName>;
  private defaults: Record<string, unknown>;

  constructor(
    name: CollectionName,
    refMap: Record<string, CollectionName> = {},
    defaults: Record<string, unknown> = {}
  ) {
    this.name = name;
    this.refMap = refMap;
    this.defaults = defaults;
  }

  find(query: Record<string, unknown> = {}): LocalQuery {
    return new LocalQuery(this.name, query, this.refMap, false);
  }

  findOne(query: Record<string, unknown> = {}): LocalQuery {
    return new LocalQuery(this.name, query, this.refMap, true);
  }

  findById(id: string): LocalQuery {
    return new LocalQuery(this.name, { _id: String(id) }, this.refMap, true);
  }

  async create(input: Record<string, unknown> | Record<string, unknown>[]): Promise<DocRecord | DocRecord[]> {
    const now = new Date().toISOString();
    const makeDoc = (raw: Record<string, unknown>): DocRecord => {
      const base: DocRecord = {
        _id: raw._id ? String(raw._id) : generateObjectId(),
        ...structuredClone(this.defaults),
        ...structuredClone(raw),
        createdAt: raw.createdAt ? String(raw.createdAt) : now,
        updatedAt: raw.updatedAt ? String(raw.updatedAt) : now,
      };
      if (this.name === 'stories' && !base.expiresAt) {
        base.expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      }
      if (this.name === 'users' && typeof base.email === 'string') {
        base.email = base.email.toLowerCase().trim();
      }
      return base;
    };

    if (Array.isArray(input)) {
      const created = input.map(makeDoc);
      memoryStore[this.name].push(...created);
      persistStore();
      return structuredClone(created);
    }

    const doc = makeDoc(input);
    if (this.name === 'users') assertUniqueRegistration(doc);
    memoryStore[this.name].push(doc);
    persistStore();
    return structuredClone(doc);
  }

  findByIdAndUpdate(
    id: string,
    update: Record<string, unknown>,
    options: { new?: boolean } = {}
  ): LocalSingleQuery {
    const idx = memoryStore[this.name].findIndex((d) => String(d._id) === String(id));
    if (idx === -1) return new LocalSingleQuery(null, this.refMap);
    const prev = memoryStore[this.name][idx];
    const next = applyUpdate(prev, update);
    if (this.name === 'users') assertUniqueRegistration(next, prev);
    memoryStore[this.name][idx] = next;
    persistStore();
    return new LocalSingleQuery(structuredClone(options.new !== false ? next : prev), this.refMap);
  }

  async updateMany(query: Record<string, unknown>, update: Record<string, unknown>): Promise<{ modifiedCount: number }> {
    let modifiedCount = 0;
    memoryStore[this.name] = memoryStore[this.name].map((doc) => {
      if (matchesQuery(doc, query)) {
        modifiedCount++;
        return applyUpdate(doc, update);
      }
      return doc;
    });
    if (modifiedCount > 0) persistStore();
    return { modifiedCount };
  }

  async findByIdAndDelete(id: string): Promise<DocRecord | null> {
    const idx = memoryStore[this.name].findIndex((d) => String(d._id) === String(id));
    if (idx === -1) return null;
    const [removed] = memoryStore[this.name].splice(idx, 1);
    persistStore();
    return structuredClone(removed);
  }

  async deleteMany(query: Record<string, unknown> = {}): Promise<{ deletedCount: number }> {
    const before = memoryStore[this.name].length;
    memoryStore[this.name] = memoryStore[this.name].filter((d) => !matchesQuery(d, query));
    const deletedCount = before - memoryStore[this.name].length;
    if (deletedCount > 0) persistStore();
    return { deletedCount };
  }

  async countDocuments(query: Record<string, unknown> = {}): Promise<number> {
    if (this.name === 'stories') pruneExpiredStories();
    return memoryStore[this.name].filter((d) => matchesQuery(d, query)).length;
  }
}

export const localCollections = {
  User: new LocalCollection('users', {}, {
    role: 'student',
    passwordHash: '',
    oauthProvider: '',
    oauthId: '',
    department: 'Software Engineering',
    semester: 4,
    bio: '',
    avatarUrl: '',
    skillsToTeach: [],
    skillsToLearn: [],
    avgRating: 0,
    ratingCount: 0,
    allowCallsFrom: 'everyone',
    isOnline: false,
    isBlocked: false,
  }),
  Skill: new LocalCollection('skills', { owner: 'users' }, {
    description: '',
    level: 'Intermediate',
    tags: [],
  }),
  ExchangeRequest: new LocalCollection(
    'exchangeRequests',
    { sender: 'users', receiver: 'users' },
    {
      message: '',
      scheduledDate: '',
      scheduledTime: '',
      sessionMode: 'in-person',
      sessionLocation: '',
      status: 'pending',
    }
  ),
  FriendRequest: new LocalCollection(
    'friendRequests',
    { sender: 'users', receiver: 'users' },
    { status: 'pending' }
  ),
  Message: new LocalCollection(
    'messages',
    { sender: 'users', receiver: 'users' },
    {
      text: '',
      messageType: 'text',
      audioUrl: '',
      audioDuration: 0,
      fileUrl: '',
      fileName: '',
      fileSize: 0,
      callInfo: {},
      readAt: null,
    }
  ),
  Review: new LocalCollection('reviews', {
    reviewer: 'users',
    reviewee: 'users',
    exchangeRequest: 'exchangeRequests',
  }),
  Story: new LocalCollection('stories', { author: 'users', viewers: 'users' }, {
    text: '',
    imageUrl: '',
    bgTheme: 'indigo',
    viewers: [],
  }),
  Report: new LocalCollection(
    'reports',
    { reporter: 'users', targetUser: 'users', targetSkill: 'skills' },
    { targetSkill: null, status: 'open' }
  ),
  Notification: new LocalCollection('notifications', { user: 'users' }, {
    type: 'system',
    link: '/dashboard',
    isRead: false,
  }),
  AppSetting: new LocalCollection('settings'),
};
