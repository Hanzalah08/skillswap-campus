import { LoadError } from '../components/LoadError.tsx';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Star,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useCall } from '../context/CallContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { ExchangeRequest, FriendRequest, SessionMode } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Rating,
  Skeleton,
  Tabs,
  Textarea,
} from '../components/ui/index.tsx';
import { formatRelativeTime } from '../utils/format.ts';

type SectionType = 'swaps' | 'friends';
type SwapTabFilter = 'pending' | 'accepted' | 'completed' | 'history';
type FriendTabFilter = 'pending' | 'friends';

export default function RequestsPage() {
  const { user } = useAuth();
  const { startCall } = useCall();
  const { socket, onlineMap } = useSocket();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSection: SectionType =
    searchParams.get('section') === 'friends' ? 'friends' : 'swaps';

  const [section, setSection] = useState<SectionType>(initialSection);
  const [swapTab, setSwapTab] = useState<SwapTabFilter>('pending');
  const [friendTab, setFriendTab] = useState<FriendTabFilter>('pending');

  const [requests, setRequests] = useState<ExchangeRequest[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [reviewedIds, setReviewedIds] = useState<string[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Review Modal state
  const [reviewSwap, setReviewSwap] = useState<ExchangeRequest | null>(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Schedule Modal state
  const [scheduleSwap, setScheduleSwap] = useState<ExchangeRequest | null>(null);
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('15:00');
  const [schedMode, setSchedMode] = useState<SessionMode>('in-person');
  const [schedLocation, setSchedLocation] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Unfriend confirmation
  const [unfriendTarget, setUnfriendTarget] = useState<{ id: string; name: string } | null>(null);
  const [unfriending, setUnfriending] = useState(false);

  useEffect(() => {
    const paramSection = searchParams.get('section');
    if (paramSection === 'friends') {
      setSection('friends');
    } else if (paramSection === 'swaps') {
      setSection('swaps');
    }
  }, [searchParams]);

  const handleSectionChange = (next: SectionType) => {
    setSection(next);
    setSearchParams(next === 'friends' ? { section: 'friends' } : {});
  };

  const loadData = async () => {
    if (loadFailed) setLoading(true);
    setLoadFailed(false);
    try {
      const [reqRes, revRes, friendRes] = await Promise.all([
        api.get<{ requests: ExchangeRequest[] }>('/requests'),
        api.get<{ reviewedRequestIds: string[] }>('/reviews/mine'),
        api.get<{ requests: FriendRequest[] }>('/friends'),
      ]);
      setRequests(reqRes.data.requests || []);
      setReviewedIds(revRes.data.reviewedRequestIds || []);
      setFriendRequests(friendRes.data.requests || []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => loadData();
    socket.on('request:update', onUpdate);
    socket.on('friend:update', onUpdate);
    return () => {
      socket.off('request:update', onUpdate);
      socket.off('friend:update', onUpdate);
    };
  }, [socket]);

  const handleSwapStatusChange = async (
    id: string,
    status: 'accepted' | 'rejected' | 'cancelled' | 'completed'
  ) => {
    setBusyId(id);
    try {
      const { data } = await api.patch<{ request: ExchangeRequest }>(`/requests/${id}/status`, {
        status,
      });
      setRequests((prev) => prev.map((r) => (r._id === id ? data.request : r)));
      if (status === 'completed') {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
        showToast('Skill exchange marked completed! You can now leave a review.', 'success');
      } else {
        showToast(`Request ${status}.`, 'info');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const DEFAULT_SCHEDULE_LOCATIONS: Record<'in-person' | 'audio' | 'video' | 'chat', string> = {
    'in-person': 'CS Block / Central Library',
    audio: 'SkillSwap Audio Call',
    video: 'SkillSwap Video Room',
    chat: 'SkillSwap Chat Thread',
  };

  const handleSchedModeChange = (nextMode: 'in-person' | 'audio' | 'video' | 'chat') => {
    setSchedMode(nextMode);
    const defaults = Object.values(DEFAULT_SCHEDULE_LOCATIONS);
    if (!schedLocation.trim() || defaults.includes(schedLocation.trim())) {
      setSchedLocation(DEFAULT_SCHEDULE_LOCATIONS[nextMode]);
    }
  };

  const openScheduleModal = (req: ExchangeRequest) => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const initialMode = req.sessionMode || 'in-person';
    const mappedMode: 'in-person' | 'audio' | 'video' | 'chat' =
      initialMode === 'online' ? 'video' : initialMode;
    setScheduleSwap(req);
    setSchedDate(req.scheduledDate || tomorrow);
    setSchedTime(req.scheduledTime || '15:00');
    setSchedMode(initialMode);
    setSchedLocation(req.sessionLocation || DEFAULT_SCHEDULE_LOCATIONS[mappedMode]);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleSwap) return;
    setSavingSchedule(true);
    try {
      const { data } = await api.patch<{ request: ExchangeRequest }>(
        `/requests/${scheduleSwap._id}/schedule`,
        {
          scheduledDate: schedDate,
          scheduledTime: schedTime,
          sessionMode: schedMode,
          sessionLocation: schedLocation.trim(),
        }
      );
      setRequests((prev) => prev.map((r) => (r._id === scheduleSwap._id ? data.request : r)));
      showToast('Session time & venue updated!', 'success');
      setScheduleSwap(null);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleFriendStatusChange = async (
    id: string,
    status: 'accepted' | 'rejected' | 'cancelled'
  ) => {
    setBusyId(id);
    try {
      const { data } = await api.patch<{ request: FriendRequest }>(`/friends/${id}/status`, {
        status,
      });
      setFriendRequests((prev) => prev.map((fr) => (fr._id === id ? data.request : fr)));
      if (status === 'accepted') {
        confetti({ particleCount: 45, spread: 50, origin: { y: 0.75 } });
        showToast('Friend request accepted!', 'success');
      } else if (status === 'rejected') {
        showToast('Friend request declined.', 'info');
      } else {
        showToast('Friend request cancelled.', 'info');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnfriend = async () => {
    if (!unfriendTarget) return;
    setUnfriending(true);
    try {
      await api.delete(`/friends/${unfriendTarget.id}`);
      setFriendRequests((prev) => prev.filter((fr) => fr._id !== unfriendTarget.id));
      showToast(`Removed ${unfriendTarget.name} from friends.`, 'info');
      setUnfriendTarget(null);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setUnfriending(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewSwap) return;
    setSubmittingReview(true);
    try {
      await api.post('/reviews', {
        exchangeRequestId: reviewSwap._id,
        rating: ratingVal,
        comment: comment.trim(),
      });
      setReviewedIds((prev) => [...prev, reviewSwap._id]);
      showToast('Review published! Thank you for building campus trust.', 'success');
      setReviewSwap(null);
      setComment('');
      setRatingVal(5);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const swapCounts = {
    pending: requests.filter((r) => r.status === 'pending').length,
    accepted: requests.filter((r) => r.status === 'accepted').length,
    completed: requests.filter((r) => r.status === 'completed').length,
    history: requests.filter((r) => r.status === 'rejected' || r.status === 'cancelled').length,
  };

  const filteredSwaps = requests.filter((r) => {
    if (swapTab === 'history') return r.status === 'rejected' || r.status === 'cancelled';
    return r.status === swapTab;
  });

  const pendingFriendRequests = friendRequests.filter((fr) => fr.status === 'pending');
  const incomingPendingFriends = pendingFriendRequests.filter(
    (fr) => String(fr.receiver?._id) === user?._id
  );
  const sentPendingFriends = pendingFriendRequests.filter(
    (fr) => String(fr.sender?._id) === user?._id
  );
  const acceptedFriends = friendRequests.filter((fr) => fr.status === 'accepted');

  if (loadFailed) return <AppShell><LoadError subject="requests" retry={() => loadData()} /></AppShell>;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {section === 'friends' ? 'Friend Requests & Campus Friends' : 'Skill Exchange Requests'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {section === 'friends'
                ? 'View pending sent and incoming friend requests, accept peers, and start chats or calls.'
                : 'Schedule study slots, track active swaps, and publish verified peer reviews.'}
            </p>
          </div>
          <Button onClick={() => navigate('/matches')}>
            {section === 'friends' ? (
              <>
                <UserPlus className="h-4 w-4" />
                Find Students
              </>
            ) : (
              'Find New Partners'
            )}
          </Button>
        </div>

        {/* Section Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            layoutId="requests-main-section"
            value={section}
            onChange={handleSectionChange}
            items={[
              { id: 'swaps', label: 'Skill Swaps', count: swapCounts.pending },
              { id: 'friends', label: 'Friend Requests', count: pendingFriendRequests.length },
            ]}
          />
        </div>

        {section === 'swaps' ? (
          <>
            <Tabs
              layoutId="requests-status-tabs"
              value={swapTab}
              onChange={setSwapTab}
              items={[
                { id: 'pending', label: 'Pending', count: swapCounts.pending },
                { id: 'accepted', label: 'Accepted', count: swapCounts.accepted },
                { id: 'completed', label: 'Completed', count: swapCounts.completed },
                { id: 'history', label: 'Declined / Cancelled', count: swapCounts.history },
              ]}
            />

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-32 w-full" />
                ))}
              </div>
            ) : filteredSwaps.length === 0 ? (
              <EmptyState
                icon={<ArrowLeftRight className="h-6 w-6" />}
                title={`No ${swapTab} swap requests`}
                description="Browse Smart Matches to propose and schedule a peer skill exchange."
                action={<Button onClick={() => navigate('/matches')}>Explore Matches</Button>}
              />
            ) : (
              <div className="space-y-4">
                {filteredSwaps.map((req, idx) => {
                  const isIncoming = String(req.receiver?._id) === user?._id;
                  const peer = isIncoming ? req.sender : req.receiver;
                  const alreadyReviewed = reviewedIds.includes(req._id);

                  const badgeTone =
                    req.status === 'completed'
                      ? 'success'
                      : req.status === 'accepted'
                      ? 'primary'
                      : req.status === 'pending'
                      ? 'warning'
                      : 'neutral';

                  const modeLabel =
                    req.sessionMode === 'audio'
                      ? 'Audio Call'
                      : req.sessionMode === 'video' || req.sessionMode === 'online'
                      ? 'Video Call'
                      : req.sessionMode === 'chat'
                      ? 'Chat Session'
                      : 'Campus Meetup';

                  return (
                    <motion.div
                      key={req._id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: Math.min(idx * 0.04, 0.2) }}
                    >
                      <Card className="p-5 sm:p-6">
                        {/* Header: Peer Identity + Status */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <Link to={`/profile/${peer?._id}`} className="shrink-0">
                              <Avatar
                                src={peer?.avatarUrl}
                                name={peer?.name}
                                size="md"
                                isOnline={peer?.isOnline}
                              />
                            </Link>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <Link
                                  to={`/profile/${peer?._id}`}
                                  className="text-base font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate"
                                >
                                  {peer?.name}
                                </Link>
                                {peer?.department && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                    · {peer.department}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {isIncoming ? 'Incoming request' : 'Sent by you'} ·{' '}
                                {formatRelativeTime(req.createdAt)}
                              </p>
                            </div>
                          </div>

                          <Badge tone={badgeTone} className="capitalize shrink-0">
                            {req.status === 'pending' && <Clock className="h-3 w-3" />}
                            {req.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                            {req.status}
                          </Badge>
                        </div>

                        {/* Skill Exchange Pair & Scheduled Slot */}
                        <div className="mt-4 rounded-xl bg-slate-50/85 px-4 py-3 dark:bg-slate-900/60">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {isIncoming ? 'Peer offers to teach' : 'You teach'}
                              </p>
                              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                                {req.offeredSkill}
                              </p>
                            </div>

                            <div className="hidden sm:flex h-7 w-7 items-center justify-center rounded-full bg-white text-[var(--brand-ink,#6950D9)] shadow-2xs ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-violet-400 dark:ring-slate-700">
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            </div>

                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {isIncoming ? 'Requests to learn' : 'You learn'}
                              </p>
                              <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                                {req.requestedSkill}
                              </p>
                            </div>
                          </div>

                          {req.scheduledDate && (
                            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-slate-200/70 pt-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
                              <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-violet-300 tabular-nums">
                                <Calendar className="h-3.5 w-3.5 shrink-0" />
                                {req.scheduledDate}
                                {req.scheduledTime ? ` at ${req.scheduledTime}` : ''}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                {req.sessionMode === 'audio' ? (
                                  <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                ) : req.sessionMode === 'video' || req.sessionMode === 'online' ? (
                                  <Video className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
                                ) : req.sessionMode === 'chat' ? (
                                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-fuchsia-600 dark:text-fuchsia-400" />
                                ) : (
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                )}
                                <span>{req.sessionLocation || modeLabel}</span>
                              </span>
                            </div>
                          )}
                        </div>

                        {req.message && (
                          <p className="mt-3.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            “{req.message}”
                          </p>
                        )}

                        {/* Action Toolbar */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
                          <div className="flex flex-wrap items-center gap-2">
                            {peer && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigate(`/chat?user=${peer._id}`)}
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                Chat
                              </Button>
                            )}

                            {(req.status === 'pending' || req.status === 'accepted') && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openScheduleModal(req)}
                              >
                                <Calendar className="h-3.5 w-3.5" />
                                {req.scheduledDate ? 'Reschedule' : 'Schedule'}
                              </Button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {req.status === 'pending' && isIncoming && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyId === req._id}
                                  onClick={() => handleSwapStatusChange(req._id, 'rejected')}
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Decline
                                </Button>
                                <Button
                                  size="sm"
                                  loading={busyId === req._id}
                                  onClick={() => handleSwapStatusChange(req._id, 'accepted')}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Accept
                                </Button>
                              </>
                            )}

                            {req.status === 'pending' && !isIncoming && (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyId === req._id}
                                onClick={() => handleSwapStatusChange(req._id, 'cancelled')}
                              >
                                Cancel Request
                              </Button>
                            )}

                            {req.status === 'accepted' && (
                              <Button
                                size="sm"
                                loading={busyId === req._id}
                                onClick={() => handleSwapStatusChange(req._id, 'completed')}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Mark Completed
                              </Button>
                            )}

                            {req.status === 'completed' && !alreadyReviewed && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setReviewSwap(req);
                                  setRatingVal(5);
                                  setComment('');
                                }}
                              >
                                <Star className="h-3.5 w-3.5 text-amber-300" />
                                Leave Review
                              </Button>
                            )}

                            {req.status === 'completed' && alreadyReviewed && (
                              <Badge tone="neutral">Reviewed</Badge>
                            )}
                          </div>
                        </div>
                      </Card>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <Tabs
              layoutId="friend-status-tabs"
              value={friendTab}
              onChange={setFriendTab}
              items={[
                { id: 'pending', label: 'Pending', count: pendingFriendRequests.length },
                { id: 'friends', label: 'My Friends', count: acceptedFriends.length },
              ]}
            />

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-28 w-full" />
                ))}
              </div>
            ) : friendTab === 'pending' ? (
              pendingFriendRequests.length === 0 ? (
                <EmptyState
                  icon={<UserPlus className="h-6 w-6" />}
                  title="No pending friend requests"
                  description="Send a friend request from Smart Matches or a student's profile and it will appear here in Pending."
                  action={<Button onClick={() => navigate('/matches')}>Discover Students</Button>}
                />
              ) : (
                <div className="space-y-6">
                  {incomingPendingFriends.length > 0 && (
                    <div className="space-y-3">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Incoming Friend Requests ({incomingPendingFriends.length})
                      </h2>
                      {incomingPendingFriends.map((fr) => {
                        const peer = fr.sender;
                        const isOnline = onlineMap[peer?._id] ?? peer?.isOnline;
                        return (
                          <Card key={fr._id} className="p-5">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                <Link to={`/profile/${peer?._id}`} className="shrink-0">
                                  <Avatar
                                    src={peer?.avatarUrl}
                                    name={peer?.name}
                                    size="md"
                                    isOnline={isOnline}
                                  />
                                </Link>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Link
                                      to={`/profile/${peer?._id}`}
                                      className="text-base font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate"
                                    >
                                      {peer?.name}
                                    </Link>
                                    <Badge tone="warning">
                                      <Clock className="h-3 w-3" />
                                      Pending response
                                    </Badge>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    {peer?.department} · Sem {peer?.semester} · Sent{' '}
                                    {formatRelativeTime(fr.createdAt)}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  size="sm"
                                  loading={busyId === fr._id}
                                  onClick={() => handleFriendStatusChange(fr._id, 'accepted')}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Accept
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyId === fr._id}
                                  onClick={() => handleFriendStatusChange(fr._id, 'rejected')}
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Decline
                                </Button>
                              </div>
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  )}

                  {sentPendingFriends.length > 0 && (
                    <div className="space-y-3">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Sent Requests — Pending ({sentPendingFriends.length})
                      </h2>
                      {sentPendingFriends.map((fr) => {
                        const peer = fr.receiver;
                        const isOnline = onlineMap[peer?._id] ?? peer?.isOnline;
                        return (
                          <Card key={fr._id} className="p-5">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                <Link to={`/profile/${peer?._id}`} className="shrink-0">
                                  <Avatar
                                    src={peer?.avatarUrl}
                                    name={peer?.name}
                                    size="md"
                                    isOnline={isOnline}
                                  />
                                </Link>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Link
                                      to={`/profile/${peer?._id}`}
                                      className="text-base font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate"
                                    >
                                      {peer?.name}
                                    </Link>
                                    <Badge tone="warning">
                                      <Clock className="h-3 w-3" />
                                      Pending
                                    </Badge>
                                  </div>
                                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    {peer?.department} · Sem {peer?.semester} · Requested{' '}
                                    {formatRelativeTime(fr.createdAt)}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigate(`/profile/${peer?._id}`)}
                                >
                                  View Profile
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={busyId === fr._id}
                                  onClick={() => handleFriendStatusChange(fr._id, 'cancelled')}
                                >
                                  Cancel Request
                                </Button>
                              </div>
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            ) : acceptedFriends.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No campus friends added yet"
                description="Connect with peers on Smart Matches to build your study circle."
                action={<Button onClick={() => navigate('/matches')}>Find Peers</Button>}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {acceptedFriends.map((fr) => {
                  const isSender = String(fr.sender?._id) === user?._id;
                  const peer = isSender ? fr.receiver : fr.sender;
                  const isOnline = onlineMap[peer?._id] ?? peer?.isOnline;
                  return (
                    <Card key={fr._id} className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Link to={`/profile/${peer?._id}`}>
                            <Avatar
                              src={peer?.avatarUrl}
                              name={peer?.name}
                              size="md"
                              isOnline={isOnline}
                            />
                          </Link>
                          <div className="min-w-0">
                            <Link
                              to={`/profile/${peer?._id}`}
                              className="text-base font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate block"
                            >
                              {peer?.name}
                            </Link>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {peer?.department} · Sem {peer?.semester}
                            </p>
                          </div>
                        </div>
                        <Badge tone="success">
                          <UserCheck className="h-3 w-3" />
                          Friends
                        </Badge>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/chat?user=${peer?._id}`)}
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Chat
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => peer && startCall(peer, 'audio')}
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Audio
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => peer && startCall(peer, 'video')}
                        >
                          <Video className="h-3.5 w-3.5" />
                          Video
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 ml-auto"
                          onClick={() =>
                            setUnfriendTarget({ id: fr._id, name: peer?.name || 'this student' })
                          }
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Unfriend
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Schedule / Reschedule Session Modal */}
      <Modal
        open={Boolean(scheduleSwap)}
        onClose={() => setScheduleSwap(null)}
        title="Schedule Study Session"
        description="Set a date, time, and campus location or video call."
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Session Date"
              type="date"
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
              required
            />
            <Input
              label="Session Time"
              type="time"
              value={schedTime}
              onChange={(e) => setSchedTime(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSchedModeChange('in-person')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer ${
                schedMode === 'in-person'
                  ? 'border-[var(--brand-ink,#6950D9)] bg-[var(--brand-fill,#6950D9)]/10 text-[var(--brand-ink,#6950D9)] dark:text-violet-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              In-Person Campus
            </button>
            <button
              type="button"
              onClick={() => handleSchedModeChange('audio')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer ${
                schedMode === 'audio'
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              Audio Call
            </button>
            <button
              type="button"
              onClick={() => handleSchedModeChange('video')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer ${
                schedMode === 'video' || schedMode === 'online'
                  ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              Video Call
            </button>
            <button
              type="button"
              onClick={() => handleSchedModeChange('chat')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold cursor-pointer ${
                schedMode === 'chat'
                  ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Chat Session
            </button>
          </div>

          <Input
            label="Location or Meeting Link"
            value={schedLocation}
            onChange={(e) => setSchedLocation(e.target.value)}
            placeholder="e.g. CS Block Room 204 or SkillSwap Video Call"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setScheduleSwap(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingSchedule}>
              Save Schedule
            </Button>
          </div>
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal
        open={Boolean(reviewSwap)}
        onClose={() => setReviewSwap(null)}
        title="Rate Your Skill Exchange"
        description="Written feedback is optional and helps fellow students find reliable mentors."
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              Star Rating
            </p>
            <Rating
              value={ratingVal}
              size="md"
              interactive
              onChange={(v) => setRatingVal(v)}
            />
          </div>

          <Textarea
            label="Written Feedback (optional)"
            rows={4}
            placeholder="Share what you learned, how clear the session was, and whether you recommend this peer..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReviewSwap(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submittingReview}>
              Submit Review
            </Button>
          </div>
        </form>
      </Modal>

      {/* Unfriend Confirmation */}
      <ConfirmDialog
        open={Boolean(unfriendTarget)}
        onClose={() => setUnfriendTarget(null)}
        onConfirm={handleUnfriend}
        title="Remove friend?"
        message={`Are you sure you want to unfriend ${unfriendTarget?.name}? You can send a new friend request anytime.`}
        confirmLabel="Unfriend"
        danger
        loading={unfriending}
      />
    </AppShell>
  );
}
