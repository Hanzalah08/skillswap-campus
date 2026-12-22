import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, X, ChevronLeft, ChevronRight, Trash2, Eye, Image as ImageIcon } from 'lucide-react';
import type { Story, User } from '../types/index.ts';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { Avatar, Button, Modal, Textarea } from './ui/index.tsx';
import { formatRelativeTime } from '../utils/format.ts';
import { hasValidPeerId } from '../utils/matches.ts';
import { hasDisplayName } from '../utils/skillFields.ts';

const BG_THEMES: Record<Story['bgTheme'], string> = {
  indigo: 'from-[var(--brand-fill,#6950D9)] to-indigo-900',
  emerald: 'from-emerald-600 to-teal-900',
  violet: 'from-violet-600 to-purple-950',
  amber: 'from-amber-500 to-orange-800',
  slate: 'from-slate-700 to-slate-950',
};

type StoryViewer = Pick<User, '_id' | 'name' | 'avatarUrl'>;

export function StoryBar({
  variant = 'card',
  friendIds,
  onlineMap,
}: {
  variant?: 'card' | 'messenger';
  friendIds?: string[];
  onlineMap?: Record<string, boolean>;
} = {}) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { showToast } = useToast();

  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const viewRequestsRef = useRef(new Set<string>());
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersLoading, setViewersLoading] = useState(false);
  const [viewersError, setViewersError] = useState<string | null>(null);
  const [storyViewers, setStoryViewers] = useState<StoryViewer[]>([]);

  const [text, setText] = useState('');
  const [bgTheme, setBgTheme] = useState<Story['bgTheme']>('indigo');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [posting, setPosting] = useState(false);

  const loadStories = useCallback(async () => {
    try {
      const { data } = await api.get<{ stories: Story[] }>('/stories');
      if (!Array.isArray(data?.stories)) {
        throw new Error('The server returned an invalid stories response.');
      }
      const visibleStories = data.stories.filter(
        (story) => hasValidPeerId(story.author) && hasDisplayName(story.author)
      );
      if (data.stories.length > 0 && visibleStories.length === 0) {
        throw new Error('The server returned stories that could not be displayed.');
      }
      setStories(
        visibleStories
      );
      setLoadError(null);
    } catch (err) {
      setLoadError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStories();
    const intervalId = window.setInterval(() => void loadStories(), 45_000);
    const onFocus = () => void loadStories();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadStories]);

  useEffect(() => {
    if (!socket) return;
    const onNewStory = () => void loadStories();
    socket.on('story:new', onNewStory);
    return () => {
      socket.off('story:new', onNewStory);
    };
  }, [socket, loadStories]);

  const friendSet = new Set(friendIds || []);
  const orderedStories =
    friendIds && friendIds.length > 0
      ? [...stories].sort((a, b) => {
          const aIsSelfOrFriend =
            String(a.author?._id) === user?._id || friendSet.has(String(a.author?._id));
          const bIsSelfOrFriend =
            String(b.author?._id) === user?._id || friendSet.has(String(b.author?._id));
          if (aIsSelfOrFriend !== bIsSelfOrFriend) return aIsSelfOrFriend ? -1 : 1;
          return 0;
        })
      : stories;

  const ownerRings: Array<{ story: Story; index: number; hasUnseen: boolean }> = [];
  const ringIndexByOwner = new Map<string, number>();
  orderedStories.forEach((story, index) => {
    const authorId = String(story.author?._id || '');
    const ringIndex = ringIndexByOwner.get(authorId);
    if (ringIndex === undefined) {
      ringIndexByOwner.set(authorId, ownerRings.length);
      ownerRings.push({ story, index, hasUnseen: !story.hasViewed });
    } else if (!story.hasViewed) {
      ownerRings[ringIndex].hasUnseen = true;
    }
  });

  const openStory = async (idx: number) => {
    setActiveIndex(idx);
    const story = orderedStories[idx];
    const isOwnStory = String(story?.author?._id || '') === user?._id;
    if (
      story &&
      !isOwnStory &&
      !viewRequestsRef.current.has(story._id)
    ) {
      viewRequestsRef.current.add(story._id);
      setStories((prev) =>
        prev.map((s) => (s._id === story._id ? { ...s, hasViewed: true } : s))
      );
      try {
        const { data } = await api.post<{ viewCount: number }>(`/stories/${story._id}/view`);
        setStories((prev) =>
          prev.map((s) =>
            s._id === story._id ? { ...s, hasViewed: true, viewCount: data.viewCount } : s
          )
        );
      } catch (err) {
        setStories((prev) =>
          prev.map((s) =>
            s._id === story._id ? { ...s, hasViewed: Boolean(story.hasViewed) } : s
          )
        );
        showToast(extractErrorMessage(err), 'error');
      } finally {
        viewRequestsRef.current.delete(story._id);
      }
    }
  };

  const loadStoryViewers = async (story: Story) => {
    if (String(story.author?._id) !== user?._id) return;
    setViewersOpen(true);
    setViewersLoading(true);
    setViewersError(null);
    try {
      const { data } = await api.get<{ viewers: StoryViewer[]; viewCount: number }>(
        `/stories/${story._id}/viewers`
      );
      if (!Array.isArray(data?.viewers) || !Number.isFinite(data.viewCount)) {
        throw new Error('The server returned an invalid viewers response.');
      }
      setStoryViewers(data.viewers);
      setStories((prev) =>
        prev.map((item) =>
          item._id === story._id ? { ...item, viewCount: data.viewCount } : item
        )
      );
    } catch (err) {
      setViewersError(extractErrorMessage(err));
    } finally {
      setViewersLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !imageFile) {
      showToast('Add a message or select a photo for your story.', 'error');
      return;
    }
    setPosting(true);
    try {
      const formData = new FormData();
      formData.append('text', text.trim());
      formData.append('bgTheme', bgTheme);
      if (imageFile) formData.append('image', imageFile);

      const { data } = await api.post<{ story?: Story }>('/stories', formData);
      const postedStory = data?.story;
      if (
        !postedStory?._id ||
        !hasValidPeerId(postedStory.author) ||
        !hasDisplayName(postedStory.author)
      ) {
        throw new Error('The server did not return the saved story.');
      }
      await loadStories();
      setStories((prev) => {
        if (prev.some((s) => s._id === postedStory._id)) return prev;
        return [{ ...postedStory, hasViewed: true, viewCount: 0 }, ...prev];
      });
      showToast('Story shared with your friends for 24 hours!', 'success');
      setComposeOpen(false);
      setText('');
      setImageFile(null);
      setImagePreview('');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await api.delete(`/stories/${storyId}`);
      setStories((prev) => prev.filter((s) => s._id !== storyId));
      setActiveIndex(null);
      showToast('Story deleted.', 'info');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const activeStory = activeIndex !== null ? orderedStories[activeIndex] : null;

  return (
    <>
      {variant === 'messenger' ? (
        <div className="border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Friend Stories
            </span>
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="text-[11px] font-semibold text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400 cursor-pointer"
            >
              + Add
            </button>
          </div>

          <div className="flex items-start gap-3 overflow-x-auto pb-1">
            {/* Your Story Ring */}
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="flex w-12 shrink-0 flex-col items-center gap-1 group cursor-pointer"
            >
              <div className="relative">
                <Avatar src={user?.avatarUrl} name={user?.name} size="md" />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[var(--brand-fill,#6950D9)] to-cyan-500 text-white shadow-xs dark:border-[var(--panel-surface,#111626)]">
                  <Plus className="h-2.5 w-2.5" />
                </span>
              </div>
              <span className="w-12 truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Your story
              </span>
            </button>

            {loading ? (
              <div className="flex gap-3">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="flex w-12 flex-col items-center gap-1">
                    <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    <div className="h-2 w-10 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                  </div>
                ))}
              </div>
            ) : loadError && orderedStories.length === 0 ? (
              <p className="py-2.5 text-[11px] text-rose-500">{loadError}</p>
            ) : orderedStories.length === 0 ? (
              <p className="py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                No active stories yet. Share an update!
              </p>
            ) : (
              ownerRings.map(({ story: st, index, hasUnseen }) => {
                const authorId = String(st.author?._id || '');
                const online = onlineMap ? onlineMap[authorId] ?? st.author?.isOnline : undefined;
                return (
                  <button
                    key={st._id}
                    type="button"
                    onClick={() => openStory(index)}
                    className="flex w-12 shrink-0 flex-col items-center gap-1 group cursor-pointer"
                  >
                    <div
                      className={`rounded-full p-[2px] transition-transform group-hover:scale-105 ${
                        hasUnseen
                          ? 'bg-gradient-to-tr from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-400'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <div className="rounded-full bg-white p-[1.5px] dark:bg-[var(--panel-surface,#111626)]">
                        <Avatar
                          src={st.author?.avatarUrl}
                          name={st.author?.name}
                          size="md"
                          isOnline={online}
                        />
                      </div>
                    </div>
                    <span className="w-12 truncate text-center text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {authorId === user?._id ? 'You' : st.author?.name?.split(' ')[0] || 'Peer'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[var(--panel-surface,#111522)]">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Campus Stories</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                24-hour study jams, office hours & quick swap offers
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setComposeOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add Story
            </Button>
          </div>

          <div className="flex items-center gap-4 overflow-x-auto pb-1">
            {/* Add Story Ring */}
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
            >
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-[var(--brand-ink,#6950D9)]/50 bg-[var(--brand-fill,#6950D9)]/5 text-[var(--brand-ink,#6950D9)] group-hover:border-[var(--brand-ink,#6950D9)] transition-colors dark:text-violet-400">
                <Plus className="h-5 w-5" />
              </div>
              <span className="w-16 truncate text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Your Story
              </span>
            </button>

            {loading ? (
              <div className="flex gap-4">
                {[1, 2, 3].map((k) => (
                  <div key={k} className="flex flex-col items-center gap-1.5">
                    <div className="h-14 w-14 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
                    <div className="h-2.5 w-12 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
                  </div>
                ))}
              </div>
            ) : loadError && orderedStories.length === 0 ? (
              <p className="text-xs text-rose-500 py-3">{loadError}</p>
            ) : orderedStories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No active stories yet. Share an update with your friends!
              </p>
            ) : (
              ownerRings.map(({ story: st, index, hasUnseen }) => (
                <button
                  key={st._id}
                  type="button"
                  onClick={() => openStory(index)}
                  className="flex flex-col items-center gap-1.5 shrink-0 group cursor-pointer"
                >
                  <div
                    className={`rounded-full p-[2.5px] transition-transform group-hover:scale-105 ${
                      hasUnseen
                        ? 'bg-gradient-to-tr from-[var(--brand-fill,#6950D9)] via-violet-500 to-cyan-400'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <div className="rounded-full bg-white p-[2px] dark:bg-[var(--panel-surface,#111522)]">
                      <Avatar src={st.author?.avatarUrl} name={st.author?.name} size="md" />
                    </div>
                  </div>
                  <span className="w-16 truncate text-center text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {st.author?.name?.split(' ')[0] || 'Student'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Compose Story Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Post a 24-Hour Story"
        description="Visible to your accepted friends for 24 hours."
      >
        <form onSubmit={handleCreateStory} className="space-y-4">
          <Textarea
            label="What are you learning or offering today?"
            rows={3}
            maxLength={280}
            placeholder="e.g. Hosting a 30-min React hooks walkthrough in SE Lab at 4 PM..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              Card Theme
            </p>
            <div className="flex items-center gap-2">
              {(['indigo', 'emerald', 'violet', 'amber', 'slate'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setBgTheme(t)}
                  aria-label={`Select ${t} theme`}
                  className={`h-7 w-7 rounded-full bg-gradient-to-br ${BG_THEMES[t]} cursor-pointer ${
                    bgTheme === t ? 'ring-2 ring-offset-2 ring-[color:var(--brand-ink,#6950D9)] dark:ring-offset-[color:var(--panel-surface,#111522)]' : ''
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Optional Photo
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/50">
              <ImageIcon className="h-4 w-4" />
              {imageFile ? imageFile.name : 'Choose an image (max 5MB)'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {imagePreview && (
              <div className="mt-2 relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <img src={imagePreview} alt="Story preview" className="h-36 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview('');
                  }}
                  className="absolute right-2 top-2 rounded-full bg-slate-950/70 p-1 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={posting}>
              Publish Story
            </Button>
          </div>
        </form>
      </Modal>

      {/* Instagram-style Fullscreen Story Viewer */}
      <AnimatePresence>
        {activeStory && activeIndex !== null && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              className={`relative flex h-[560px] w-full max-w-sm flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br ${
                BG_THEMES[activeStory.bgTheme || 'indigo']
              } text-white shadow-2xl`}
            >
              {activeStory.imageUrl && (
                <img
                  src={activeStory.imageUrl}
                  alt="Campus story"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/20 to-black/75" />

              {/* Top Progress + Author Bar */}
              <div className="relative z-10 p-4">
                <div className="mb-3 flex gap-1">
                  {orderedStories.map((s, idx) => (
                    <div key={s._id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
                      <div
                        className={`h-full rounded-full bg-white transition-all ${
                          idx <= activeIndex ? 'w-full' : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={activeStory.author?.avatarUrl}
                      name={activeStory.author?.name}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{activeStory.author?.name}</p>
                      <p className="truncate text-[11px] text-white/75">
                        {activeStory.author?.department} · {formatRelativeTime(activeStory.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {(String(activeStory.author?._id) === user?._id || user?.role === 'admin') && (
                      <button
                        type="button"
                        onClick={() => handleDeleteStory(activeStory._id)}
                        aria-label="Delete story"
                        className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveIndex(null)}
                      aria-label="Close story viewer"
                      className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Center Story Body */}
              <div className="relative z-10 flex flex-1 items-center justify-center px-6 text-center">
                {activeStory.text && (
                  <p className="text-lg font-medium leading-relaxed drop-shadow-sm">
                    {activeStory.text}
                  </p>
                )}
              </div>

              {/* Bottom Controls */}
              <div className="relative z-10 flex items-center justify-between px-4 py-3 text-xs text-white/80">
                {String(activeStory.author?._id) === user?._id ? (
                  <button
                    type="button"
                    onClick={() => void loadStoryViewers(activeStory)}
                    aria-label={`View ${activeStory.viewCount ?? 0} story viewers`}
                    className="inline-flex items-center gap-1.5 font-mono hover:text-white cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {activeStory.viewCount ?? 0} views
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Eye className="h-3.5 w-3.5" />
                    {activeStory.viewCount ?? 0} views
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => openStory(Math.max(0, activeIndex - 1))}
                    aria-label="Previous story"
                    className="rounded-full bg-white/15 p-2 hover:bg-white/25 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= orderedStories.length - 1}
                    onClick={() => openStory(Math.min(orderedStories.length - 1, activeIndex + 1))}
                    aria-label="Next story"
                    className="rounded-full bg-white/15 p-2 hover:bg-white/25 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {viewersOpen && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <button
              type="button"
              onClick={() => setViewersOpen(false)}
              aria-label="Close story viewers"
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm cursor-default"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="story-viewers-title"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[var(--panel-surface,#111626)]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <h2 id="story-viewers-title" className="text-sm font-semibold text-slate-900 dark:text-white">
                  Story viewers
                </h2>
                <button
                  type="button"
                  onClick={() => setViewersOpen(false)}
                  aria-label="Close story viewers"
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto p-4">
                {viewersLoading ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">Loading viewers...</p>
                ) : viewersError ? (
                  <p className="text-sm text-rose-500">{viewersError}</p>
                ) : storyViewers.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No views yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {storyViewers.map((viewer) => (
                      <li key={viewer._id} className="flex items-center gap-3">
                        <Avatar src={viewer.avatarUrl} name={viewer.name} size="sm" />
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {viewer.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
