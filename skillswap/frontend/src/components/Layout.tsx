import { BrandMark } from './BrandMark.tsx';
import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronsLeft,
  ChevronsRight,
  LayoutDashboard,
  Sparkles,
  BookOpen,
  Users,
  ArrowLeftRight,
  MessageSquare,
  ShieldCheck,
  Bell,
  Sun,
  Moon,
  LogOut,
  User as UserIcon,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useSocket } from '../context/SocketContext.tsx';
import { Avatar, Dropdown } from './ui/index.tsx';
import { PostLoginAvatarModal } from './PostLoginAvatarModal.tsx';
import { formatRelativeTime } from '../utils/format.ts';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notifications, unreadCount, unreadSummary, markAllRead, markOneRead } = useSocket();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const displayName =
    (typeof user?.name === 'string' && user.name.trim()) ||
    (typeof user?.fullName === 'string' && user.fullName.trim()) ||
    (typeof user?.email === 'string' ? user.email.split('@')[0] : '') ||
    'Student';
  const firstName = displayName.split(/\s+/)[0];

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, badge: 0 },
    { to: '/matches', label: 'Smart Matches', icon: Users, badge: 0 },
    { to: '/skills', label: 'Skills', icon: BookOpen, badge: 0 },
    {
      to: '/requests',
      label: 'Swaps & Friends',
      icon: ArrowLeftRight,
      badge: unreadSummary.pendingTotal,
    },
    { to: '/chat', label: 'Chat', icon: MessageSquare, badge: unreadSummary.unreadMessages },
    { to: '/ai-studio', label: 'AI Studio', icon: Sparkles, badge: 0 },
  ];

  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Admin', icon: ShieldCheck, badge: 0 });
  }

  const mobileTabs = navItems.slice(0, 5);

  const { pathname } = useLocation();
  const pageTitle = navItems.find((item) => item.to === pathname.replace(/\/$/, ''))?.label ?? 'Profile';

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen campus-backdrop text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col sticky top-0 h-dvh shrink-0 border-r border-slate-200 bg-[var(--bg-surface)] dark:border-white/10 dark:bg-[var(--panel-base)] dark:text-white transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[240px]'
        }`}
      >
        <div className={`flex shrink-0 items-center px-4 pb-6 pt-10 ${collapsed ? 'flex-col gap-3' : 'justify-between'}`}>
          <Link to="/dashboard" aria-label="SkillSwap dashboard" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight">
            <BrandMark className="size-8" />
            {!collapsed && 'SkillSwap'}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-md text-slate-600 dark:text-white/65 transition-colors hover:bg-[var(--accent-soft)] dark:hover:bg-white/5 hover:text-[var(--brand-ink)]"
          >
            {collapsed ? <ChevronsRight size={19} /> : <ChevronsLeft size={19} />}
          </button>
        </div>

        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-9 bg-[radial-gradient(ellipse_at_35%_0%,var(--edge-glow),transparent_70%)]" />
        <nav className="min-h-0 space-y-1 overflow-y-auto px-3 py-2" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `relative flex items-center h-11 rounded-sm text-sm font-medium transition-colors whitespace-nowrap ${collapsed ? 'justify-center' : 'justify-between gap-2 px-3'} ${
                    isActive
                      ? 'bg-gradient-to-r from-[var(--accent-primary)]/15 to-[var(--accent-primary)]/5 text-[var(--text-primary)] shadow-[inset_0_-2px_var(--accent-primary)] dark:from-[var(--accent-primary)]/25 dark:text-white dark:shadow-[inset_0_-2px_var(--accent-secondary)] [&_svg]:text-[var(--brand-ink)]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-white/75 dark:hover:bg-white/5 dark:hover:text-[var(--brand-ink)]'
                  }`
                }
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-4 min-w-0">
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </div>
                    {item.badge > 0 && (
                      <span
                        className={`${collapsed ? 'absolute -right-1 -top-1' : ''} flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-[var(--brand-fill)] text-white'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:bg-[var(--accent-primary)]/15 dark:text-[var(--brand-ink)]'
                        }`}
                      >
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-auto shrink-0 border-t border-[var(--border-hairline)] dark:border-white/10 pb-10 pt-3">
          <Link
            to="/profile/me"
            aria-label={`View profile for ${displayName}`}
            className={`flex items-center gap-3 bg-[var(--accent-primary)]/5 py-3 hover:bg-[var(--accent-primary)]/10 ${collapsed ? 'justify-center' : 'px-5'}`}
          >
            <Avatar src={user?.avatarUrl} name={displayName} size="sm" isOnline />
            {!collapsed && <span className="truncate text-sm font-medium">{displayName}</span>}
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Logout"
            className={`mt-2 flex h-11 w-full cursor-pointer items-center gap-4 text-sm text-slate-600 dark:text-white/75 hover:bg-[var(--accent-soft)] dark:hover:bg-white/5 hover:text-[var(--brand-ink)] ${collapsed ? 'justify-center' : 'px-6'}`}
          >
            <LogOut size={18} />
            {!collapsed && 'Logout'}
          </button>
        </div>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-[radial-gradient(ellipse_at_65%_100%,var(--edge-glow),transparent_70%)]" />
      </aside>

      {/* Main Content Column */}
      <div className="flex flex-1 flex-col min-w-0 pb-16 md:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-[var(--bg-surface)]/90 px-4 sm:px-6 backdrop-blur-md dark:border-slate-800/80 dark:bg-[var(--panel-base,#0D1220)]/85">
          <div className="flex min-w-0 items-center gap-3 flex-1 max-w-md">
            <Link
              to="/dashboard"
              aria-label="SkillSwap dashboard"
              className="shrink-0 md:hidden"
            >
              <BrandMark className="size-8" />
            </Link>
            <span className="truncate font-display text-lg font-bold">{pageTitle}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Notifications Bell */}
            <Dropdown
              trigger={
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-pink-500 px-1 font-mono text-[10px] font-semibold text-white">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              }
            >
              {(close) => (
                <div className="w-[min(20rem,calc(100vw-7rem))] p-1">
                  <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllRead()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400 cursor-pointer"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                    {notifications.length === 0 ? (
                      <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        You are all caught up.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) markOneRead(n._id);
                            close();
                            navigate(n.link || '/dashboard');
                          }}
                          className={`w-full text-left px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            !n.isRead ? 'bg-[var(--brand-fill,#6950D9)]/[0.05] dark:bg-violet-500/[0.08]' : ''
                          }`}
                        >
                          <p className="text-xs text-slate-800 dark:text-slate-200 leading-snug">
                            {n.text}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-slate-400">
                            {formatRelativeTime(n.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </Dropdown>

            {/* Profile Menu */}
            {user && (
              <Dropdown
                trigger={
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Avatar src={user.avatarUrl} name={displayName} size="sm" />
                    <span className="hidden sm:inline text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[110px] truncate">
                      {firstName}
                    </span>
                  </button>
                }
              >
                {(close) => (
                  <div className="p-1">
                    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {user.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        navigate('/profile/me');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <UserIcon className="h-4 w-4 text-slate-400" />
                      My Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => { close(); navigate('/ai-studio'); }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm hover:bg-[var(--bg-subtle)] md:hidden"
                    >
                      <Sparkles className="size-4" /> AI Studio
                    </button>
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          navigate('/admin');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4 text-slate-400" />
                        Admin Moderation
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        handleLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </div>
                )}
              </Dropdown>
            )}
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex md:hidden items-center justify-around border-t border-slate-200 bg-white/95 backdrop-blur-md px-1 py-1.5 dark:border-slate-800 dark:bg-[var(--panel-base,#0D1220)]/95"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative flex flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                  isActive
                    ? 'text-[var(--brand-ink,#6950D9)] dark:text-violet-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.badge > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </div>
              <span>{item.to === '/matches' ? 'Matches' : item.to === '/requests' ? 'Swaps' : item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <PostLoginAvatarModal />
    </div>
  );
}
