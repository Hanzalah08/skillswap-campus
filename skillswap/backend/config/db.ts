import mongoose from 'mongoose';
import {
  MongooseUser,
  MongooseSkill,
  MongooseExchangeRequest,
  MongooseFriendRequest,
  MongooseMessage,
  MongooseReview,
  MongooseStory,
  MongooseReport,
  MongooseNotification,
  MongooseAppSetting,
} from '../models/schemas.ts';
import { localCollections, LocalCollection } from './localStore.ts';

let mongoConnected = false;

export async function connectDB(): Promise<{ mode: 'mongodb' | 'local' }> {
  const rawUri = process.env.MONGODB_URI?.trim() || '';
  const isValidMongoUri =
    rawUri.startsWith('mongodb://') || rawUri.startsWith('mongodb+srv://');

  if (!isValidMongoUri) {
    mongoConnected = false;
    console.log(
      '[SkillSwap DB] Running with persistent local store (.data/skillswap-db.json).'
    );
    return { mode: 'local' };
  }

  try {
    await mongoose.connect(rawUri, {
      serverSelectionTimeoutMS: 15000,
    });
    mongoConnected = true;
    console.log('[SkillSwap DB] Connected to MongoDB Atlas.');
    return { mode: 'mongodb' };
  } catch (err) {
    mongoConnected = false;
    const error = err as Error & { code?: string; cause?: Error };
    console.error('[SkillSwap DB] MongoDB connection failed; using persistent local store (.data/skillswap-db.json).');
    console.error(`[SkillSwap DB] ${error.name}${error.code ? ` (${error.code})` : ''}: ${error.message}`);
    if (error.cause?.message) console.error(`[SkillSwap DB] Cause: ${error.cause.message}`);
    return { mode: 'local' };
  }
}

export function isMongoConnected(): boolean {
  return mongoConnected && mongoose.connection.readyState === 1;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createModelProxy(mongooseModel: any, localCol: LocalCollection): any {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        const active = isMongoConnected() ? mongooseModel : localCol;
        const val = active[prop as keyof typeof active];
        if (typeof val === 'function') {
          return val.bind(active);
        }
        return val;
      },
    }
  );
}

export const User = createModelProxy(MongooseUser, localCollections.User);
export const Skill = createModelProxy(MongooseSkill, localCollections.Skill);
export const ExchangeRequest = createModelProxy(
  MongooseExchangeRequest,
  localCollections.ExchangeRequest
);
export const FriendRequest = createModelProxy(
  MongooseFriendRequest,
  localCollections.FriendRequest
);
export const Message = createModelProxy(MongooseMessage, localCollections.Message);
export const Review = createModelProxy(MongooseReview, localCollections.Review);
export const Story = createModelProxy(MongooseStory, localCollections.Story);
export const Report = createModelProxy(MongooseReport, localCollections.Report);
export const Notification = createModelProxy(MongooseNotification, localCollections.Notification);
export const AppSetting = createModelProxy(MongooseAppSetting, localCollections.AppSetting);
