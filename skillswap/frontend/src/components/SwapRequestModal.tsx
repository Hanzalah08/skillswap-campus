import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Calendar, Clock, MapPin, MessageSquare, Phone, Users, Video } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { SessionMode, User } from '../types/index.ts';
import { Avatar, Button, Input, Modal, Textarea } from './ui/index.tsx';
import { getPeerId } from '../utils/matches.ts';

const DEFAULT_LOCATIONS: Record<'in-person' | 'audio' | 'video' | 'chat', string> = {
  'in-person': 'CS Block / Central Library',
  audio: 'SkillSwap Audio Call',
  video: 'SkillSwap Video Call',
  chat: 'SkillSwap Chat',
};

const ALL_DEFAULT_LOCATIONS = new Set(Object.values(DEFAULT_LOCATIONS));

export function SwapRequestModal({
  open,
  onClose,
  partner,
  defaultOffered,
  defaultRequested,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  partner: User | null;
  defaultOffered?: string;
  defaultRequested?: string;
  onSuccess?: () => void;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [offeredSkill, setOfferedSkill] = useState('');
  const [requestedSkill, setRequestedSkill] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('15:00');
  const [sessionMode, setSessionMode] = useState<SessionMode>('in-person');
  const [sessionLocation, setSessionLocation] = useState(DEFAULT_LOCATIONS['in-person']);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && partner) {
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      setOfferedSkill(defaultOffered || user?.skillsToTeach?.[0] || '');
      setRequestedSkill(defaultRequested || partner.skillsToTeach?.[0] || '');
      setScheduledDate(tomorrow);
      setScheduledTime('15:00');
      setSessionMode('in-person');
      setSessionLocation(DEFAULT_LOCATIONS['in-person']);
      setMessage(
        `Salam ${partner.name.split(' ')[0]}! Would you like to swap ${
          defaultOffered || user?.skillsToTeach?.[0] || 'skills'
        } for ${defaultRequested || partner.skillsToTeach?.[0] || 'mentoring'}?`
      );
    }
  }, [open, partner, defaultOffered, defaultRequested, user?.skillsToTeach]);

  const handleSelectMode = (nextMode: 'in-person' | 'audio' | 'video' | 'chat') => {
    setSessionMode(nextMode);
    if (!sessionLocation.trim() || ALL_DEFAULT_LOCATIONS.has(sessionLocation.trim())) {
      setSessionLocation(DEFAULT_LOCATIONS[nextMode]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner) return;
    const receiverId = getPeerId(partner);
    if (!receiverId) {
      showToast('This peer profile is unavailable. Please refresh and try again.', 'error');
      return;
    }
    if (!offeredSkill.trim() || !requestedSkill.trim()) {
      showToast('Please specify both the skill you offer and the skill you want.', 'error');
      return;
    }
    setSubmitting(true);
    const fallbackLocation =
      sessionMode === 'audio'
        ? DEFAULT_LOCATIONS.audio
        : sessionMode === 'video' || sessionMode === 'online'
        ? DEFAULT_LOCATIONS.video
        : sessionMode === 'chat'
        ? DEFAULT_LOCATIONS.chat
        : 'COMSATS Wah Campus';
    try {
      await api.post('/requests', {
        receiverId,
        offeredSkill: offeredSkill.trim(),
        requestedSkill: requestedSkill.trim(),
        scheduledDate,
        scheduledTime,
        sessionMode,
        sessionLocation: sessionLocation.trim() || fallbackLocation,
        message: message.trim(),
      });
      showToast(`Swap request & session proposal sent to ${partner.name}!`, 'success');
      onSuccess?.();
      onClose();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Propose & Schedule a Skill Swap"
      description="Trade knowledge directly with your peer — zero fees, scheduled your way."
    >
      {partner && (
        <motion.form
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          <div className="flex items-center gap-3 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-violet-50/70 to-cyan-50/70 p-3 dark:border-violet-500/20 dark:from-violet-950/30 dark:to-cyan-950/20">
            <Avatar src={partner.avatarUrl} name={partner.name} size="md" isOnline={partner.isOnline} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {partner.name}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {partner.department} · Sem {partner.semester}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Skill you will teach"
              placeholder="e.g. React & TypeScript"
              value={offeredSkill}
              onChange={(e) => setOfferedSkill(e.target.value)}
              required
            />
            <Input
              label={`Skill to learn from ${partner.name.split(' ')[0]}`}
              placeholder="e.g. Figma UI Systems"
              value={requestedSkill}
              onChange={(e) => setRequestedSkill(e.target.value)}
              required
            />
          </div>

          {/* Session Scheduling Controls */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Preferred Session Slot
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <Calendar className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)]" />
                  Date
                </label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-cyan-600" />
                  Time
                </label>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSelectMode('in-person')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  sessionMode === 'in-person'
                    ? 'border-[var(--brand-ink,#6950D9)] bg-[var(--brand-fill,#6950D9)]/10 text-[var(--brand-ink,#6950D9)] dark:border-violet-400 dark:text-violet-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                In-Person Campus
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('audio')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  sessionMode === 'audio'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                <Phone className="h-3.5 w-3.5" />
                Audio Call
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('video')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  sessionMode === 'video' || sessionMode === 'online'
                    ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Video Call
              </button>
              <button
                type="button"
                onClick={() => handleSelectMode('chat')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  sessionMode === 'chat'
                    ? 'border-fuchsia-500 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat Session
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                Meeting Spot or Link
              </label>
              <input
                type="text"
                value={sessionLocation}
                onChange={(e) => setSessionLocation(e.target.value)}
                placeholder="e.g. Library Study Room 2, Audio Call, Video Call, or Chat"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <Textarea
            label="Short introduction"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Add any topics or prep notes..."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Send Swap Request
            </Button>
          </div>
        </motion.form>
      )}
    </Modal>
  );
}
