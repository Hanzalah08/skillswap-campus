export type UserRole = 'student' | 'admin';

export interface EarnedBadge {
  id: string;
  label: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  description: string;
}

export interface User {
  _id: string;
  id?: string;
  name: string;
  fullName?: string;
  email: string;
  role: UserRole;
  regNo: string;
  department: string;
  semester: number;
  bio: string;
  avatarUrl: string;
  skillsToTeach: string[];
  skillsToLearn: string[];
  teachSkills?: string[];
  learnSkills?: string[];
  canTeach?: string[];
  wantsToLearn?: string[];
  avgRating: number;
  ratingCount: number;
  rating?: number;
  reviewCount?: number;
  allowCallsFrom?: 'everyone' | 'friends';
  isOnline: boolean;
  lastSeen: string;
  isBlocked: boolean;
  createdAt?: string;
}

export interface LeaderboardEntry {
  user: User;
  completedSwaps: number;
  points: number;
  badges: EarnedBadge[];
}

export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type SkillType = 'teach' | 'learn';

export interface Skill {
  _id: string;
  owner: User | string;
  name: string;
  category: string;
  description: string;
  level: SkillLevel;
  type: SkillType;
  tags: string[];
  createdAt: string;
}

export type ExchangeStatus = 'pending' | 'accepted' | 'rejected' | 'completed' | 'cancelled';
export type SessionMode = 'in-person' | 'online' | 'audio' | 'video' | 'chat';

export interface ExchangeRequest {
  _id: string;
  sender: User;
  receiver: User;
  offeredSkill: string;
  requestedSkill: string;
  message: string;
  scheduledDate?: string;
  scheduledTime?: string;
  sessionMode?: SessionMode;
  sessionLocation?: string;
  status: ExchangeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  _id: string;
  conversationId: string;
  sender: User | string;
  receiver: User | string;
  text: string;
  messageType?: 'text' | 'voice' | 'file' | 'call';
  audioUrl?: string;
  audioDuration?: number;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  callInfo?: {
    callType?: 'audio' | 'video';
    status?: 'completed' | 'missed' | 'declined';
    duration?: number;
  };
  readAt: string | null;
  createdAt: string;
  tempId?: string;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface FriendRequest {
  _id: string;
  sender: User;
  receiver: User;
  status: FriendRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  conversationId: string;
  partner: User;
  lastMessage: ChatMessage;
  unreadCount: number;
}

export interface Review {
  _id: string;
  reviewer: User;
  reviewee: string;
  exchangeRequest: { _id: string; offeredSkill: string; requestedSkill: string } | string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Story {
  _id: string;
  author: User;
  text: string;
  imageUrl: string;
  bgTheme: 'indigo' | 'emerald' | 'violet' | 'amber' | 'slate';
  expiresAt: string;
  viewers: string[];
  hasViewed?: boolean;
  viewCount?: number;
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  user: string;
  type:
    | 'request'
    | 'accepted'
    | 'rejected'
    | 'completed'
    | 'message'
    | 'review'
    | 'friend_request'
    | 'friend_accepted'
    | 'call_missed'
    | 'system';
  text: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export interface MatchResult {
  id: string;
  _id: string;
  name: string;
  fullName: string;
  regNo: string;
  department: string;
  semester: number;
  rating: number;
  reviewCount: number;
  canTeach: string[];
  wantsToLearn: string[];
  teachSkills: string[];
  learnSkills: string[];
  skillsToTeach: string[];
  skillsToLearn: string[];
  user: User;
  matchScore: number;
  isPerfectSwap: boolean;
  iCanLearn: string[];
  iCanTeach: string[];
  reviewRequestId: string | null;
  hasRatedPeer: boolean;
}

export interface ReportItem {
  _id: string;
  reporter: User;
  targetUser: User;
  targetSkill?: { _id: string; name: string; category: string } | null;
  reason: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface AdminStats {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    totalSkills: number;
    totalExchanges: number;
    completedSwaps: number;
    avgRating: number;
    openReports: number;
    activeStories: number;
  };
  categories: Array<{ name: string; count: number }>;
  departments: Array<{ name: string; count: number }>;
  statusBreakdown: Array<{ status: string; count: number }>;
  recentActivity: Array<{
    _id: string;
    type: string;
    summary: string;
    status: string;
    updatedAt: string;
  }>;
}
