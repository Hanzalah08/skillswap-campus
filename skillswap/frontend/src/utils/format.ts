export const SKILL_CATEGORIES = [
  'Web Development',
  'Programming',
  'AI & Data Science',
  'UI/UX Design',
  'Mobile Dev',
  'Cybersecurity',
  'Databases',
  'Graphics & Video',
  'Academics & Math',
  'Soft Skills',
] as const;

export const DEPARTMENTS = [
  'Software Engineering',
  'Computer Science',
  'Artificial Intelligence',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Management Sciences',
  'Mathematics',
] as const;

export function formatRelativeTime(dateInput?: string | Date | null): string {
  if (!dateInput) return '';
  const time = new Date(dateInput).getTime();
  if (Number.isNaN(time)) return '';
  const diffSec = Math.floor((Date.now() - time) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatClockTime(dateInput?: string | Date | null): string {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function getInitials(name?: string): string {
  if (!name) return 'SS';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
