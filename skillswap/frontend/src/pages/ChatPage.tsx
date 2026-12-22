import { VoiceRecorder } from '../components/VoiceRecorder.tsx';
import { LoadError } from '../components/LoadError.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Send,
  Smile,
  MessageSquare,
  Check,
  CheckCheck,
  ArrowLeft,
  Mic,
  Phone,
  Video,
  Play,
  Pause,
  Paperclip,
  FileText,
  Download,
  PhoneMissed,
  PhoneCall,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { useCall } from '../context/CallContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { ChatMessage, ConversationSummary, FriendRequest, User } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import { StoryBar } from '../components/StoryBar.tsx';
import { Avatar, Button, EmptyState, Skeleton } from '../components/ui/index.tsx';
import { formatClockTime, formatRelativeTime } from '../utils/format.ts';

const QUICK_EMOJIS = ['👋', '🙌', '🔥', '💻', '📚', '✅', '🚀', '🙏', '😊', '🎯'];

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VoiceMessagePlayer({
  src,
  duration,
  isMine,
}: {
  src: string;
  duration: number;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { showToast } = useToast();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().catch(() => {
        setPlaying(false);
        showToast('Could not play this voice message. Try again.', 'error');
      });
    }
  };

  return (
    <div className="flex items-center gap-2.5 w-[min(185px,44vw)]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={() => {
          const el = audioRef.current;
          if (!el) return;
          const length = Number.isFinite(el.duration) ? el.duration : duration;
          if (length > 0) setProgress(Math.min(100, (el.currentTime / length) * 100));
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer ${
          isMine
            ? 'bg-white/20 text-white hover:bg-white/30'
            : 'bg-[var(--brand-fill,#6950D9)]/15 text-[var(--brand-ink,#6950D9)] hover:bg-[var(--brand-fill,#6950D9)]/25 dark:text-violet-300'
        }`}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
      </button>

      <div className="flex-1 space-y-1">
        <div
          className={`h-1.5 w-full overflow-hidden rounded-full ${
            isMine ? 'bg-white/25' : 'bg-slate-200 dark:bg-slate-700'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all ${
              isMine ? 'bg-white' : 'bg-[var(--brand-fill,#6950D9)] dark:bg-violet-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p
          className={`font-mono text-[10px] tabular-nums ${
            isMine ? 'text-indigo-100/90' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          Voice · {formatSec(duration || 1)}
        </p>
      </div>
    </div>
  );
}

export default function ChatPage() {
  const { user } = useAuth();
  const { socket, onlineMap, refreshUnreadSummary } = useSocket();
  const { startCall } = useCall();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedUserId = searchParams.get('user') || '';

  const activePeer = useRef(selectedUserId);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [allPeers, setAllPeers] = useState<User[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [activePartner, setActivePartner] = useState<User | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const [recordingFor, setRecordingFor] = useState('');
  const [sendingVoice, setSendingVoice] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // A socket echo and a send response can both deliver the same saved message.
  const appendMessage = (peerId: string, message: ChatMessage) => {
    if (peerId !== activePeer.current || !message?._id) return;
    setMessages((current) =>
      current.some((item) => item._id === message._id) ? current : [...current, message]
    );
  };

  const loadConversations = async () => {
    setListFailed(false);
    try {
      const [cRes, uRes, fRes] = await Promise.all([
        api.get<{ conversations: ConversationSummary[] }>('/conversations'),
        api.get<{ users: User[] }>('/users'),
        api.get<{ requests: FriendRequest[] }>('/friends').catch(() => ({ data: { requests: [] as FriendRequest[] } })),
      ]);
      setConversations(cRes.data.conversations || []);
      setAllPeers((uRes.data.users || []).filter((u) => u._id !== user?._id));
      const acceptedIds = (fRes.data.requests || [])
        .filter((fr) => fr.status === 'accepted')
        .map((fr) =>
          String(fr.sender?._id) === user?._id ? String(fr.receiver?._id) : String(fr.sender?._id)
        )
        .filter(Boolean);
      setFriendIds(acceptedIds);
    } catch {
      setListFailed(true);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, [user?._id]);

  useEffect(() => {
    activePeer.current = selectedUserId;
    setRecordingFor('');
    if (!selectedUserId) {
      setActivePartner(null);
      setMessages([]);
      return;
    }

    let cancelled = false;
    setMessages([]);
    setActivePartner(null);
    setLoadingMsgs(true);
    setPartnerTyping(false);

    api
      .get<{ partner: User; messages: ChatMessage[] }>(`/messages/${selectedUserId}`)
      .then((res) => {
        if (cancelled) return;
        setActivePartner(res.data.partner);
        // Keep messages delivered while the history request was in flight.
        const history = res.data.messages || [];
        const ids = new Set(history.map((message) => message._id));
        setMessages((live) => [...history, ...live.filter((message) => !ids.has(message._id))]);
        setConversations((prev) =>
          prev.map((c) => (c.partner._id === selectedUserId ? { ...c, unreadCount: 0 } : c))
        );
        socket?.emit('chat:read', { partnerId: selectedUserId });
        refreshUnreadSummary();
      })
      .catch((err) => {
        if (!cancelled) showToast(extractErrorMessage(err), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedUserId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  useEffect(() => {
    if (!socket) return;

    const onMessage = (msg: ChatMessage) => {
      const senderId = typeof msg.sender === 'object' ? msg.sender._id : String(msg.sender);
      const receiverId = typeof msg.receiver === 'object' ? msg.receiver._id : String(msg.receiver);
      const peerId = senderId === user?._id ? receiverId : senderId;

      if (peerId === selectedUserId) {
        appendMessage(peerId, msg);
        if (senderId === selectedUserId) {
          socket.emit('chat:read', { partnerId: selectedUserId });
        }
      }

      loadConversations();
    };

    const onTyping = (payload: { senderId: string; isTyping: boolean }) => {
      if (payload.senderId === selectedUserId) {
        setPartnerTyping(payload.isTyping);
      }
    };

    const onReadReceipt = (payload: { readerId: string; readAt: string }) => {
      if (payload.readerId === selectedUserId) {
        setMessages((prev) =>
          prev.map((m) => {
            const sId = typeof m.sender === 'object' ? m.sender._id : String(m.sender);
            if (sId === user?._id && !m.readAt) {
              return { ...m, readAt: payload.readAt };
            }
            return m;
          })
        );
      }
    };

    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('chat:readReceipt', onReadReceipt);
    socket.on('friend:update', loadConversations);

    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('chat:readReceipt', onReadReceipt);
      socket.off('friend:update', loadConversations);
    };
  }, [socket, selectedUserId, user?._id]);

  const handleTyping = (value: string) => {
    setText(value);
    if (!socket || !selectedUserId) return;
    socket.emit('chat:typing', { receiverId: selectedUserId, isTyping: true });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      socket.emit('chat:typing', { receiverId: selectedUserId, isTyping: false });
    }, 1200);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !selectedUserId) return;

    setText('');
    setEmojiOpen(false);
    socket?.emit('chat:typing', { receiverId: selectedUserId, isTyping: false });

    if (socket?.connected) {
      socket.emit(
        'chat:send',
        { receiverId: selectedUserId, text: trimmed },
        (ack: { ok: boolean; message?: ChatMessage; error?: string }) => {
          if (ack?.ok && ack.message) {
            appendMessage(selectedUserId, ack.message);
          } else if (!ack?.ok) {
            showToast(ack?.error || 'Could not send message.', 'error');
          }
        }
      );
    } else {
      try {
        const { data } = await api.post<{ message: ChatMessage }>('/messages', {
          receiverId: selectedUserId,
          text: trimmed,
        });
        appendMessage(selectedUserId, data.message);
        loadConversations();
      } catch (err) {
        showToast(extractErrorMessage(err), 'error');
      }
    }
  };

  const handleFileShare = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedUserId) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Study attachment must be under 10MB.', 'error');
      return;
    }

    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('receiverId', selectedUserId);
      const { data } = await api.post<{ message: ChatMessage }>('/messages/file', fd);
      appendMessage(selectedUserId, data.message);
      loadConversations();
      showToast(`Shared ${file.name}`, 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const sendVoice = async (blob: Blob, duration: number) => {
    setRecordingFor('');
    setSendingVoice(true);
    try {
      const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
      const fd = new FormData();
      fd.append('audio', blob, 'voice-message.' + extension);
      fd.append('receiverId', selectedUserId);
      fd.append('duration', String(duration));
      const { data } = await api.post<{ message: ChatMessage }>('/messages/voice', fd);
      appendMessage(selectedUserId, data.message);
      loadConversations();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSendingVoice(false);
    }
  };

  const convPartnerIds = new Set(conversations.map((c) => c.partner._id));
  const otherPeers = allPeers.filter((p) => !convPartnerIds.has(p._id));

  const partnerOnline = activePartner
    ? onlineMap[activePartner._id] ?? activePartner.isOnline
    : false;

  return (
    <AppShell>
      <div className="h-[calc(100dvh-176px)] md:h-[calc(100dvh-112px)] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm dark:border-slate-800 dark:bg-[var(--panel-surface,#111626)]/95 flex">
        {/* Conversation List Sidebar */}
        <div
          className={`w-full lg:w-64 xl:w-80 shrink-0 border-r border-slate-200 dark:border-slate-800 flex flex-col ${
            selectedUserId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="border-b border-slate-100 p-4 dark:border-slate-800">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Messages
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Text, voice notes, study files & calls
            </p>
          </div>

          <StoryBar variant="messenger" friendIds={friendIds} onlineMap={onlineMap} />

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {listFailed ? <LoadError subject="conversations" retry={loadConversations} /> : loadingList ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-14 w-full" />
                ))}
              </div>
            ) : (
              <>
                {conversations.map((conv) => {
                  const online = onlineMap[conv.partner._id] ?? conv.partner.isOnline;
                  const active = conv.partner._id === selectedUserId;
                  const previewText =
                    conv.lastMessage?.messageType === 'voice'
                      ? `Voice message (${formatSec(conv.lastMessage?.audioDuration || 1)})`
                      : conv.lastMessage?.messageType === 'file'
                      ? `Study file: ${conv.lastMessage?.fileName || 'Attachment'}`
                      : conv.lastMessage?.text;
                  return (
                    <button
                      key={conv.conversationId}
                      type="button"
                      onClick={() => setSearchParams({ user: conv.partner._id })}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[var(--brand-fill,#6950D9)]/12 to-cyan-500/10 dark:from-[var(--brand-fill,#7C66E8)]/20 dark:to-cyan-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Avatar
                        src={conv.partner.avatarUrl}
                        name={conv.partner.name}
                        size="md"
                        isOnline={online}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {conv.partner.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {formatRelativeTime(conv.lastMessage?.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {previewText}
                          </p>
                          {conv.unreadCount > 0 && (
                            <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-1 font-mono text-[10px] font-semibold text-white">
                              {conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {otherPeers.length > 0 && (
                  <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/40">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Start a conversation with campus peers
                    </p>
                  </div>
                )}

                {otherPeers.map((peer) => {
                  const online = onlineMap[peer._id] ?? peer.isOnline;
                  return (
                    <button
                      key={peer._id}
                      type="button"
                      onClick={() => setSearchParams({ user: peer._id })}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer ${
                        peer._id === selectedUserId ? 'bg-[var(--brand-fill,#6950D9)]/[0.08]' : ''
                      }`}
                    >
                      <Avatar src={peer.avatarUrl} name={peer.name} size="sm" isOnline={online} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                          {peer.name}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {peer.department}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Active Conversation Thread */}
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            !selectedUserId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!selectedUserId ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare className="h-6 w-6" />}
                title="Select a conversation"
                description="Send text messages, voice notes, study files, or launch an audio/video call."
              />
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-3 sm:px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 basis-[175px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setSearchParams({})}
                    aria-label="Back to conversations"
                    className="lg:hidden shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {activePartner && (
                    <>
                      <Link to={`/profile/${activePartner._id}`} className="shrink-0">
                        <Avatar
                          src={activePartner.avatarUrl}
                          name={activePartner.name}
                          size="md"
                          isOnline={partnerOnline}
                        />
                      </Link>
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <Link
                          to={`/profile/${activePartner._id}`}
                          className="truncate text-sm font-semibold text-slate-900 hover:text-[var(--brand-ink,#6950D9)] dark:text-white block"
                        >
                          {activePartner.name}
                        </Link>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {partnerTyping
                            ? 'Typing...'
                            : partnerOnline
                            ? 'Online now'
                            : `Last seen ${formatRelativeTime(activePartner.lastSeen)}`}
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {activePartner && (
                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
                    <button
                      type="button"
                      onClick={() => startCall(activePartner, 'audio')}
                      title="Start audio call"
                      aria-label="Start audio call"
                      className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-emerald-600 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startCall(activePartner, 'video')}
                      title="Start video call"
                      aria-label="Start video call"
                      className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-[var(--brand-ink,#6950D9)] hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-violet-400 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Video className="h-4 w-4" />
                    </button>
                    <Link to={`/profile/${activePartner._id}`} className="hidden sm:inline-flex">
                      <Button size="sm" variant="outline" className="h-8 sm:h-9 px-2.5 sm:px-3">
                        Profile
                      </Button>
                    </Link>
                  </div>
                )}
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-[var(--panel-base,#0B0E17)]/50">
                {loadingMsgs ? (
                  <div className="space-y-3">
                    <Skeleton className="h-12 w-2/3" />
                    <Skeleton className="h-12 w-1/2 ml-auto" />
                    <Skeleton className="h-12 w-3/5" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    Say salam, share study notes, record a voice message, or start an audio/video session!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const senderId =
                      typeof msg.sender === 'object' ? msg.sender._id : String(msg.sender);
                    const isMine = senderId === user?._id;
                    const isVoice = msg.messageType === 'voice' && Boolean(msg.audioUrl);
                    const isFile = msg.messageType === 'file' && Boolean(msg.fileUrl);
                    const isCall = msg.messageType === 'call';

                    if (isCall) {
                      const missed = msg.callInfo?.status === 'missed' || msg.callInfo?.status === 'declined';
                      return (
                        <div key={msg._id} className="flex justify-center">
                          <div
                            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                              missed
                                ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                            }`}
                          >
                            {missed ? (
                              <PhoneMissed className="h-3.5 w-3.5" />
                            ) : (
                              <PhoneCall className="h-3.5 w-3.5" />
                            )}
                            <span>{msg.text}</span>
                            <span className="font-mono text-[10px] opacity-75">
                              · {formatClockTime(msg.createdAt)}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <motion.div
                        key={msg._id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            isMine
                              ? 'bg-gradient-to-r from-[var(--brand-fill,#6950D9)] to-indigo-600 text-white rounded-br-sm'
                              : 'border border-slate-200 bg-white text-slate-800 rounded-bl-sm dark:border-slate-800 dark:bg-[var(--panel-raised,#171C2D)] dark:text-slate-100'
                          }`}
                        >
                          {isVoice ? (
                            <VoiceMessagePlayer
                              src={msg.audioUrl!}
                              duration={msg.audioDuration || 1}
                              isMine={isMine}
                            />
                          ) : isFile ? (
                            <a
                              href={msg.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              download={msg.fileName}
                              className={`flex items-center gap-3 rounded-xl p-2 transition-colors ${
                                isMine
                                  ? 'bg-white/15 hover:bg-white/25 text-white'
                                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 dark:bg-slate-800/70 dark:text-slate-100'
                              }`}
                            >
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                  isMine
                                    ? 'bg-white/20 text-white'
                                    : 'bg-[var(--brand-fill,#6950D9)]/10 text-[var(--brand-ink,#6950D9)] dark:text-violet-300'
                                }`}
                              >
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold">
                                  {msg.fileName || 'Study Attachment'}
                                </p>
                                <p
                                  className={`font-mono text-[10px] ${
                                    isMine ? 'text-indigo-100/80' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {formatBytes(msg.fileSize)}
                                </p>
                              </div>
                              <Download className="h-4 w-4 shrink-0 opacity-80" />
                            </a>
                          ) : (
                            <p className="whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-1 font-mono text-[10px] ${
                              isMine ? 'text-indigo-100/80' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatClockTime(msg.createdAt)}</span>
                            {isMine &&
                              (msg.readAt ? (
                                <CheckCheck className="h-3 w-3 text-cyan-200" />
                              ) : (
                                <Check className="h-3 w-3" />
                              ))}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })
                )}
                {partnerTyping && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-[var(--panel-raised,#171C2D)] dark:text-slate-400">
                      Typing...
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              {recordingFor === selectedUserId && recordingFor ? (
                <VoiceRecorder onCancel={() => setRecordingFor('')} onSend={sendVoice} />
              ) : (
                <form
                  onSubmit={handleSend}
                  className="relative flex items-center gap-2 border-t border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-[var(--panel-surface,#111626)]"
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setEmojiOpen((o) => !o)}
                      aria-label="Insert emoji"
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Smile className="h-5 w-5" />
                    </button>
                    {emojiOpen && (
                      <div className="absolute bottom-12 left-0 z-20 flex gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        {QUICK_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              handleTyping(text + em);
                              setEmojiOpen(false);
                            }}
                            className="rounded-lg p-1.5 text-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <label
                    title="Attach study notes or PDF"
                    className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-[var(--brand-ink,#6950D9)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 ${
                      uploadingFile ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Paperclip className="h-4 w-4" />
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.zip,.png,.jpg,.jpeg,.webp"
                      onChange={handleFileShare}
                      disabled={uploadingFile}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="text"
                    value={text}
                    onChange={(e) => handleTyping(e.target.value)}
                    placeholder="Write a message..."
                    className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-ink,#6950D9)] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />

                  <button
                    type="button"
                    disabled={sendingVoice}
                    onClick={() => setRecordingFor(selectedUserId)}
                    title="Record voice message"
                    aria-label="Record voice message"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-[var(--brand-ink,#6950D9)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="h-4 w-4" />
                  </button>

                  <Button type="submit" disabled={!text.trim()}>
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">Send</span>
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
