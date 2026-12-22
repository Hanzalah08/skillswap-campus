import { LoadError } from '../components/LoadError.tsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Sparkles,
  Star,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type {
  ExchangeRequest,
  FriendRequest,
  LeaderboardEntry,
  MatchResult,
  Skill,
} from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import { StoryBar } from '../components/StoryBar.tsx';
import { SwapRequestModal } from '../components/SwapRequestModal.tsx';
import { Avatar, Badge, Button, Card, EmptyState, Skeleton } from '../components/ui/index.tsx';
import { formatRelativeTime } from '../utils/format.ts';
import { getPeerId, hasValidPeerId } from '../utils/matches.ts';
import { hasDisplayName, normalizeMatchSkillFields, safeJoin } from '../utils/skillFields.ts';
import { normalizeSearchText } from '../utils/skillSearch.ts';

export default function DashboardPage() {
  const { user, updateLocalUser } = useAuth();
  const { socket, onlineMap } = useSocket();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [freshUser, setFreshUser] = useState<typeof user>(user);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [requests, setRequests] = useState<ExchangeRequest[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [friendBusyId, setFriendBusyId] = useState<string | null>(null);
  const [mySkills, setMySkills] = useState<Skill[]>([]);
  const [serverCompletedSwaps, setServerCompletedSwaps] = useState<number | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [swapTarget, setSwapTarget] = useState<MatchResult | null>(null);

  useEffect(() => {
    setFreshUser(user);
  }, [user]);

  const fetchDashboard = async () => {
    if (!user) return;
    if (loadFailed) setLoading(true);
    setLoadFailed(false);
    try {
      const [mRes, rRes, uRes, fRes, lbRes] = await Promise.all([
        api.get<{ matches: MatchResult[] }>('/matches'),
        api.get<{ requests: ExchangeRequest[] }>('/requests'),
        api.get<{
          user: NonNullable<typeof user>;
          skills: Skill[];
          completedSwapsCount: number;
        }>(`/users/${user._id}`),
        api.get<{ requests: FriendRequest[] }>('/friends'),
        api.get<{ leaderboard: LeaderboardEntry[] }>('/users/leaderboard'),
      ]);
      const fetchedMatches = Array.isArray(mRes.data.matches)
        ? mRes.data.matches
            .filter((match) => hasValidPeerId(match) && hasDisplayName(match.user || match))
            .map(normalizeMatchSkillFields)
        : [];
      setMatches(fetchedMatches);
      setRequests(rRes.data.requests || []);
      setMySkills(uRes.data.skills || []);
      setServerCompletedSwaps(
        typeof uRes.data.completedSwapsCount === 'number' ? uRes.data.completedSwapsCount : null
      );
      if (uRes.data.user) {
        setFreshUser(uRes.data.user);
        updateLocalUser(uRes.data.user);
      }
      setFriendRequests(fRes.data.requests || []);
      setLeaderboard(lbRes.data.leaderboard || []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [user?._id]);

  useEffect(() => {
    if (!socket) return;
    const onReqUpdate = () => fetchDashboard();
    socket.on('request:update', onReqUpdate);
    socket.on('friend:update', onReqUpdate);
    return () => {
      socket.off('request:update', onReqUpdate);
      socket.off('friend:update', onReqUpdate);
    };
  }, [socket]);

  const getFriendRelation = (peerId: string) => {
    const matching = friendRequests.filter(
      (fr) =>
        (fr.status === 'pending' || fr.status === 'accepted') &&
        ((String(fr.sender?._id) === user?._id && String(fr.receiver?._id) === peerId) ||
          (String(fr.receiver?._id) === user?._id && String(fr.sender?._id) === peerId))
    );
    const active = matching.find((fr) => fr.status === 'accepted') ?? matching[0];
    if (!active) return { state: 'none' as const, record: null };
    if (active.status === 'accepted') return { state: 'friends' as const, record: active };
    if (String(active.sender?._id) === user?._id) {
      return { state: 'pending_sent' as const, record: active };
    }
    return { state: 'pending_received' as const, record: active };
  };

  const handleSendFriendRequest = async (peerId: string) => {
    if (!peerId) {
      showToast('This peer profile is unavailable. Please refresh and try again.', 'error');
      return;
    }
    setFriendBusyId(peerId);
    try {
      const { data } = await api.post<{ request: FriendRequest }>('/friends', {
        receiverId: peerId,
      });
      setFriendRequests((prev) => [data.request, ...prev.filter((r) => r._id !== data.request._id)]);
      showToast('Friend request sent! Added to your Pending list.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
      fetchDashboard();
    } finally {
      setFriendBusyId(null);
    }
  };

  const handleAcceptFriend = async (requestId: string, peerId: string) => {
    setFriendBusyId(peerId);
    try {
      const { data } = await api.patch<{ request: FriendRequest }>(
        `/friends/${requestId}/status`,
        { status: 'accepted' }
      );
      setFriendRequests((prev) => prev.map((r) => (r._id === requestId ? data.request : r)));
      showToast('Friend request accepted!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setFriendBusyId(null);
    }
  };

  const activeUser = freshUser || user;
  const getRefId = (ref: unknown): string => {
    if (!ref) return '';
    if (typeof ref === 'string') return ref;
    if (typeof ref === 'object' && '_id' in ref) {
      return String((ref as { _id?: unknown })._id || '');
    }
    return '';
  };

  // Unify skills across user profile arrays and Skill directory modules (case-insensitive deduplication)
  const teachSkillSet = new Set<string>();
  const learnSkillSet = new Set<string>();
  const profileTeachSkills = Array.isArray(activeUser?.skillsToTeach) ? activeUser.skillsToTeach : [];
  const profileLearnSkills = Array.isArray(activeUser?.skillsToLearn) ? activeUser.skillsToLearn : [];
  for (const s of profileTeachSkills) {
    const clean = normalizeSearchText(s).toLowerCase();
    if (clean) teachSkillSet.add(clean);
  }
  for (const s of profileLearnSkills) {
    const clean = normalizeSearchText(s).toLowerCase();
    if (clean) learnSkillSet.add(clean);
  }
  for (const sk of mySkills) {
    if (!sk || typeof sk !== 'object') continue;
    const clean = normalizeSearchText(sk.name).toLowerCase();
    if (!clean) continue;
    if (sk.type === 'teach') teachSkillSet.add(clean);
    else learnSkillSet.add(clean);
  }
  const teachCount = teachSkillSet.size;
  const learnCount = learnSkillSet.size;
  const mySkillsCount = teachCount + learnCount;

  const pendingIncoming = requests.filter(
    (r) => r.status === 'pending' && getRefId(r.receiver) === user?._id
  ).length;
  const pendingOutgoing = requests.filter(
    (r) => r.status === 'pending' && getRefId(r.sender) === user?._id
  ).length;
  const activeSwaps = requests.filter((r) => r.status === 'accepted').length;
  const completedFromRequests = requests.filter((r) => r.status === 'completed').length;
  const completedSwaps =
    serverCompletedSwaps !== null
      ? Math.max(serverCompletedSwaps, completedFromRequests)
      : completedFromRequests;
  const pendingFriendsCount = friendRequests.filter((fr) => fr.status === 'pending').length;

  const upcomingSessions = [...requests]
    .filter((r) => (r.status === 'accepted' || r.status === 'pending') && Boolean(r.scheduledDate))
    .sort((a, b) => {
      const da = `${a.scheduledDate || ''} ${a.scheduledTime || '00:00'}`;
      const db = `${b.scheduledDate || ''} ${b.scheduledTime || '00:00'}`;
      return da.localeCompare(db);
    })
    .slice(0, 3);

  const ratingCount = Number(activeUser?.ratingCount) || 0;
  const avgRating = Number(activeUser?.avgRating) || 0;

  const kpiCards = [
    {
      label: 'My Listed Skills',
      value: mySkillsCount,
      sub: `${teachCount} teach · ${learnCount} learn`,
      icon: BookOpen,
      topBar: 'from-[var(--brand-fill,#6950D9)] to-indigo-500',
      iconBox: 'bg-indigo-50 text-[var(--brand-ink,#6950D9)] dark:bg-indigo-500/15 dark:text-violet-300',
    },
    {
      label: 'Active Swaps',
      value: activeSwaps,
      sub:
        pendingIncoming > 0 || pendingOutgoing > 0
          ? `${pendingIncoming} incoming · ${pendingOutgoing} sent pending`
          : '0 pending requests',
      icon: ArrowLeftRight,
      topBar: 'from-cyan-500 to-sky-500',
      iconBox: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300',
    },
    {
      label: 'Completed Swaps',
      value: completedSwaps,
      sub: completedSwaps === 1 ? '1 verified session' : 'Verified sessions',
      icon: CheckCircle2,
      topBar: 'from-emerald-500 to-teal-500',
      iconBox: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
    },
    {
      label: 'Peer Rating',
      value: avgRating > 0 && ratingCount > 0 ? avgRating.toFixed(1) : 'New',
      sub: `${ratingCount} ${ratingCount === 1 ? 'student review' : 'student reviews'}`,
      icon: Star,
      topBar: 'from-amber-500 to-orange-500',
      iconBox: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
    },
  ];

  if (loadFailed) return <AppShell><LoadError subject="your dashboard" retry={() => fetchDashboard()} /></AppShell>;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Welcome Banner */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-sm sm:p-6"
        >
          <div className="relative z-10 flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div>
              <p className="text-xs font-semibold text-[var(--brand-ink)]">
                {[user?.department, user?.semester && `Semester ${user.semester}`, user?.regNo || 'COMSATS Wah'].filter(Boolean).join(' \u00b7 ')}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
                Welcome back, {user?.name?.trim().split(/\s+/)[0] || 'student'}
              </h1>
              <p className="mt-1 max-w-xl text-sm text-[var(--text-secondary)]">
                {pendingIncoming > 0
                  ? `You have ${pendingIncoming} incoming swap request${pendingIncoming > 1 ? 's' : ''} waiting for your response.`
                  : 'Explore mutual skill matches across campus or generate a new study roadmap in AI Studio.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="primary"
                onClick={() => navigate('/ai-studio')}
              >
                <Sparkles className="h-4 w-4" />
                Open AI Studio
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/requests?section=friends')}
              >
                <Users className="h-4 w-4" />
                Friend Requests ({pendingFriendsCount})
              </Button>
            </div>
          </div>
        </motion.div>

        {/* Campus Stories */}
        <StoryBar />

        {/* 4 Vibrant KPI Stat Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {kpiCards.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.label}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.05 }}
              >
                <Card className="relative overflow-hidden p-4 h-full">
                  <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.topBar}`} />
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>{item.label}</span>
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${item.iconBox}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.sub}
                  </p>
                </Card>
              </motion.div>
            );
          })}
        </div>

        {/* Upcoming Scheduled Sessions Strip */}
        {upcomingSessions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-xs">
                  <Calendar className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Upcoming Scheduled Swaps
                  </h2>
                </div>
              </div>
              <Link
                to="/requests"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400"
              >
                View schedule
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {upcomingSessions.map((sess) => {
                const isIncoming = String(sess.receiver?._id) === user?._id;
                const peer = isIncoming ? sess.sender : sess.receiver;
                const mode = sess.sessionMode || 'in-person';
                const fallbackLabel =
                  mode === 'audio'
                    ? 'Audio Call'
                    : mode === 'video' || mode === 'online'
                    ? 'Video Call'
                    : mode === 'chat'
                    ? 'Chat Session'
                    : 'Campus Meetup';
                return (
                  <Card key={sess._id} hover onClick={() => navigate('/requests')} className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={peer?.avatarUrl} name={peer?.name} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {peer?.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {sess.offeredSkill} ↔ {sess.requestedSkill}
                          </p>
                        </div>
                      </div>
                      <Badge tone={sess.status === 'accepted' ? 'success' : 'warning'}>
                        {sess.status}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900/70 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Calendar className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
                        {sess.scheduledDate}
                        {sess.scheduledTime ? ` · ${sess.scheduledTime}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        {mode === 'audio' ? (
                          <Phone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : mode === 'video' || mode === 'online' ? (
                          <Video className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                        ) : mode === 'chat' ? (
                          <MessageSquare className="h-3.5 w-3.5 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
                        ) : (
                          <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {sess.sessionLocation || fallbackLabel}
                        </span>
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Bento Main Grid: Recommended Matches + Activity & Campus Leaderboard */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Top Matches */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Recommended Peer Matches
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ranked by overlap with your teaching and learning goals
                </p>
              </div>
              <Link
                to="/matches"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-28 w-full" />
                ))}
              </div>
            ) : matches.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="Add skills to unlock matches"
                description="Tell us what you can teach and want to learn so we can pair you with peers."
                action={<Button onClick={() => navigate('/skills')}>Add Your Skills</Button>}
              />
            ) : (
              <div className="space-y-3">
                {matches.slice(0, 4).map((m, idx) => {
                  const peerId = getPeerId(m);
                  const online = onlineMap[peerId] ?? m.user.isOnline;
                  const friendRel = getFriendRelation(peerId);
                  return (
                    <motion.div
                      key={peerId}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: idx * 0.04 }}
                    >
                      <Card className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <Link to={`/profile/${peerId}`} className="shrink-0">
                              <Avatar
                                src={m.user.avatarUrl}
                                name={m.name}
                                size="md"
                                isOnline={online}
                              />
                            </Link>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <Link
                                  to={`/profile/${peerId}`}
                                  className="text-sm font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate"
                                >
                                  {m.name}
                                </Link>
                                <span className="font-mono text-xs font-semibold text-[var(--brand-ink,#6950D9)] dark:text-violet-400 tabular-nums">
                                  {m.matchScore}% match
                                </span>
                                {m.isPerfectSwap && (
                                  <Badge tone="success">
                                    <ArrowLeftRight className="h-3 w-3" />
                                    Perfect swap
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {m.department} · Sem {m.semester}
                              </p>
                              <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                                <span className="font-medium">Teaches:</span>{' '}
                                {safeJoin(Array.isArray(m.canTeach) ? m.canTeach.slice(0, 3) : [], ', ') ||
                                  'General mentoring'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                          {friendRel.state === 'none' && (
                            <Button
                              size="sm"
                              variant="outline"
                              loading={friendBusyId === peerId}
                              disabled={!peerId}
                              onClick={() => handleSendFriendRequest(peerId)}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Add Friend
                            </Button>
                          )}
                          {friendRel.state === 'pending_sent' && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => navigate('/requests?section=friends')}
                            >
                              <Clock className="h-3.5 w-3.5 text-amber-500" />
                              Pending
                            </Button>
                          )}
                          {friendRel.state === 'pending_received' && friendRel.record && (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={friendBusyId === peerId}
                              disabled={!peerId}
                              onClick={() => handleAcceptFriend(friendRel.record!._id, peerId)}
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Accept
                            </Button>
                          )}
                          {friendRel.state === 'friends' && (
                            <Badge tone="success" className="mr-auto">
                              <UserCheck className="h-3 w-3" />
                              Friends
                            </Badge>
                          )}

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!peerId}
                            onClick={() => navigate(`/chat?user=${peerId}`)}
                          >
                            Message
                          </Button>
                          <Button size="sm" onClick={() => setSwapTarget(m)}>
                            Request Swap
                          </Button>
                        </div>
                      </Card>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Recent Swap Requests + Campus Mentor Leaderboard */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Recent Exchange Activity
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Latest incoming and outgoing requests
                  </p>
                </div>
                <Link
                  to="/requests"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400"
                >
                  Manage
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((k) => (
                    <Skeleton key={k} className="h-24 w-full" />
                  ))}
                </div>
              ) : requests.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-6 w-6" />}
                  title="No swap requests yet"
                  description="Send your first skill exchange request from Smart Matches."
                  action={<Button onClick={() => navigate('/matches')}>Find Partners</Button>}
                />
              ) : (
                <div className="space-y-3">
                  {requests.slice(0, 3).map((req) => {
                    const isIncoming = String(req.receiver?._id) === user?._id;
                    const peer = isIncoming ? req.sender : req.receiver;
                    const tone =
                      req.status === 'completed'
                        ? 'success'
                        : req.status === 'accepted'
                        ? 'primary'
                        : req.status === 'pending'
                        ? 'warning'
                        : 'neutral';

                    return (
                      <Card key={req._id} className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={peer?.avatarUrl} name={peer?.name} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                                {peer?.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {isIncoming ? 'Incoming' : 'Sent'} · {formatRelativeTime(req.updatedAt)}
                              </p>
                            </div>
                          </div>
                          <Badge tone={tone}>{req.status}</Badge>
                        </div>
                        <p className="mt-2.5 text-xs text-slate-700 dark:text-slate-300">
                          {req.offeredSkill} <span className="text-slate-400">↔</span>{' '}
                          {req.requestedSkill}
                        </p>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Campus Mentor Leaderboard */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-fuchsia-500 text-white shadow-xs">
                    <Trophy className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Campus Mentor Leaderboard
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Top mentors by swaps, ratings & skills
                    </p>
                  </div>
                </div>
              </div>

              {loading ? (
                <Skeleton className="h-44 w-full" />
              ) : leaderboard.length === 0 ? (
                <Card className="p-4 text-xs text-slate-500 dark:text-slate-400">
                  Complete skill swaps to climb the COMSATS Wah mentor leaderboard.
                </Card>
              ) : (
                <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800/80">
                  {leaderboard.slice(0, 5).map((entry, idx) => {
                    const topBadge = entry.badges[0];
                    const rankColors = [
                      'bg-gradient-to-br from-amber-400 to-orange-500 text-white',
                      'bg-gradient-to-br from-slate-300 to-slate-500 text-white',
                      'bg-gradient-to-br from-amber-600 to-amber-800 text-white',
                    ];
                    return (
                      <Link
                        key={entry.user._id}
                        to={`/profile/${entry.user._id}`}
                        className="flex items-center justify-between gap-3 p-3.5 transition-colors hover:bg-indigo-50/40 dark:hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                              rankColors[idx] ||
                              'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <Avatar
                            src={entry.user.avatarUrl}
                            name={entry.user.name}
                            size="sm"
                            isOnline={onlineMap[entry.user._id] ?? entry.user.isOnline}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {entry.user.name}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {entry.user.department} · {entry.completedSwaps} swaps
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {topBadge && (
                            <Badge tone={topBadge.tone} className="hidden sm:inline-flex">
                              <Award className="h-3 w-3" />
                              {topBadge.label}
                            </Badge>
                          )}
                          <span className="font-mono text-xs font-bold text-[var(--brand-ink,#6950D9)] dark:text-violet-400 tabular-nums">
                            {entry.points} pts
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </Card>
              )}
            </div>
          </div>
        </div>
      </div>

      <SwapRequestModal
        open={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        partner={swapTarget?.user || null}
        defaultOffered={swapTarget?.iCanTeach?.[0]}
        defaultRequested={swapTarget?.iCanLearn?.[0]}
        onSuccess={fetchDashboard}
      />
    </AppShell>
  );
}
