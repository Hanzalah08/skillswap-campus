import mongoose, { Schema } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: '' },
    oauthProvider: { type: String, enum: ['', 'google', 'facebook', 'twitter'], default: '' },
    oauthId: { type: String, default: '' },
    role: { type: String, enum: ['student', 'admin'], default: 'student' },
    regNo: { type: String, trim: true, default: '' },
    registrationClaimed: { type: Boolean, select: false },
    department: { type: String, trim: true, default: 'Software Engineering' },
    semester: { type: Number, min: 1, max: 12, default: 4 },
    bio: { type: String, default: '', maxlength: 600 },
    avatarUrl: { type: String, default: '' },
    skillsToTeach: { type: [String], default: [] },
    skillsToLearn: { type: [String], default: [] },
    avgRating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    allowCallsFrom: { type: String, enum: ['everyone', 'friends'], default: 'everyone' },
    isOnline: { type: Boolean, default: false },
    lastSeen: { type: Date, default: Date.now },
    isBlocked: { type: Boolean, default: false },
    seedSource: { type: String, default: '' },
  },
  { timestamps: true }
);
// Legacy duplicates remain editable. Enforce uniqueness for new and corrected registrations.
userSchema.index(
  { department: 1, regNo: 1 },
  { unique: true, partialFilterExpression: { registrationClaimed: true } }
);
userSchema.index({ name: 'text', department: 'text', regNo: 'text' });

const skillSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    category: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: '', maxlength: 500 },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Intermediate' },
    type: { type: String, enum: ['teach', 'learn'], required: true, index: true },
    tags: { type: [String], default: [] },
  },
  { timestamps: true }
);

const exchangeRequestSchema = new Schema(
  {
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    receiver: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    offeredSkill: { type: String, required: true, trim: true },
    requestedSkill: { type: String, required: true, trim: true },
    message: { type: String, default: '', maxlength: 500 },
    scheduledDate: { type: String, default: '' },
    scheduledTime: { type: String, default: '' },
    sessionMode: {
      type: String,
      enum: ['in-person', 'online', 'audio', 'video', 'chat'],
      default: 'in-person',
    },
    sessionLocation: { type: String, default: '', maxlength: 140 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'completed', 'cancelled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true }
);

const messageSchema = new Schema(
  {
    conversationId: { type: String, required: true, index: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    receiver: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    text: { type: String, default: '', trim: true, maxlength: 2000 },
    messageType: { type: String, enum: ['text', 'voice', 'file', 'call'], default: 'text' },
    audioUrl: { type: String, default: '' },
    audioDuration: { type: Number, default: 0 },
    fileUrl: { type: String, default: '' },
    fileName: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    fileData: { type: Buffer, default: undefined, select: false },
    fileMimeType: { type: String, default: '' },
    callInfo: {
      callType: { type: String, enum: ['audio', 'video'], default: 'audio' },
      status: { type: String, enum: ['completed', 'missed', 'declined'], default: 'completed' },
      duration: { type: Number, default: 0 },
    },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const friendRequestSchema = new Schema(
  {
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    receiver: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true }
);

const reviewSchema = new Schema(
  {
    reviewer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reviewee: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    exchangeRequest: { type: Schema.Types.ObjectId, ref: 'ExchangeRequest', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: '', trim: true, maxlength: 600 },
  },
  { timestamps: true }
);
reviewSchema.index({ exchangeRequest: 1, reviewer: 1 }, { unique: true });

const storySchema = new Schema(
  {
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    text: { type: String, default: '', trim: true, maxlength: 280 },
    imageUrl: { type: String, default: '' },
    bgTheme: { type: String, default: 'indigo' },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
    viewers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetUser: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetSkill: { type: Schema.Types.ObjectId, ref: 'Skill', default: null },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ['open', 'resolved'], default: 'open', index: true },
  },
  { timestamps: true }
);

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: [
        'request',
        'accepted',
        'rejected',
        'completed',
        'message',
        'review',
        'friend_request',
        'friend_accepted',
        'call_missed',
        'system',
      ],
      default: 'system',
    },
    text: { type: String, required: true, trim: true },
    link: { type: String, default: '/dashboard' },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

const appSettingSchema = new Schema(
  {
    _id: { type: String, required: true },
    groqModel: { type: String, default: '' },
  },
  { timestamps: true }
);

export const MongooseUser = mongoose.models.User || mongoose.model('User', userSchema);
export const MongooseSkill = mongoose.models.Skill || mongoose.model('Skill', skillSchema);
export const MongooseExchangeRequest =
  mongoose.models.ExchangeRequest || mongoose.model('ExchangeRequest', exchangeRequestSchema);
export const MongooseMessage = mongoose.models.Message || mongoose.model('Message', messageSchema);
export const MongooseFriendRequest =
  mongoose.models.FriendRequest || mongoose.model('FriendRequest', friendRequestSchema);
export const MongooseReview = mongoose.models.Review || mongoose.model('Review', reviewSchema);
export const MongooseStory = mongoose.models.Story || mongoose.model('Story', storySchema);
export const MongooseReport = mongoose.models.Report || mongoose.model('Report', reportSchema);
export const MongooseNotification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
export const MongooseAppSetting =
  mongoose.models.AppSetting || mongoose.model('AppSetting', appSettingSchema);
