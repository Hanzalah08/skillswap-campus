import { presentSkill, skillName as canonicalName, skillCategory as categoryFor } from '../../../shared/skills.ts';
import { LoadError } from '../components/LoadError.tsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Plus, GraduationCap, Search, Pencil, Trash2, BookOpen, Sparkles, X } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { Skill, SkillLevel, SkillType, User } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import {
  Avatar,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Tabs,
  Textarea,
} from '../components/ui/index.tsx';
import { SKILL_CATEGORIES } from '../utils/format.ts';
import { getSkillSuggestions, normalizeSearchText } from '../utils/skillSearch.ts';
import { safeJoin } from '../utils/skillFields.ts';

export default function SkillsPage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [levelFilter, setLevelFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'all' | SkillType>('all');

  const [skills, setSkills] = useState<Skill[]>([]);
  const [directorySkillNames, setDirectorySkillNames] = useState<string[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [skillCategory, setSkillCategory] = useState<string>(SKILL_CATEGORIES[0]);
  const [level, setLevel] = useState<SkillLevel>('Intermediate');
  const [type, setType] = useState<SkillType>('teach');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);
  const safeSearch = normalizeSearchText(search);

  const fetchSkills = async (overrideSearch?: string) => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const qVal = normalizeSearchText(overrideSearch ?? search);
      const params: Record<string, string> = {};
      if (qVal) params.q = qVal;
      if (category !== 'All') params.category = category;
      if (levelFilter !== 'All') params.level = levelFilter;
      if (typeFilter !== 'all') params.type = typeFilter;
      if (scope === 'mine' && user) params.owner = user._id;

      const { data } = await api.get<{ skills: Skill[] }>('/skills', { params });
      const fetched = Array.isArray(data?.skills)
        ? data.skills
            .filter((skill): skill is Skill => Boolean(skill) && typeof skill === 'object')
            .filter((skill) => {
              const ownerName = typeof skill.owner === 'string' ? '' : skill.owner?.name || '';
              return !ownerName.toLowerCase().startsWith('demo student');
            })
        : [];
      setSkills(fetched.map(presentSkill));
      if (!qVal && fetched.length > 0) {
        setDirectorySkillNames((prev) =>
          Array.from(
            new Set([
              ...prev,
              ...fetched.map((s) => normalizeSearchText(s?.name)).filter(Boolean),
              ...(Array.isArray(user?.skillsToTeach) ? user.skillsToTeach : [])
                .map(normalizeSearchText)
                .filter(Boolean),
              ...(Array.isArray(user?.skillsToLearn) ? user.skillsToLearn : [])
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
    const timer = setTimeout(() => {
      fetchSkills(search);
    }, 160);
    return () => clearTimeout(timer);
  }, [search, scope, category, levelFilter, typeFilter]);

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
    () => getSkillSuggestions(safeSearch, directorySkillNames, 7),
    [safeSearch, directorySkillNames]
  );

  const openCreateModal = (prefillName = '') => {
    setEditingSkill(null);
    setName(prefillName);
    setSkillCategory(SKILL_CATEGORIES[0]);
    setLevel('Intermediate');
    setType('teach');
    setDescription('');
    setTagsText('');
    setModalOpen(true);
  };

  const openEditModal = (sk: Skill) => {
    setEditingSkill(sk);
    setName(canonicalName(sk.name));
    setSkillCategory(normalizeSearchText(sk?.category) || SKILL_CATEGORIES[0]);
    setLevel(sk?.level || 'Intermediate');
    setType(sk?.type || 'teach');
    setDescription(normalizeSearchText(sk?.description));
    setTagsText(
      safeJoin(
        (Array.isArray(sk?.tags) ? sk.tags : []).map(normalizeSearchText).filter(Boolean),
        ', '
      )
    );
    setModalOpen(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = normalizeSearchText(name);
    if (cleanName.length < 2) {
      showToast('Skill name must be at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: canonicalName(cleanName),
        category: categoryFor(cleanName, skillCategory),
        level,
        type,
        description: normalizeSearchText(description),
        tags: String(tagsText ?? '')
          .split(',')
          .map(normalizeSearchText)
          .filter(Boolean),
      };

      if (editingSkill) {
        await api.put(`/skills/${editingSkill._id}`, payload);
        showToast('Skill updated.', 'success');
      } else {
        await api.post('/skills', payload);
        showToast('Skill added to your profile!', 'success');
      }
      setModalOpen(false);
      fetchSkills();
      refreshUser();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/skills/${deleteTarget._id}`);
      setSkills((prev) => prev.filter((s) => s._id !== deleteTarget._id));
      showToast('Skill removed.', 'info');
      setDeleteTarget(null);
      refreshUser();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Skill Directory
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Manage what you teach & want to learn, or browse skills offered across COMSATS Wah.
            </p>
          </div>
          <Button onClick={() => openCreateModal()}>
            <Plus className="h-4 w-4" />
            Add Skill
          </Button>
        </div>

        {/* Scope & Filter Controls */}
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              layoutId="skill-scope-tabs"
              value={scope}
              onChange={(v) => setScope(v)}
              items={[
                { id: 'all', label: 'Campus Directory' },
                { id: 'mine', label: 'My Skills' },
              ]}
            />
            <Tabs
              layoutId="skill-type-tabs"
              value={typeFilter}
              onChange={(v) => setTypeFilter(v)}
              items={[
                { id: 'all', label: 'All Types' },
                { id: 'teach', label: 'Teaching' },
                { id: 'learn', label: 'Learning' },
              ]}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSuggestOpen(false);
              fetchSkills(search);
            }}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12"
          >
            <div ref={searchBoxRef} className="relative sm:col-span-2 lg:col-span-5">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={String(search ?? '')}
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSuggestOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSuggestOpen(false);
                }}
                placeholder="Search skill name (e.g. h for HTML), tags..."
                aria-label="Search skills"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {safeSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSuggestOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-2.5 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {suggestOpen && safeSearch.length > 0 && suggestions.length > 0 && (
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
                          setSearch(sug.label);
                          setSuggestOpen(false);
                          fetchSkills(sug.label);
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
                          {sug.isTypoCorrection
                            ? 'Did you mean?'
                            : sug.isFromDirectory
                            ? 'In directory'
                            : 'Skill'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-3">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="All">All Categories</option>
                {SKILL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div className="lg:col-span-2">
              <Select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
                <option value="All">All Levels</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </Select>
            </div>
            <div className="sm:col-span-2 lg:col-span-2">
              <Button type="submit" variant="secondary" className="w-full">
                Apply
              </Button>
            </div>
          </form>
        </Card>

        {/* Typo hint banner when user typed a misspelled query and results matched a suggestion */}
        {!loading && safeSearch.length >= 3 && suggestions[0]?.isTypoCorrection && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-[var(--brand-ink,#6950D9)] dark:text-violet-400" />
            <span>Showing smart matches for</span>
            <button
              type="button"
              onClick={() => {
                setSearch(suggestions[0].label);
                fetchSkills(suggestions[0].label);
              }}
              className="font-semibold text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400 cursor-pointer"
            >
              {suggestions[0].label}
            </button>
          </div>
        )}

        {/* Skills Grid */}
        {loadFailed ? <LoadError subject="skills" retry={() => fetchSkills()} /> : loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((k) => (
              <Skeleton key={k} className="h-44 w-full" />
            ))}
          </div>
        ) : skills.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-6 w-6" />}
            title={safeSearch ? `No skills listed for "${safeSearch}" yet` : 'No skills match your filters'}
            description={
              safeSearch
                ? 'Be the first to list this skill module, or search Smart Matches for peers who know it.'
                : 'Add a new teaching or learning skill, or adjust your search filters.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {safeSearch && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      navigate(`/matches?q=${encodeURIComponent(suggestions[0]?.label || safeSearch)}`)
                    }
                  >
                    Find Peers for {suggestions[0]?.label || safeSearch}
                  </Button>
                )}
                <Button onClick={() => openCreateModal(suggestions[0]?.label || safeSearch)}>
                  <Plus className="h-4 w-4" />
                  {safeSearch
                    ? `Add "${suggestions[0]?.label || safeSearch}"`
                    : 'Add First Skill'}
                </Button>
              </div>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {skills.map((sk, idx) => {
              const owner = sk?.owner && typeof sk.owner === 'object' ? (sk.owner as User) : null;
              const skillName = normalizeSearchText(sk?.name) || 'Unnamed skill';
              const skillCategory = normalizeSearchText(sk?.category) || 'Other';
              const skillLevel = normalizeSearchText(sk?.level) || 'Intermediate';
              const skillDescription =
                normalizeSearchText(sk?.description) || 'No description provided yet.';
              const skillTags = (Array.isArray(sk?.tags) ? sk.tags : [])
                .map(normalizeSearchText)
                .filter(Boolean);
              const ownerId = normalizeSearchText(owner?._id);
              const ownerName = normalizeSearchText(owner?.name) || 'Student';
              const isMine = owner
                ? ownerId === user?._id
                : normalizeSearchText(sk?.owner) === user?._id;
              return (
                <motion.div
                  key={sk._id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.24) }}
                >
                  <Card className="flex h-full min-w-0 flex-col justify-between p-5 hover:shadow-md">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      {sk.type === 'teach' ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                          <GraduationCap size={17} /> Offering
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/15 px-3 py-1.5 text-sm font-semibold text-sky-800 dark:text-sky-300">
                          <BookOpen size={16} /> Seeking
                        </span>
                      )}
                      <span className="text-sm text-[var(--text-secondary)]">{skillLevel}</span>
                    </div>
                    <h3 className="mt-4 font-display text-xl font-bold tracking-tight">{skillName}</h3>
                    <p className="mt-1 text-sm font-medium text-[var(--brand-ink)]">{skillCategory}</p>
                    <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {skillDescription}
                    </p>

                    {skillTags.length > 0 && (
                      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                        {safeJoin(skillTags.map((tag) => `#${tag}`), ' · ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
                    {owner ? (
                      <Link
                        to={`/profile/${ownerId}`}
                        className="flex items-center gap-2 min-w-0 hover:opacity-80"
                      >
                        <Avatar
                          src={typeof owner.avatarUrl === 'string' ? owner.avatarUrl : undefined}
                          name={ownerName}
                          size="sm"
                        />
                        <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-300">
                          {isMine ? 'You' : ownerName}
                        </span>
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-500">Student</span>
                    )}

                    {isMine ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(sk)}
                          aria-label="Edit skill"
                          className="rounded-lg p-2.5 text-slate-600 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <Pencil className="h-[18px] w-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(sk)}
                          aria-label="Delete skill"
                          className="rounded-lg p-2.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-[18px] w-[18px]" />
                        </button>
                      </div>
                    ) : (
                      owner && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/profile/${ownerId}`)}
                        >
                          View Peer
                        </Button>
                      )
                    )}
                  </div>
                </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Skill Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingSkill ? 'Edit Skill' : 'Add a New Skill'}
        description="Skills are automatically synced with the Smart Matching engine."
      >
        <form onSubmit={handleSaveSkill} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 block">
              Skill Direction
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setType('teach')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  type === 'teach'
                    ? 'border-[var(--brand-ink,#6950D9)] bg-gradient-to-r from-[var(--brand-fill,#6950D9)] to-cyan-500 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                I Can Teach
              </button>
              <button
                type="button"
                onClick={() => setType('learn')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  type === 'learn'
                    ? 'border-amber-500 bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Want to Learn
              </button>
            </div>
          </div>

          <Input
            label="Skill Name"
            placeholder="e.g. React & TypeScript"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={categoryFor(name, skillCategory)}
              disabled={Boolean(categoryFor(name, ''))}
              onChange={(e) => setSkillCategory(e.target.value)}
            >
              {SKILL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              label="Proficiency"
              value={level}
              onChange={(e) => setLevel(e.target.value as SkillLevel)}
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </Select>
          </div>

          <Textarea
            label="Description"
            rows={3}
            placeholder="Describe what topics you cover or want help with..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <Input
            label="Tags (comma separated)"
            placeholder="react, hooks, frontend"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingSkill ? 'Save Changes' : 'Add Skill'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete skill?"
        message={`Are you sure you want to delete "${deleteTarget?.name}" from your skill profile?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
      />
    </AppShell>
  );
}
