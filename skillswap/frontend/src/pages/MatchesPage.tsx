import { LoadError } from '../components/LoadError.tsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Clock,
  MessageSquare,
  Search,
  Sparkles,
  Star,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { FriendRequest, MatchResult } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import { SwapRequestModal } from '../components/SwapRequestModal.tsx';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  Rating,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/index.tsx';
import { DEPARTMENTS } from '../utils/format.ts';
import { getPeerId, hasValidPeerId } from '../utils/matches.ts';
import { hasDisplayName, normalizeMatchSkillFields, safeJoin } from '../utils/skillFields.ts';
import { getSkillSuggestions, normalizeSearchText } from '../utils/skillSearch.ts';

interface MatchExplanation {
  headline: string;
  synergySummary: string;
  sessionAgenda: string[];
  icebreakerPrompt: string;
}

export default function MatchesPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, onlineMap } = useSocket();
  const { showToast } = useToast();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [department, setDepartment] = useState('All');
  const [onlyPerfect, setOnlyPerfect] = useState(false);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [directoryNames, setDirectoryNames] = useState<string[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [friendBusyId, setFriendBusyId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const safeQuery = normalizeSearchText(query);

  const [swapTarget, setSwapTarget] = useState<MatchResult | null>(null);
  const [explainTarget, setExplainTarget] = useState<MatchResult | null>(null);
  const [explainData, setExplainData] = useState<MatchExplanation | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [rateTarget, setRateTarget] = useState<MatchResult | null>(null);
  const [peerRating, setPeerRating] = useState(5);
  const [peerFeedback, setPeerFeedback] = useState('');
  const [ratingBusy, setRatingBusy] = useState(false);

  const loadFriends = async () => {
    try {
      const { data } = await api.get<{ requests: FriendRequest[] }>('/friends');
      setFriendRequests(data.requests || []);
    } catch {
      // handled gracefully
    }
  };

  const loadMatches = async (qVal: unknown = query, deptVal: unknown = department) => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const normalizedQuery = normalizeSearchText(qVal);
      const normalizedDepartment = normalizeSearchText(deptVal) || 'All';
      const { data } = await api.get<{ matches: MatchResult[] }>('/matches', {
        params: { q: normalizedQuery, department: normalizedDepartment },
      });
      const fetched = Array.isArray(data?.matches)
        ? data.matches
            .filter((match): match is MatchResult => Boolean(match) && typeof match === 'object')
            .filter((match) => hasValidPeerId(match) && hasDisplayName(match.user || match))
            .filter((match) => !match.user?.email?.toLowerCase().startsWith('demo.student.'))
            .map(normalizeMatchSkillFields)
        : [];
      setMatches(fetched);
      if (!normalizedQuery && fetched.length > 0) {
        setDirectoryNames((prev) =>
          Array.from(
            new Set([
              ...prev,
              ...fetched
                .flatMap((m) => [
                  ...(Array.isArray(m?.user?.skillsToTeach) ? m.user.skillsToTeach : []),
                  ...(Array.isArray(m?.user?.skillsToLearn) ? m.user.skillsToLearn : []),
                ])
                .map(normalizeSearchText)
                .filter(Boolean),
            ])
          )
        );
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialQ = searchParams.get('q') || '';
    setQuery(initialQ);
    loadMatches(initialQ, department);
    loadFriends();
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMatches(query, department);
    }, 180);
    return () => clearTimeout(timer);
  }, [query, department]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const suggestions = useMemo(
    () => getSkillSuggestions(safeQuery, directoryNames, 7),
    [safeQuery, directoryNames]
  );

  useEffect(() => {
    if (!socket) return;
    const onFriendUpdate = () => loadFriends();
    socket.on('friend:update', onFriendUpdate);
    return () => {
      socket.off('friend:update', onFriendUpdate);
    };
  }, [socket]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggestOpen(false);
    loadMatches(query, department);
  };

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
      showToast('Friend request sent! Added to your Pending friend requests list.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
      loadFriends();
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

  const handleExplain = async (m: MatchResult) => {
    const peerId = getPeerId(m);
    if (!peerId) {
      showToast('This peer profile is unavailable. Please refresh and try again.', 'error');
      return;
    }
    setExplainTarget(m);
    setExplainData(null);
    setExplainLoading(true);
    try {
      const { data } = await api.post<{ explanation: MatchExplanation }>('/ai/match-explain', {
        partnerId: peerId,
        score: m.matchScore,
        iCanLearn: m.iCanLearn,
        iCanTeach: m.iCanTeach,
      });
      setExplainData(data.explanation);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
      setExplainTarget(null);
    } finally {
      setExplainLoading(false);
    }
  };

  const handleSubmitPeerRating = async (e: React.FormEvent) => {
    e.preventDefault();
    const exchangeRequestId = rateTarget?.reviewRequestId;
    if (!rateTarget || !exchangeRequestId) {
      showToast('A completed swap is required before rating this peer.', 'error');
      return;
    }
    setRatingBusy(true);
    try {
      const { data } = await api.post<{ avgRating: number; ratingCount: number }>('/reviews', {
        exchangeRequestId,
        rating: peerRating,
        comment: peerFeedback.trim(),
      });
      const peerId = getPeerId(rateTarget);
      setMatches((current) =>
        current.map((match) =>
          getPeerId(match) === peerId
            ? {
                ...match,
                rating: data.avgRating,
                reviewCount: data.ratingCount,
                reviewRequestId: null,
                hasRatedPeer: false,
                user: {
                  ...match.user,
                  avgRating: data.avgRating,
                  ratingCount: data.ratingCount,
                },
              }
            : match
        )
      );
      showToast('Your peer rating has been submitted.', 'success');
      setRateTarget(null);
      setPeerFeedback('');
      setPeerRating(5);
      await loadMatches(query, department);
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setRatingBusy(false);
    }
  };

  const pendingFriendCount = friendRequests.filter((fr) => fr.status === 'pending').length;
  const visibleMatches = onlyPerfect ? matches.filter((m) => m.isPerfectSwap) : matches;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Smart Skill Matching
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Discover COMSATS Wah peers scored by mutual teach & learn overlap.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/requests?section=friends')}
            >
              <Clock className="h-3.5 w-3.5" />
              Friend Requests ({pendingFriendCount})
            </Button>
            <Button
              variant={onlyPerfect ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setOnlyPerfect((p) => !p)}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {onlyPerfect ? 'Showing Perfect Swaps' : 'Filter: Perfect Swaps Only'}
            </Button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <Card className="relative p-4">
          <div className="absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-500" />
          <form onSubmit={handleSearch} className="grid grid-cols-1 gap-3 md:grid-cols-12 pt-1">
            <div ref={searchBoxRef} className="relative md:col-span-7">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={String(query ?? '')}
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSuggestOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSuggestOpen(false);
                }}
                placeholder="Search skill (e.g. h for HTML), student name, or reg no..."
                aria-label="Search matches"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {safeQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSuggestOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-2.5 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {suggestOpen && safeQuery.length > 0 && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-[var(--panel-surface,#111626)]">
                  <div className="px-3 py-1.5 text-[11px] font-medium text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    Matching skills
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                    {suggestions.map((sug) => (
                      <button
                        key={sug.label}
                        type="button"
                        onClick={() => {
                          setQuery(sug.label);
                          setSuggestOpen(false);
                          loadMatches(sug.label, department);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-indigo-50/60 dark:hover:bg-slate-800/70 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Search className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400 shrink-0" />
                          <span className="truncate font-medium text-slate-900 dark:text-white">
                            {sug.label}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {sug.isTypoCorrection ? 'Did you mean?' : 'Skill'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="md:col-span-3">
              <Select
                value={department}
                onChange={(e) => {
                  setDepartment(e.target.value);
                }}
              >
                <option value="All">All Departments</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Button type="submit" className="w-full">
                Search
              </Button>
            </div>
          </form>
        </Card>

        {/* Matches Grid */}
        {loadFailed ? <LoadError subject="matches" retry={() => loadMatches()} /> : loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[1, 2, 3, 4].map((k) => (
              <Skeleton key={k} className="h-56 w-full" />
            ))}
          </div>
        ) : visibleMatches.length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="No matching students found"
            description="Try clearing your search filter or adding more skills to your profile."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setQuery('');
                  setDepartment('All');
                  setOnlyPerfect(false);
                  loadMatches('', 'All');
                }}
              >
                Reset Filters
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {visibleMatches.map((m, idx) => {
              const peerId = getPeerId(m);
              const online = onlineMap[peerId] ?? m.user.isOnline;
              const friendRel = getFriendRelation(peerId);

              return (
                <motion.div
                  key={peerId}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.04, 0.25) }}
                >
                  <Card hover className="relative overflow-hidden flex h-full flex-col justify-between p-5">
                    <div
                      className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${
                        m.isPerfectSwap
                          ? 'from-emerald-500 via-cyan-500 to-[var(--brand-fill,#6950D9)]'
                          : 'from-[var(--brand-fill,#6950D9)] to-indigo-500'
                      }`}
                    />
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <Link to={`/profile/${peerId}`} className="shrink-0">
                            <Avatar
                              src={m.user.avatarUrl}
                              name={m.name}
                              size="lg"
                              isOnline={online}
                            />
                          </Link>
                          <div className="min-w-0">
                            <Link
                              to={`/profile/${peerId}`}
                              className="text-base font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white dark:hover:text-violet-400 truncate block"
                            >
                              {m.name}
                            </Link>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {m.department} · Sem {m.semester}
                            </p>
                            <div className="mt-1">
                              <Rating value={m.rating} count={m.reviewCount} />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className="font-mono text-sm font-bold text-[var(--brand-ink,#6950D9)] dark:text-violet-400 tabular-nums">
                            {m.matchScore}% match
                          </span>
                          {m.isPerfectSwap && (
                            <Badge tone="success">
                              <ArrowLeftRight className="h-3 w-3" />
                              Perfect swap
                            </Badge>
                          )}
                        </div>
                      </div>

                      {m.user.bio && (
                        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {m.user.bio}
                        </p>
                      )}

                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800/80">
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            Can teach:
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-400">
                            {safeJoin(m.canTeach, ' · ') || 'Not listed'}
                          </span>
                        </div>
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            Wants to learn:
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-400">
                            {safeJoin(m.wantsToLearn, ' · ') || 'Not listed'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleExplain(m)}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
                        AI Why We Match
                      </Button>

                      <div className="flex flex-wrap items-center gap-2">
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
                            title="View in Pending Friend Requests"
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
                            Accept Friend
                          </Button>
                        )}
                        {friendRel.state === 'friends' && (
                          <Badge tone="success">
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
                          <MessageSquare className="h-3.5 w-3.5" />
                          Chat
                        </Button>
                        <Button size="sm" disabled={!peerId} onClick={() => setSwapTarget(m)}>
                          Request Swap
                        </Button>
                        {m.reviewRequestId ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPeerRating(5);
                              setPeerFeedback('');
                              setRateTarget(m);
                            }}
                          >
                            <Star className="h-3.5 w-3.5 text-amber-500" />
                            Rate Peer
                          </Button>
                        ) : m.hasRatedPeer ? (
                          <Badge tone="success">Rated</Badge>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <SwapRequestModal
        open={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        partner={swapTarget?.user || null}
        defaultOffered={swapTarget?.iCanTeach?.[0]}
        defaultRequested={swapTarget?.iCanLearn?.[0]}
      />

      <Modal
        open={Boolean(rateTarget)}
        onClose={() => setRateTarget(null)}
        title={`Rate ${rateTarget?.name || 'your peer'}`}
        description="Ratings are available after a completed skill exchange. Feedback is optional."
      >
        {rateTarget && (
          <form onSubmit={handleSubmitPeerRating} className="space-y-4">
            <div className="flex items-center justify-center gap-2" role="group" aria-label="Peer rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`${value} star${value === 1 ? '' : 's'}`}
                  aria-pressed={peerRating === value}
                  onClick={() => setPeerRating(value)}
                  className="rounded-md p-1 text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                >
                  <Star className={`h-7 w-7 ${value <= peerRating ? 'fill-current' : ''}`} />
                </button>
              ))}
            </div>
            <Textarea
              label="Feedback (optional)"
              rows={3}
              maxLength={600}
              value={peerFeedback}
              onChange={(e) => setPeerFeedback(e.target.value)}
              placeholder="Share a few words about your exchange..."
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRateTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={ratingBusy}>
                Submit Rating
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* AI Match Explanation Modal */}
      <Modal
        open={Boolean(explainTarget)}
        onClose={() => setExplainTarget(null)}
        title={`AI Match Analysis · ${explainTarget?.user.name || ''}`}
      >
        {explainLoading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : explainData ? (
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                {explainData.headline}
              </h3>
              <p className="mt-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                {explainData.synergySummary}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Suggested 45-Minute First Session Agenda
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {explainData.sessionAgenda?.map((step, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="font-mono font-semibold text-[var(--brand-ink,#6950D9)] dark:text-violet-400">
                      0{i + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              <span className="font-semibold">Icebreaker message: </span>
              {explainData.icebreakerPrompt}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setExplainTarget(null)}>
                Close
              </Button>
              {explainTarget && (
                <Button
                  onClick={() => {
                    const target = explainTarget;
                    setExplainTarget(null);
                    setSwapTarget(target);
                  }}
                >
                  Send Swap Request
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}
