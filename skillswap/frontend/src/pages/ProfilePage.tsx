import { presentSkill } from '../../../shared/skills.ts';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Camera,
  Clock,
  Flag,
  MessageSquare,
  Pencil,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { EarnedBadge, FriendRequest, Review, Skill, User } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import { AvatarCropModal } from '../components/AvatarCropModal.tsx';
import { SwapRequestModal } from '../components/SwapRequestModal.tsx';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Rating,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui/index.tsx';
import { DEPARTMENTS, formatRelativeTime } from '../utils/format.ts';
import { getPeerId } from '../utils/matches.ts';
import { normalizeUserFields, safeJoin } from '../utils/skillFields.ts';

function SkillTags({ skills, teaching }: { skills: string[]; teaching?: boolean }) {
  if (!skills.length) return <p className="mt-2 text-sm text-[var(--text-muted)]">{teaching ? 'No teaching skills listed yet' : 'No learning goals listed yet'}</p>;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {skills.map(name => (
        <li key={name.toLowerCase()} className={`max-w-full break-words rounded-full border px-3 py-1.5 text-sm font-semibold ${teaching
          ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
          : 'border-violet-600/30 bg-violet-500/10 text-violet-800 dark:text-violet-300'}`}>
          {presentSkill({ name, category: '' }).name}
        </li>
      ))}
    </ul>
  );
}

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser, refreshUser, updateLocalUser } = useAuth();
  const { socket, onlineMap } = useSocket();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const routeIdentifier = String(id ?? '').trim();
  const normalizedRouteIdentifier = routeIdentifier.toLowerCase();
  const currentUserIdentifiers = [
    currentUser?._id,
    currentUser?.id,
    currentUser?.email,
    currentUser?.regNo,
  ]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    .map((value) => value.trim().toLowerCase());
  const isOwnProfile =
    !routeIdentifier ||
    normalizedRouteIdentifier === 'me' ||
    currentUserIdentifiers.includes(normalizedRouteIdentifier);
  const currentUserId = getPeerId(currentUser);
  const targetId =
    routeIdentifier && normalizedRouteIdentifier !== 'me'
      ? routeIdentifier
      : currentUserId;
  const profileEndpoint = isOwnProfile
    ? currentUserId
      ? `/users/${encodeURIComponent(currentUserId)}`
      : '/users/me'
    : `/users/${encodeURIComponent(targetId)}`;

  const [profile, setProfile] = useState<User | null>(null);
  const [registrationConflict, setRegistrationConflict] = useState(false);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [badges, setBadges] = useState<EarnedBadge[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [friendBusy, setFriendBusy] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [swapOpen, setSwapOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Edit form
  const [editName, setEditName] = useState('');
  const [editRegNo, setEditRegNo] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editSem, setEditSem] = useState('5');
  const [editBio, setEditBio] = useState('');
  const [editTeach, setEditTeach] = useState('');
  const [editLearn, setEditLearn] = useState('');
  const [editAllowCallsFrom, setEditAllowCallsFrom] = useState<'everyone' | 'friends'>('everyone');
  const [savingProfile, setSavingProfile] = useState(false);
  const [generatingBio, setGeneratingBio] = useState(false);

  // Inline skills section editing
  const [editingTeach, setEditingTeach] = useState(false);
  const [teachDraft, setTeachDraft] = useState('');
  const [savingTeach, setSavingTeach] = useState(false);

  const [editingLearn, setEditingLearn] = useState(false);
  const [learnDraft, setLearnDraft] = useState('');
  const [savingLearn, setSavingLearn] = useState(false);

  // Cropper + avatar upload
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Report form
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const loadFriends = async () => {
    try {
      const { data } = await api.get<{ requests: FriendRequest[] }>('/friends');
      setFriendRequests(data.requests || []);
    } catch {
      // ignore
    }
  };

  const loadProfile = async () => {
    if (!isOwnProfile && !targetId) return;
    setLoading(true);
    const applyProfileResponse = (data: {
      registrationConflict?: boolean;
      user: User;
      skills: Skill[];
      reviews: Review[];
      completedSwapsCount: number;
      badges?: EarnedBadge[];
    }) => {
      if (!data?.user) throw new Error('Profile response did not include an account.');
      setRegistrationConflict(Boolean(data.registrationConflict));
      setProfile(normalizeUserFields(data.user));
      setSkills(Array.isArray(data.skills) ? data.skills.map(presentSkill) : []);
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      setCompletedCount(data.completedSwapsCount || 0);
      setBadges(data.badges || []);
    };
    try {
      const { data } = await api.get<{
        user: User;
        skills: Skill[];
        reviews: Review[];
        completedSwapsCount: number;
        badges?: EarnedBadge[];
      }>(profileEndpoint);
      applyProfileResponse(data);
    } catch (err) {
      if (isOwnProfile && currentUser) {
        try {
          const fallbackEndpoint =
            currentUserId && profileEndpoint === '/users/me'
              ? `/users/${encodeURIComponent(currentUserId)}`
              : '/users/me';
          const { data } = await api.get<{
            user: User;
            skills: Skill[];
            reviews: Review[];
            completedSwapsCount: number;
            badges?: EarnedBadge[];
          }>(fallbackEndpoint);
          applyProfileResponse(data);
        } catch (profileError) {
          const refreshedUser = await refreshUser();
          const selfProfile = refreshedUser || currentUser;
          setProfile(normalizeUserFields(selfProfile));
          setSkills([]);
          setReviews([]);
          setCompletedCount(0);
          setBadges([]);
          showToast(
            `Full profile details could not be loaded: ${extractErrorMessage(profileError || err)}`,
            'error'
          );
        }
      } else {
        showToast(extractErrorMessage(err), 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setEditingTeach(false);
    setEditingLearn(false);
    loadProfile();
    loadFriends();
  }, [targetId, isOwnProfile]);

  useEffect(() => {
    if (!socket) return;
    const onFriendUpdate = () => loadFriends();
    socket.on('friend:update', onFriendUpdate);
    return () => {
      socket.off('friend:update', onFriendUpdate);
    };
  }, [socket]);

  const openEditModal = () => {
    if (!profile) return;
    setEditName(profile.name);
    setEditRegNo(profile.regNo || '');
    setEditDept(profile.department || DEPARTMENTS[0]);
    setEditSem(String(profile.semester || 4));
    setEditBio(profile.bio || '');
    setEditTeach(safeJoin(profile.skillsToTeach ?? profile.teachSkills ?? profile.canTeach, ', '));
    setEditLearn(safeJoin(profile.skillsToLearn ?? profile.learnSkills ?? profile.wantsToLearn, ', '));
    setEditAllowCallsFrom(profile.allowCallsFrom === 'friends' ? 'friends' : 'everyone');
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const { data } = await api.put<{ user: User }>('/users/me', {
        name: editName.trim(),
        regNo: editRegNo.trim(),
        department: editDept,
        semester: Number(editSem) || 4,
        bio: editBio.trim(),
        allowCallsFrom: editAllowCallsFrom,
        skillsToTeach: editTeach
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        skillsToLearn: editLearn
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      const normalizedUser = normalizeUserFields(data.user);
      setProfile(normalizedUser);
      updateLocalUser(normalizedUser);
      if (registrationConflict) void loadProfile();
      setEditOpen(false);
      showToast('Profile updated!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSkillsSection = async (section: 'teach' | 'learn', e: React.FormEvent) => {
    e.preventDefault();
    const raw = section === 'teach' ? teachDraft : learnDraft;
    const cleaned = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    if (section === 'teach') setSavingTeach(true);
    else setSavingLearn(true);

    try {
      const payload =
        section === 'teach' ? { skillsToTeach: cleaned } : { skillsToLearn: cleaned };
      const { data } = await api.put<{ user: User }>('/users/me', payload);
      const normalizedUser = normalizeUserFields(data.user);
      setProfile(normalizedUser);
      updateLocalUser(normalizedUser);
      if (section === 'teach') {
        setEditingTeach(false);
        showToast('Teaching skills updated!', 'success');
      } else {
        setEditingLearn(false);
        showToast('Learning goals updated!', 'success');
      }
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      if (section === 'teach') setSavingTeach(false);
      else setSavingLearn(false);
    }
  };

  const handleGenerateBio = async () => {
    setGeneratingBio(true);
    try {
      const { data } = await api.post<{ bio: string }>('/ai/bio', {
        skillsToTeach: editTeach
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        skillsToLearn: editLearn
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setEditBio(data.bio);
      showToast('AI drafted a bio for you!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setGeneratingBio(false);
    }
  };

  const handleSelectAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      showToast('Choose a JPEG, PNG, WebP, or GIF image.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Profile image must be under 5MB.', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleCroppedAvatarUpload = async (croppedFile: File) => {
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('avatar', croppedFile);
      const { data } = await api.post<{ user: User }>('/users/me/avatar', fd);
      const normalizedUser = normalizeUserFields(data.user);
      setProfile(normalizedUser);
      updateLocalUser(normalizedUser);
      setCropFile(null);
      showToast('Profile picture updated!', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSubmittingReport(true);
    try {
      await api.post('/users/report', {
        targetUserId: profile._id,
        reason: reportReason.trim(),
      });
      showToast('Report submitted to campus moderators.', 'info');
      setReportOpen(false);
      setReportReason('');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const getFriendRelation = () => {
    if (!profile || !currentUser) return { state: 'none' as const, record: null };
    const matching = friendRequests.filter(
      (fr) =>
        (fr.status === 'pending' || fr.status === 'accepted') &&
        ((String(fr.sender?._id) === currentUser._id && String(fr.receiver?._id) === profile._id) ||
          (String(fr.receiver?._id) === currentUser._id && String(fr.sender?._id) === profile._id))
    );
    const active = matching.find((fr) => fr.status === 'accepted') ?? matching[0];
    if (!active) return { state: 'none' as const, record: null };
    if (active.status === 'accepted') return { state: 'friends' as const, record: active };
    if (String(active.sender?._id) === currentUser._id) {
      return { state: 'pending_sent' as const, record: active };
    }
    return { state: 'pending_received' as const, record: active };
  };

  const handleSendFriendRequest = async () => {
    if (!profile) return;
    setFriendBusy(true);
    try {
      const { data } = await api.post<{ request: FriendRequest }>('/friends', {
        receiverId: profile._id,
      });
      setFriendRequests((prev) => [data.request, ...prev.filter((r) => r._id !== data.request._id)]);
      showToast('Friend request sent! Added to your Pending list.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
      loadFriends();
    } finally {
      setFriendBusy(false);
    }
  };

  const handleAcceptFriend = async (requestId: string) => {
    setFriendBusy(true);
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
      setFriendBusy(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell>
        <EmptyState
          title="Student not found"
          description="This profile may have been removed or is unavailable."
          action={<Button onClick={() => navigate('/matches')}>Browse Peers</Button>}
        />
      </AppShell>
    );
  }

  const isOnline = onlineMap[profile._id] ?? profile.isOnline;
  const friendRel = getFriendRelation();

  return (
    <AppShell>
      <div className="space-y-6">
        {isOwnProfile && registrationConflict && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <p>This registration number appears on another account. Check it against your student ID. If it is correct, contact your administrator.</p>
            <Button variant="outline" onClick={openEditModal}>Check registration number</Button>
          </div>
        )}
        {/* Profile Header Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
        >
          <Card className="overflow-hidden">
            <div className="h-10 sm:h-12 w-full bg-gradient-to-r from-[var(--accent-primary)] via-[var(--accent-secondary)] to-cyan-500" />
            <div className="px-4 sm:px-6 pb-6">
              <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
                <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-5 min-w-0 flex-1">
                  <div className="relative -mt-10 sm:-mt-12 h-20 w-20 shrink-0 self-start sm:self-auto rounded-full ring-4 ring-white dark:ring-[color:var(--panel-surface,#111626)] shadow-lg bg-white dark:bg-[var(--panel-surface,#111626)]">
                    <Avatar
                      src={profile.avatarUrl}
                      name={profile.name}
                      size="xl"
                      isOnline={isOnline}
                    />
                    {isOwnProfile && (
                      <label
                        title="Upload & crop profile picture"
                        className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-indigo-50 hover:text-[var(--brand-ink,#6950D9)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 transition-colors"
                      >
                        <Camera className="h-4 w-4" />
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleSelectAvatar}
                          disabled={uploadingAvatar}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 pt-1 sm:pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white break-words">
                        {profile.name}
                      </h1>
                      {profile.role === 'admin' && <Badge tone="primary">Admin</Badge>}
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 break-words">
                      {profile.department} · Semester {profile.semester}
                      {profile.regNo ? ` · ${profile.regNo}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                  {isOwnProfile ? (
                    <>
                      <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 transition hover:border-[var(--brand-ink,#6950D9)]/40 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap">
                        <Upload className="h-4 w-4 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
                        {uploadingAvatar ? 'Uploading...' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleSelectAvatar}
                          disabled={uploadingAvatar}
                          className="hidden"
                        />
                      </label>
                      <Button onClick={openEditModal}>
                        <Pencil className="h-4 w-4" />
                        Edit Profile
                      </Button>
                    </>
                  ) : (
                    <>
                      {friendRel.state === 'none' && (
                        <Button
                          variant="outline"
                          loading={friendBusy}
                          onClick={handleSendFriendRequest}
                        >
                          <UserPlus className="h-4 w-4" />
                          Add Friend
                        </Button>
                      )}
                      {friendRel.state === 'pending_sent' && (
                        <Button
                          variant="outline"
                          onClick={() => navigate('/requests?section=friends')}
                        >
                          <Clock className="h-4 w-4 text-amber-500" />
                          Pending
                        </Button>
                      )}
                      {friendRel.state === 'pending_received' && friendRel.record && (
                        <Button
                          variant="secondary"
                          loading={friendBusy}
                          onClick={() => handleAcceptFriend(friendRel.record!._id)}
                        >
                          <UserCheck className="h-4 w-4" />
                          Accept Friend
                        </Button>
                      )}
                      {friendRel.state === 'friends' && (
                        <Badge tone="success">
                          <UserCheck className="h-3.5 w-3.5" />
                          Friends
                        </Badge>
                      )}

                      <Button
                        variant="outline"
                        onClick={() => navigate(`/chat?user=${profile._id}`)}
                      >
                        <MessageSquare className="h-4 w-4" />
                        Message
                      </Button>
                      <Button onClick={() => setSwapOpen(true)}>
                        <ArrowLeftRight className="h-4 w-4" />
                        Request Swap
                      </Button>
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        title="Report user"
                        aria-label="Report user"
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/50 cursor-pointer"
                      >
                        <Flag className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                <Rating value={profile.avgRating} count={profile.ratingCount} />
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{completedCount} completed {completedCount === 1 ? 'swap' : 'swaps'}</span>
                <span aria-hidden="true">·</span>
                <span>{isOnline ? 'Online now' : `Last seen ${formatRelativeTime(profile.lastSeen)}`}</span>
                {isOwnProfile && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
                      Calls from:{' '}
                      <strong className="font-medium text-slate-700 dark:text-slate-200">
                        {profile.allowCallsFrom === 'friends' ? 'Friends only' : 'Everyone on campus'}
                      </strong>
                    </span>
                  </>
                )}
              </div>

              {profile.bio && (
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {profile.bio}
                </p>
              )}

              {/* Earned Campus Skill Badges */}
              {badges.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {badges.map((b) => (
                    <span
                      key={b.id}
                      title={b.description}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 via-fuchsia-50/70 to-cyan-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-800 dark:border-violet-500/30 dark:from-violet-950/50 dark:via-fuchsia-950/40 dark:to-cyan-950/40 dark:text-violet-200"
                    >
                      <Award className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-300" />
                      {b.label}
                    </span>
                  ))}
                </div>
              )}

              {/* Skills Summary Row */}
              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 lg:grid-cols-2 dark:border-slate-800">
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Skills to teach
                    </h2>
                    {isOwnProfile && !editingTeach && (
                      <button
                        type="button"
                        onClick={() => {
                          setTeachDraft(
                            safeJoin(
                              profile.skillsToTeach ?? profile.teachSkills ?? profile.canTeach,
                              ', '
                            )
                          );
                          setEditingTeach(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-[var(--brand-ink,#6950D9)] hover:bg-indigo-100/70 dark:text-violet-300 dark:hover:bg-violet-500/15 transition-colors cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                        Edit
                      </button>
                    )}
                  </div>

                  {editingTeach ? (
                    <form
                      onSubmit={(e) => handleSaveSkillsSection('teach', e)}
                      className="mt-2.5 space-y-2.5"
                    >
                      <Input
                        value={teachDraft}
                        onChange={(e) => setTeachDraft(e.target.value)}
                        placeholder="e.g. React, Python, Figma"
                        hint="Separate multiple skills with commas"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingTeach}
                          onClick={() => setEditingTeach(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" loading={savingTeach}>
                          Update
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <SkillTags skills={profile.skillsToTeach ?? []} teaching />
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Skills to learn
                    </h2>
                    {isOwnProfile && !editingLearn && (
                      <button
                        type="button"
                        onClick={() => {
                          setLearnDraft(
                            safeJoin(
                              profile.skillsToLearn ?? profile.learnSkills ?? profile.wantsToLearn,
                              ', '
                            )
                          );
                          setEditingLearn(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-cyan-700 hover:bg-cyan-100/70 dark:text-cyan-300 dark:hover:bg-cyan-500/15 transition-colors cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                        Edit
                      </button>
                    )}
                  </div>

                  {editingLearn ? (
                    <form
                      onSubmit={(e) => handleSaveSkillsSection('learn', e)}
                      className="mt-2.5 space-y-2.5"
                    >
                      <Input
                        value={learnDraft}
                        onChange={(e) => setLearnDraft(e.target.value)}
                        placeholder="e.g. Docker, UI Design, Calculus"
                        hint="Separate multiple skills with commas"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingLearn}
                          onClick={() => setEditingLearn(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" loading={savingLearn}>
                          Update
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <SkillTags skills={profile.skillsToLearn ?? []} />
                  )}
                </div>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Detailed Skill Cards & Peer Reviews */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Listed Skill Modules ({skills.length})
            </h2>
            {skills.length === 0 ? (
              <EmptyState
                title="No detailed skill cards"
                description="Skills added in the Skill Directory will appear here."
              />
            ) : (
              <div className="space-y-3">
                {skills.map((sk) => (
                  <Card key={sk._id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {sk.category} · {sk.level}
                        </p>
                        <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-white">
                          {presentSkill(sk).name}
                        </h3>
                      </div>
                      <Badge tone={sk.type === 'teach' ? 'success' : 'primary'}>
                        {sk.type === 'teach' ? 'Teaching' : 'Learning'}
                      </Badge>
                    </div>
                    {sk.description && (
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                        {sk.description}
                      </p>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Verified Peer Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <EmptyState
                title="No reviews yet"
                description="Reviews appear here after completing skill exchange sessions."
              />
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <Card key={rev._id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          src={rev.reviewer?.avatarUrl}
                          name={rev.reviewer?.name}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {rev.reviewer?.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {rev.reviewer?.department} · {formatRelativeTime(rev.createdAt)}
                          </p>
                        </div>
                      </div>
                      <Rating value={rev.rating} />
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {rev.comment}
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <SwapRequestModal
        open={swapOpen}
        onClose={() => setSwapOpen(false)}
        partner={profile}
      />

      {/* Interactive Circular Cropper Modal */}
      <AvatarCropModal
        file={cropFile}
        onClose={() => setCropFile(null)}
        onConfirm={handleCroppedAvatarUpload}
        loading={uploadingAvatar}
      />

      {/* Edit Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Your Profile"
        description="Update your COMSATS Wah skills, bio, photo, and call privacy."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          {/* Profile Picture Upload inside Modal */}
          <div className="flex items-center gap-4 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/60 via-white to-cyan-50/60 p-3.5 dark:border-slate-800 dark:from-indigo-950/30 dark:via-slate-900/60 dark:to-cyan-950/20">
            <Avatar src={profile.avatarUrl} name={profile.name} size="lg" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Profile Picture
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Crop & save JPG, PNG, WebP or GIF (max 5MB)
              </p>
            </div>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:border-[var(--brand-ink,#6950D9)]/40 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap">
              <Camera className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
              {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleSelectAvatar}
                disabled={uploadingAvatar}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Full Name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
            <Input
              label="Registration No."
              value={editRegNo}
              onChange={(e) => setEditRegNo(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Department"
              value={editDept}
              onChange={(e) => setEditDept(e.target.value)}
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            <Select
              label="Semester"
              value={editSem}
              onChange={(e) => setEditSem(e.target.value)}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </Select>
          </div>

          <Input
            label="Skills I Can Teach (comma separated)"
            value={editTeach}
            onChange={(e) => setEditTeach(e.target.value)}
          />

          <Input
            label="Skills I Want to Learn (comma separated)"
            value={editLearn}
            onChange={(e) => setEditLearn(e.target.value)}
          />

          {/* Call Privacy Selector */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
              Audio & Video Call Privacy
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setEditAllowCallsFrom('everyone')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                  editAllowCallsFrom === 'everyone'
                    ? 'border-[var(--brand-ink,#6950D9)] bg-gradient-to-r from-[var(--brand-fill,#6950D9)] to-cyan-500 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                Everyone on campus
              </button>
              <button
                type="button"
                onClick={() => setEditAllowCallsFrom('friends')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                  editAllowCallsFrom === 'friends'
                    ? 'border-[var(--brand-ink,#6950D9)] bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0" />
                Friends only
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Profile Bio
              </label>
              <button
                type="button"
                disabled={generatingBio}
                onClick={handleGenerateBio}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline disabled:opacity-50 dark:text-violet-400 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatingBio ? 'Generating...' : 'Generate with AI'}
              </button>
            </div>
            <Textarea
              rows={3}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Tell peers about your projects and what you enjoy teaching..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingProfile}>
              Save Profile
            </Button>
          </div>
        </form>
      </Modal>

      {/* Report Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title={`Report ${profile.name}`}
        description="Moderators review all campus reports promptly."
      >
        <form onSubmit={handleReportSubmit} className="space-y-4">
          <Textarea
            label="Reason for report"
            rows={3}
            placeholder="Describe the issue clearly..."
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={submittingReport}>
              Submit Report
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
