import { LoadError } from '../components/LoadError.tsx';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Users,
  BookOpen,
  ArrowLeftRight,
  Star,
  AlertCircle,
  Ban,
  CheckCircle2,
  Trash2,
  Search,
  Sparkles,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import type { AdminStats, ReportItem, Skill, User } from '../types/index.ts';
import { AppShell } from '../components/Layout.tsx';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Skeleton,
  Tabs,
} from '../components/ui/index.tsx';
import { formatRelativeTime } from '../utils/format.ts';
import { normalizeSearchText } from '../utils/skillSearch.ts';

type AdminTab = 'overview' | 'users' | 'skills' | 'reports' | 'groq';

interface GroqSettings {
  model: string;
  modelSource: 'admin' | 'environment' | 'default';
  apiKeyConfigured: boolean;
}

export default function AdminPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [groqSettings, setGroqSettings] = useState<GroqSettings | null>(null);
  const [groqModel, setGroqModel] = useState('');
  const [groqSettingsLoading, setGroqSettingsLoading] = useState(false);
  const [groqSettingsSaving, setGroqSettingsSaving] = useState(false);

  const [blockTarget, setBlockTarget] = useState<User | null>(null);
  const [skillDeleteTarget, setSkillDeleteTarget] = useState<Skill | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);
  const loadAll = async () => {
    setLoadFailed(false);
    setLoading(true);
    try {
      const [stRes, uRes, skRes, repRes] = await Promise.all([
        api.get<AdminStats>('/admin/stats'),
        api.get<{ users: User[] }>('/admin/users'),
        api.get<{ skills: Skill[] }>('/admin/skills'),
        api.get<{ reports: ReportItem[] }>('/admin/reports'),
      ]);
      const summary = stRes.data;
      if (!summary?.kpis || ![summary.categories, summary.departments, summary.recentActivity].every(Array.isArray)) {
        throw new Error('Incomplete admin summary');
      }
      setStats(summary);
      setUsers(uRes.data.users || []);
      setSkills(skRes.data.skills || []);
      setReports(repRes.data.reports || []);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab !== 'groq') return;
    setGroqSettingsLoading(true);
    api
      .get<GroqSettings>('/admin/groq-settings')
      .then(({ data }) => {
        setGroqSettings(data);
        setGroqModel(data.model);
      })
      .catch((err) => showToast(extractErrorMessage(err), 'error'))
      .finally(() => setGroqSettingsLoading(false));
  }, [tab]);

  const saveGroqSettings = async (e: FormEvent) => {
    e.preventDefault();
    setGroqSettingsSaving(true);
    try {
      const { data } = await api.put<GroqSettings>('/admin/groq-settings', {
        model: groqModel.trim(),
      });
      setGroqSettings(data);
      setGroqModel(data.model);
      showToast('Groq model setting saved.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setGroqSettingsSaving(false);
    }
  };

  const resetGroqModel = async () => {
    setGroqSettingsSaving(true);
    try {
      const { data } = await api.put<GroqSettings>('/admin/groq-settings', { model: '' });
      setGroqSettings(data);
      setGroqModel(data.model);
      showToast('Groq model reset to the backend default.', 'success');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setGroqSettingsSaving(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!blockTarget) return;
    setActionBusy(true);
    try {
      const { data } = await api.patch<{ user: User }>(`/admin/users/${blockTarget._id}/block`);
      setUsers((prev) => prev.map((u) => (u._id === data.user._id ? data.user : u)));
      showToast(
        `${data.user.name} has been ${data.user.isBlocked ? 'blocked' : 'unblocked'}.`,
        'info'
      );
      setBlockTarget(null);
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSkill = async () => {
    if (!skillDeleteTarget) return;
    setActionBusy(true);
    try {
      await api.delete(`/admin/skills/${skillDeleteTarget._id}`);
      setSkills((prev) => prev.filter((s) => s._id !== skillDeleteTarget._id));
      showToast('Skill removed by moderator.', 'info');
      setSkillDeleteTarget(null);
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleReport = async (rep: ReportItem) => {
    try {
      const nextStatus = rep.status === 'open' ? 'resolved' : 'open';
      const { data } = await api.patch<{ report: ReportItem }>(`/admin/reports/${rep._id}`, {
        status: nextStatus,
      });
      setReports((prev) => prev.map((r) => (r._id === rep._id ? data.report : r)));
      showToast(`Report marked ${nextStatus}.`, 'success');
      loadAll();
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = normalizeSearchText(userSearch).toLowerCase();
    if (!q) return true;
    return [u?.name, u?.email, u?.regNo, u?.department].some((field) =>
      normalizeSearchText(field).toLowerCase().includes(q)
    );
  });

  if (loadFailed) return <AppShell><LoadError subject="admin data" retry={loadAll} /></AppShell>;

  const maxCategoryCount = Math.max(1, ...(stats?.categories.map((c) => c.count) || [1]));
  const maxDeptCount = Math.max(1, ...(stats?.departments.map((d) => d.count) || [1]));

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Admin Moderation Console
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Platform analytics, student account controls, skill moderation, and reports.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadAll}>
            Refresh Metrics
          </Button>
        </div>

        <Tabs
          layoutId="admin-tabs"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'overview', label: 'Analytics & Feed' },
            { id: 'users', label: 'Students', count: users.length },
            { id: 'skills', label: 'Skill Listings', count: skills.length },
            {
              id: 'reports',
              label: 'Reports',
              count: reports.filter((r) => r.status === 'open').length,
            },
            { id: 'groq', label: 'Groq AI' },
          ]}
        />

        {loading && !stats ? (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
            {[1, 2, 3, 4, 5].map((k) => (
              <Skeleton key={k} className="h-28 w-full" />
            ))}
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {tab === 'overview' && stats && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
                  <Card className="p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Total Students</span>
                      <Users className="h-4 w-4 text-[var(--brand-ink,#6950D9)]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {stats.kpis.totalUsers}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {stats.kpis.activeUsers} online now
                    </p>
                  </Card>

                  <Card className="p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Total Skills</span>
                      <BookOpen className="h-4 w-4 text-cyan-600" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {stats.kpis.totalSkills}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {stats.kpis.activeStories} active stories
                    </p>
                  </Card>

                  <Card className="p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Exchanges</span>
                      <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {stats.kpis.totalExchanges}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {stats.kpis.completedSwaps} completed
                    </p>
                  </Card>

                  <Card className="p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Avg Rating</span>
                      <Star className="h-4 w-4 text-amber-500" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {stats.kpis.avgRating > 0 ? stats.kpis.avgRating.toFixed(1) : 'N/A'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Across reviews</p>
                  </Card>

                  <Card className="p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Open Reports</span>
                      <AlertCircle className="h-4 w-4 text-rose-600" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {stats.kpis.openReports}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Moderation queue</p>
                  </Card>
                </div>

                {/* Charts & Activity */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <Card className="p-5 lg:col-span-6">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                      Skills by Category
                    </h2>
                    <div className="space-y-3">
                      {stats.categories.map((cat) => (
                        <div key={cat.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-700 dark:text-slate-300">{cat.name}</span>
                            <span className="font-mono font-medium text-slate-900 dark:text-white tabular-nums">
                              {cat.count}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-[var(--brand-fill,#6950D9)] dark:bg-[var(--brand-fill,#7C66E8)]"
                              style={{ width: `${Math.round((cat.count / maxCategoryCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card className="p-5 lg:col-span-6">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                      Students by Department
                    </h2>
                    <div className="space-y-3">
                      {stats.departments.map((dept) => (
                        <div key={dept.name} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-700 dark:text-slate-300">{dept.name}</span>
                            <span className="font-mono font-medium text-slate-900 dark:text-white tabular-nums">
                              {dept.count}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-cyan-500"
                              style={{ width: `${Math.round((dept.count / maxDeptCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card className="p-5 lg:col-span-12">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-4">
                      Recent Exchange Activity Feed
                    </h2>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {stats.recentActivity.map((act) => (
                        <div
                          key={act._id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <span className="text-slate-700 dark:text-slate-300">{act.summary}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <Badge
                              tone={
                                act.status === 'completed'
                                  ? 'success'
                                  : act.status === 'accepted'
                                  ? 'primary'
                                  : 'neutral'
                              }
                            >
                              {act.status}
                            </Badge>
                            <span className="font-mono text-slate-400">
                              {formatRelativeTime(act.updatedAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </div>
              </div>
            )}

            {/* USERS TAB */}
            {tab === 'users' && (
              <Card className="overflow-hidden">
                <div className="border-b border-slate-100 p-4 dark:border-slate-800">
                  <div className="relative max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={String(userSearch ?? '')}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter students by name, email, or regNo..."
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm focus:border-[var(--brand-ink,#6950D9)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Student</th>
                        <th className="px-4 py-3 font-medium">Reg No</th>
                        <th className="px-4 py-3 font-medium">Department</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {filteredUsers.map((u) => (
                        <tr key={u._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <Avatar src={u.avatarUrl} name={u.name} size="sm" isOnline={u.isOnline} />
                              <div>
                                <p className="font-medium text-slate-900 dark:text-white">{u.name}</p>
                                <p className="text-xs text-slate-500">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {u.regNo || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {u.department}
                          </td>
                          <td className="px-4 py-3">
                            {u.isBlocked ? (
                              <Badge tone="danger">Blocked</Badge>
                            ) : u.role === 'admin' ? (
                              <Badge tone="primary">Admin</Badge>
                            ) : (
                              <Badge tone="success">Active</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {u.role !== 'admin' && (
                              <Button
                                size="sm"
                                variant={u.isBlocked ? 'outline' : 'danger'}
                                onClick={() => setBlockTarget(u)}
                              >
                                <Ban className="h-3.5 w-3.5" />
                                {u.isBlocked ? 'Unblock' : 'Block'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* SKILLS TAB */}
            {tab === 'skills' && (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Skill</th>
                        <th className="px-4 py-3 font-medium">Category</th>
                        <th className="px-4 py-3 font-medium">Owner</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {skills.map((sk) => {
                        const owner = typeof sk.owner === 'object' ? (sk.owner as User) : null;
                        return (
                          <tr key={sk._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900 dark:text-white">{sk.name}</p>
                              <p className="text-xs text-slate-500 line-clamp-1">{sk.description}</p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              {sk.category}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                              {owner?.name || 'Student'}
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={sk.type === 'teach' ? 'primary' : 'warning'}>
                                {sk.type}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => setSkillDeleteTarget(sk)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {/* REPORTS TAB */}
            {tab === 'reports' && (
              <div className="space-y-3">
                {reports.length === 0 ? (
                  <EmptyState
                    icon={<CheckCircle2 className="h-6 w-6" />}
                    title="No moderation reports"
                    description="Everything on campus looks clean right now."
                  />
                ) : (
                  reports.map((rep) => (
                    <Card key={rep._id} className="p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <Badge tone={rep.status === 'open' ? 'warning' : 'success'}>
                              {rep.status}
                            </Badge>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              Reported {formatRelativeTime(rep.createdAt)} by {rep.reporter?.name}
                            </span>
                          </div>
                          <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                            Target: {rep.targetUser?.name} ({rep.targetUser?.regNo || rep.targetUser?.email})
                            {rep.targetSkill ? ` · Skill: ${rep.targetSkill.name}` : ''}
                          </p>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            {rep.reason}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant={rep.status === 'open' ? 'primary' : 'outline'}
                            onClick={() => handleToggleReport(rep)}
                          >
                            {rep.status === 'open' ? 'Mark Resolved' : 'Reopen'}
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}

            {tab === 'groq' && (
              <Card className="max-w-2xl p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-[var(--brand-ink,#6950D9)] dark:bg-violet-500/15 dark:text-violet-300">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Groq AI Integration
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Configure the model used by AI Studio. The Groq API key stays in backend environment
                      secrets and is never displayed here.
                    </p>
                  </div>
                </div>

                {groqSettingsLoading ? (
                  <Skeleton className="mt-5 h-28 w-full" />
                ) : groqSettings ? (
                  <form onSubmit={saveGroqSettings} className="mt-5 space-y-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={groqSettings.apiKeyConfigured ? 'success' : 'warning'}>
                        {groqSettings.apiKeyConfigured ? 'Groq API key configured' : 'Groq API key missing'}
                      </Badge>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Model source: {groqSettings.modelSource}
                      </span>
                    </div>
                    {!groqSettings.apiKeyConfigured && (
                      <p className="text-sm text-amber-700 dark:text-amber-300">
                        Add <code className="font-mono">GROQ_API_KEY</code> to the backend environment
                        or deployment secrets to enable AI Studio.
                      </p>
                    )}
                    <Input
                      label="Groq model"
                      value={groqModel}
                      onChange={(e) => setGroqModel(e.target.value)}
                      placeholder="openai/gpt-oss-120b"
                      maxLength={120}
                      hint="Leave blank and save to use GROQ_MODEL, or openai/gpt-oss-120b by default."
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" loading={groqSettingsSaving}>
                        Save Model
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetGroqModel}
                        disabled={groqSettingsSaving}
                      >
                        Reset to Backend Default
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
                    Unable to load Groq settings. Refresh the page and try again.
                  </p>
                )}
              </Card>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(blockTarget)}
        onClose={() => setBlockTarget(null)}
        onConfirm={handleToggleBlock}
        title={blockTarget?.isBlocked ? 'Unblock Student?' : 'Block Student?'}
        message={`Are you sure you want to ${
          blockTarget?.isBlocked ? 'restore access for' : 'suspend'
        } ${blockTarget?.name}?`}
        confirmLabel={blockTarget?.isBlocked ? 'Unblock' : 'Block User'}
        danger={!blockTarget?.isBlocked}
        loading={actionBusy}
      />

      <ConfirmDialog
        open={Boolean(skillDeleteTarget)}
        onClose={() => setSkillDeleteTarget(null)}
        onConfirm={handleDeleteSkill}
        title="Remove Skill Listing?"
        message={`Delete "${skillDeleteTarget?.name}" from the campus directory?`}
        confirmLabel="Remove Skill"
        danger
        loading={actionBusy}
      />
    </AppShell>
  );
}
