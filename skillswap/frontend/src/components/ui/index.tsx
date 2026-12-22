import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, Star, X, ChevronDown, AlertTriangle } from 'lucide-react';
import { getInitials } from '../../utils/format.ts';

/* ==================== BUTTON ==================== */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function buttonClasses(variant: NonNullable<ButtonProps['variant']> = 'primary', size: NonNullable<ButtonProps['size']> = 'md') {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-xl transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.97] cursor-pointer';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-[var(--accent-foreground)] shadow-sm',
    secondary:
      'bg-[var(--accent-soft)] text-[var(--brand-ink)] ring-1 ring-inset ring-[var(--accent-primary)]/25 hover:bg-[var(--accent-primary)] hover:text-[var(--accent-foreground)]',
    outline:
      'border border-slate-200 bg-white text-slate-800 hover:border-[var(--brand-ink,#6950D9)]/40 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-violet-500/50 dark:hover:bg-slate-800',
    ghost:
      'bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
    danger:
      'bg-gradient-to-r from-rose-600 to-pink-600 hover:brightness-105 text-white shadow-sm shadow-rose-500/20',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-9 px-3.5 text-xs',
    md: 'h-10 px-4 text-sm',
    lg: 'h-11 px-6 text-sm',
  };

  return [base, variants[variant], sizes[size]].join(' ');
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`${buttonClasses(variant, size)} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

/* ==================== INPUT & TEXTAREA & SELECT ==================== */
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, id, className = '', ...props }: InputProps) {
  const inputId = id || React.useId();
  return (
    <div className="flex flex-col gap-1.5 w-full group">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold text-slate-700 transition-colors group-focus-within:text-[var(--brand-ink,#6950D9)] dark:text-slate-300 dark:group-focus-within:text-violet-300"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
        className={`h-10 w-full rounded-xl border bg-white/95 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:outline-none focus:ring-3 focus:ring-[var(--accent-soft)] focus:border-[var(--accent-primary)] dark:bg-slate-900/95 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-400 ${
          error
            ? 'border-rose-500 dark:border-rose-500'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      {!error && hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, id, className = '', ...props }: TextareaProps) {
  const areaId = id || React.useId();
  return (
    <div className="flex flex-col gap-1.5 w-full group">
      {label && (
        <label
          htmlFor={areaId}
          className="text-xs font-semibold text-slate-700 transition-colors group-focus-within:text-[var(--brand-ink,#6950D9)] dark:text-slate-300 dark:group-focus-within:text-violet-300"
        >
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
        className={`w-full rounded-xl border bg-white/95 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:outline-none focus:ring-3 focus:ring-[var(--accent-soft)] focus:border-[var(--accent-primary)] dark:bg-slate-900/95 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-400 ${
          error
            ? 'border-rose-500 dark:border-rose-500'
            : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function Select({ label, id, className = '', children, ...props }: SelectProps) {
  const selectId = id || React.useId();
  return (
    <div className="flex flex-col gap-1.5 w-full group">
      {label && (
        <label
          htmlFor={selectId}
          className="text-xs font-semibold text-slate-700 transition-colors group-focus-within:text-[var(--brand-ink,#6950D9)] dark:text-slate-300 dark:group-focus-within:text-violet-300"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
          className={`h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white/95 pl-3.5 pr-9 text-sm text-slate-900 transition-all duration-150 hover:border-slate-300 focus:outline-none focus:ring-3 focus:ring-[var(--accent-soft)] focus:border-[var(--accent-primary)] dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:hover:border-slate-600 ${className}`}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
      </div>
    </div>
  );
}

/* ==================== CARD ==================== */
export function Card({
  children,
  className = '',
  hover = false,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[0_4px_16px_rgb(0_0_0/0.04)] transition-[background-color,border-color,box-shadow,transform] duration-200 ${
        hover
          ? 'motion-safe:hover:-translate-y-0.5 hover:border-[var(--brand-ink,#6950D9)]/40 hover:shadow-md hover:shadow-[color:var(--brand-ink,#6950D9)]/10 dark:hover:border-violet-500/40 cursor-pointer'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

/* ==================== STATUS BADGE ==================== */
export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: {
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    primary: 'bg-indigo-50 text-[var(--brand-ink,#583EC7)] dark:bg-violet-500/15 dark:text-violet-300',
    success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    warning: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    danger: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ==================== AVATAR ==================== */
export function Avatar({
  src,
  name,
  size = 'md',
  isOnline,
  className = '',
}: {
  src?: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-14 w-14 text-base',
    xl: 'h-20 w-20 text-xl',
  };
  const dotSizes = {
    sm: 'h-2 w-2',
    md: 'h-2.5 w-2.5',
    lg: 'h-3 w-3',
    xl: 'h-3.5 w-3.5',
  };

  return (
    <div className={`relative inline-flex shrink-0 aspect-square ${sizes[size]} ${className}`}>
      {src && !imgFailed ? (
        <img
          src={src}
          alt={name || 'Student avatar'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${sizes[size]} block shrink-0 aspect-square rounded-full object-cover border-2 border-white shadow-xs dark:border-slate-800`}
        />
      ) : (
        <div
          className={`${sizes[size]} shrink-0 aspect-square flex items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-500 font-semibold text-white select-none shadow-xs`}
        >
          {getInitials(name)}
        </div>
      )}
      {typeof isOnline === 'boolean' && (
        <span
          title={isOnline ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 rounded-full ring-2 ring-white dark:ring-[color:var(--panel-surface,#111626)] ${dotSizes[size]} ${
            isOnline ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
          }`}
        />
      )}
    </div>
  );
}

/* ==================== TABS ==================== */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  layoutId = 'tabs-pill',
}: {
  items: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (val: T) => void;
  layoutId?: string;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 overflow-x-auto max-w-full">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-[var(--brand-fill,#6950D9)] via-indigo-600 to-cyan-500 shadow-sm"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {item.label}
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200/70 dark:bg-slate-800 opacity-85'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ==================== MODAL & CONFIRM DIALOG ==================== */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className={`relative z-10 w-full ${maxWidth} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[var(--panel-surface,#111626)] max-h-[90vh] flex flex-col`}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[var(--brand-fill,#6950D9)] via-fuchsia-500 to-cyan-500 shrink-0" />
            <div className="p-6 overflow-y-auto">
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
                  {description && (
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3 mb-6">
        <div
          className={`mt-0.5 rounded-xl p-2 ${
            danger
              ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
              : 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
          }`}
        >
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
      </div>
      <div className="flex items-center justify-end gap-2.5">
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

/* ==================== DROPDOWN ==================== */
export function Dropdown({
  trigger,
  children,
  align = 'right',
}: {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div ref={ref} className="relative inline-block">
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className={`absolute ${
              align === 'right' ? 'right-0' : 'left-0'
            } mt-2 z-40 min-w-[240px] rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-800 dark:bg-[var(--panel-surface,#111626)]`}
          >
            {children(() => setOpen(false))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ==================== SKELETON & EMPTY STATE & RATING ==================== */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70 ${className}`}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--brand-fill,#6950D9)]/15 to-cyan-500/15 text-[var(--brand-ink,#6950D9)] dark:text-violet-300">
        {icon || (
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        )}
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Rating({
  value,
  count,
  interactive = false,
  onChange,
  size = 'sm',
}: {
  value: number;
  count?: number;
  interactive?: boolean;
  onChange?: (val: number) => void;
  size?: 'sm' | 'md';
}) {
  const iconSize = size === 'md' ? 'h-5 w-5' : 'h-3.5 w-3.5';
  return (
    <div className="inline-flex items-center gap-1.5">
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= Math.round(value);
          return (
            <button
              key={star}
              type="button"
              disabled={!interactive}
              onClick={() => interactive && onChange?.(star)}
              aria-label={interactive ? `Rate ${star} stars` : undefined}
              className={`${interactive ? 'cursor-pointer hover:scale-110 transition-transform' : 'cursor-default'}`}
            >
              <Star
                className={`${iconSize} ${
                  filled
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-300 dark:text-slate-700'
                }`}
              />
            </button>
          );
        })}
      </div>
      <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
        {value > 0 ? value.toFixed(1) : 'New'}
      </span>
      {typeof count === 'number' && count > 0 && (
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">({count})</span>
      )}
    </div>
  );
}
