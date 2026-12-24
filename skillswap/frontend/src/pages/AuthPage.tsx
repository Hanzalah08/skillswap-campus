import './AuthPage.css';
import { BrandMark } from '../components/BrandMark.tsx';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, Eye, EyeOff, KeyRound, Mail, Wand2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { THEME_PRESETS, useTheme } from '../context/ThemeContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, extractErrorMessage } from '../services/api.ts';
import { DEPARTMENTS } from '../utils/format.ts';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
  validateEmail,
  type PasswordEvaluation,
} from '../utils/validation.ts';
import { Button, Input, Select } from '../components/ui/index.tsx';

type OAuthProvider = 'google' | 'facebook' | 'twitter';
type RegistrationField =
  | 'confirmPassword'
  | 'regNo'
  | 'semester'
  | 'department';
type RegistrationErrors = Partial<Record<RegistrationField, string>>;

function parseSkillList(value: string): string[] {
  return value
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean);
}

function getWelcomeName(name: unknown, fullName: unknown, email: unknown): string {
  const profileName = [name, fullName]
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .find((value) => value && value.toLowerCase() !== 'student');
  if (profileName) return profileName;

  const emailName =
    typeof email === 'string'
      ? email
          .split('@')[0]
          .replace(/[^A-Za-z0-9]+/g, ' ')
          .trim()
          .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
      : '';
  return emailName || 'there';
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function FacebookMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#1877F2"
        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
      />
    </svg>
  );
}

function TwitterMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

function PasswordStrengthPanel({
  evaluation,
  onSuggest,
}: {
  evaluation: PasswordEvaluation;
  onSuggest: () => void;
}) {
  const levelColor =
    evaluation.score === 0
      ? 'text-slate-500 dark:text-slate-400'
      : evaluation.level === 'weak'
      ? 'text-rose-600 dark:text-rose-400'
      : evaluation.level === 'medium'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-emerald-600 dark:text-emerald-400';

  const barColors = [
    evaluation.score >= 1
      ? evaluation.level === 'weak'
        ? 'bg-rose-500'
        : evaluation.level === 'medium'
        ? 'bg-amber-500'
        : 'bg-emerald-500'
      : 'bg-slate-200 dark:bg-slate-800',
    evaluation.score >= 2
      ? evaluation.level === 'medium'
        ? 'bg-amber-500'
        : 'bg-emerald-500'
      : 'bg-slate-200 dark:bg-slate-800',
    evaluation.score >= 3 ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800',
  ];

  const requirements = [
    { label: '8+ chars', ok: evaluation.checks.minLength },
    { label: 'Uppercase', ok: evaluation.checks.hasUpper },
    { label: 'Lowercase', ok: evaluation.checks.hasLower },
    { label: 'Number', ok: evaluation.checks.hasNumber },
    { label: 'Symbol', ok: evaluation.checks.hasSymbol },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-900/60 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600 dark:text-slate-400">
            Password strength:
          </span>
          <span className={`font-semibold ${levelColor}`}>
            {evaluation.score === 0 ? 'Not set' : evaluation.label}
          </span>
        </div>

        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onSuggest}
          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-[var(--brand-ink,#6950D9)] hover:bg-indigo-50 dark:border-violet-500/30 dark:bg-slate-800 dark:text-violet-300 dark:hover:bg-slate-700 cursor-pointer"
        >
          <Wand2 className="h-3 w-3" />
          Suggest strong
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        {barColors.map((cls, idx) => (
          <div key={idx} className={`h-1.5 rounded-full transition-colors duration-200 ${cls}`} />
        ))}
      </div>

      <p className={`text-[11px] leading-snug ${levelColor}`}>
        {evaluation.suggestion}
      </p>

      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
        {requirements.map((req) => (
          <span
            key={req.label}
            className={`inline-flex items-center gap-1 text-[11px] ${
              req.ok
                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Check className={`h-3 w-3 ${req.ok ? 'opacity-100' : 'opacity-30'}`} />
            {req.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);

  const { user, login, register, refreshUser, triggerAvatarPrompt } = useAuth();
  const { palette, setPalette } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const selectedTheme = THEME_PRESETS.find((preset) => preset.id === palette)!;

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !themeMenuRef.current?.contains(event.target)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

  const loginEmail = useState('');
  const signupEmail = useState('');
  const [email, setEmail] = mode === 'register' ? signupEmail : loginEmail;
  const [emailTouched, setEmailTouched] = useState(false);
  const loginPassword = useState('');
  const signupPassword = useState('');
  const [password, setPassword] = mode === 'register' ? signupPassword : loginPassword;
  const [showPassword, setShowPassword] = useState(false);
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showSignupConfirmPassword, setShowSignupConfirmPassword] = useState(false);
  const [signupPasswordFocused, setSignupPasswordFocused] = useState(false);
  const [registrationErrors, setRegistrationErrors] = useState<RegistrationErrors>({});
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetNotice, setResetNotice] = useState('');

  const [name, setName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [teachInput, setTeachInput] = useState('');
  const [learnInput, setLearnInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showResetAction, setShowResetAction] = useState(false);

  const emailValidation = validateEmail(email);
  const signupPasswordEval = evaluatePasswordStrength(password);
  const resetPasswordEval = evaluatePasswordStrength(newPassword);
  const clearRegistrationError = (field: RegistrationField) => {
    setRegistrationErrors((previous) => {
      const next = { ...previous };
      delete next[field];
      return next;
    });
    setErrorMsg('');
  };

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPopupPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (user && !submitting) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    }
  }, [user, submitting, navigate]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPopupPolling();
        popupRef.current = null;
        const loggedIn = await refreshUser();
        setOauthLoading(null);
        if (loggedIn) {
          triggerAvatarPrompt();
          showToast(`Welcome, ${getWelcomeName(loggedIn.name, loggedIn.fullName, loggedIn.email)}!`, 'success');
          navigate(loggedIn.role === 'admin' ? '/admin' : '/dashboard');
        } else {
          setErrorMsg('Session could not be verified after sign-in. Please allow third-party cookies and retry.');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPolling();
        popupRef.current = null;
        setOauthLoading(null);
        const msg = event.data.error || 'Social sign-in failed.';
        setErrorMsg(msg);
        showToast(msg, 'error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPopupPolling();
    };
  }, [navigate, refreshUser, showToast, triggerAvatarPrompt]);

  const handleOAuthLogin = async (provider: OAuthProvider) => {
    setErrorMsg('');
    setShowResetAction(false);
    setOauthLoading(provider);
    sessionStorage.setItem('skillswap_tab_session', 'active');

    try {
      const response = await fetch(`/api/auth/oauth/${provider}/url`, {
        credentials: 'include',
      });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        // Older servers include setup instructions in this error.
        if (payload.error?.includes('sign-in is not configured')) {
          const name = provider.charAt(0).toUpperCase() + provider.slice(1);
          throw new Error(`${name} sign-in is not configured yet.`);
        }
        throw new Error(payload.error || `Unable to start ${provider} sign-in.`);
      }

      const popup = window.open(
        payload.url,
        'oauth_popup',
        'width=600,height=700,noopener=false'
      );
      if (!popup) {
        setOauthLoading(null);
        const msg = 'Please allow popups for this site to continue with social sign-in.';
        setErrorMsg(msg);
        showToast(msg, 'error');
        return;
      }

      popupRef.current = popup;
      stopPopupPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPopupPolling();
        popupRef.current = null;
        const loggedIn = await refreshUser();
        setOauthLoading(null);
        if (loggedIn) {
          triggerAvatarPrompt();
          showToast(`Welcome, ${getWelcomeName(loggedIn.name, loggedIn.fullName, loggedIn.email)}!`, 'success');
          navigate(loggedIn.role === 'admin' ? '/admin' : '/dashboard');
        }
      }, 500);
    } catch (err) {
      setOauthLoading(null);
      const msg = extractErrorMessage(err, `Unable to connect with ${provider}.`);
      setErrorMsg(msg);
      showToast(msg, 'error');
    }
  };

  const goNextStep = () => {
    setErrorMsg('');
    setShowResetAction(false);
    setEmailTouched(true);
    if (name.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!emailValidation.valid) {
      setErrorMsg(emailValidation.error);
      return;
    }
    if (!password.trim()) {
      setErrorMsg('Please enter a password.');
      return;
    }
    if (signupPasswordEval.level === 'weak') {
      setErrorMsg('Choose a Medium or Strong password to continue.');
      return;
    }
    if (!signupConfirmPassword) {
      setRegistrationErrors({ confirmPassword: 'Please confirm your password.' });
      setErrorMsg('Confirm your password to continue.');
      return;
    }
    if (signupConfirmPassword !== password) {
      setRegistrationErrors({ confirmPassword: 'Passwords do not match.' });
      setErrorMsg('Passwords do not match.');
      return;
    }
    setRegistrationErrors({});
    setRegStep(2);
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowResetAction(false);
    setEmailTouched(true);
    if (!emailValidation.valid) {
      setErrorMsg(emailValidation.error);
      return;
    }
    setResetNotice('');
    setSubmitting(true);
    try {
      const { data } = await api.post<{
        ok: boolean;
        emailConfigured?: boolean;
        message: string;
      }>('/auth/forgot-password', { email: email.trim() });

      setResetNotice(
        data.emailConfigured
          ? data.message
          : `${data.message} (Email delivery is not configured yet—check server logs for the 6-digit code in local preview.)`
      );
      setForgotStep(2);
      showToast('Verification code sent if account exists.', 'success');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to send reset code.');
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowResetAction(false);
    setEmailTouched(true);
    if (!emailValidation.valid) {
      setErrorMsg(emailValidation.error);
      return;
    }
    if (resetPasswordEval.level === 'weak') {
      setErrorMsg('Weak passwords are not allowed. Please choose a Medium or Strong password.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post<{ ok: boolean; message: string }>(
        '/auth/reset-password',
        {
          email: email.trim(),
          code: resetCode.trim(),
          newPassword,
        }
      );
      showToast(data.message || 'Password updated successfully.', 'success');
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setResetNotice('');
      setForgotStep(1);
      setMode('login');
    } catch (err) {
      const msg = extractErrorMessage(err, 'Unable to reset password.');
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setShowResetAction(false);
    setEmailTouched(true);

    if (!emailValidation.valid) {
      setErrorMsg(emailValidation.error);
      return;
    }
    if (mode === 'login' && !password) {
      setErrorMsg('Password is required.');
      return;
    }
    if (mode === 'register') {
      if (!password.trim()) {
        setErrorMsg('Please enter a password.');
        return;
      }
      if (signupPasswordEval.level === 'weak') {
        setErrorMsg('Choose a Medium or Strong password to create your account.');
        return;
      }
      if (name.trim().length < 2) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!signupConfirmPassword || signupConfirmPassword !== password) {
        const message = signupConfirmPassword
          ? 'Passwords do not match.'
          : 'Please confirm your password.';
        setRegistrationErrors({ confirmPassword: message });
        setErrorMsg(message);
        return;
      }

      const errors: RegistrationErrors = {};
      const selectedSemester = Number(semester);
      if (!regNo.trim()) errors.regNo = 'Registration number is required.';
      if (!semester || !Number.isInteger(selectedSemester) || selectedSemester < 1 || selectedSemester > 12) {
        errors.semester = 'Select a valid semester.';
      }
      if (!department.trim()) errors.department = 'Select your department.';
      if (Object.keys(errors).length > 0) {
        setRegistrationErrors(errors);
        setErrorMsg('Complete all required campus fields.');
        return;
      }
      setRegistrationErrors({});
    }

    setSubmitting(true);

    try {
      if (mode === 'login') {
        const loggedIn = await login(email.trim(), password);
        showToast(
          `Welcome back, ${getWelcomeName(loggedIn.name, loggedIn.fullName, loggedIn.email)}!`,
          'success'
        );
        navigate(loggedIn.role === 'admin' ? '/admin' : '/dashboard');
      } else if (mode === 'register') {
        await register({
          name: name.trim(),
          email: email.trim(),
          password,
          regNo: regNo.trim(),
          department,
          semester: Number(semester),
          skillsToTeach: parseSkillList(teachInput),
          skillsToLearn: parseSkillList(learnInput),
        });

        showToast(
          `Welcome to SkillSwap, ${name.trim()}! Your account is ready. Please sign in with your details.`,
          'success'
        );
        setEmail('');
        setPassword('');
        setSignupConfirmPassword('');
        setShowPassword(false);
        setShowSignupConfirmPassword(false);
        setSignupPasswordFocused(false);
        setName('');
        setRegNo('');
        setDepartment('');
        setSemester('');
        setTeachInput('');
        setLearnInput('');
        setRegistrationErrors({});
        setEmailTouched(false);
        setRegStep(1);
        setMode('login');
      }
    } catch (err) {
      const msg = extractErrorMessage(err, 'Authentication failed.');
      const responseData = (err as { response?: { data?: { requiresPasswordReset?: boolean; code?: string } } })
        ?.response?.data;
      const requiresReset =
        Boolean(responseData?.requiresPasswordReset) ||
        responseData?.code === 'SOCIAL_ACCOUNT_NO_PASSWORD' ||
        msg.toLowerCase().includes('social sign-in');

      setShowResetAction(mode === 'login' && requiresReset);
      if (mode === 'register' && msg.toLowerCase().includes('registration number is already in use')) {
        setRegistrationErrors((current) => ({ ...current, regNo: msg }));
      }
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (v: 'register' | 'login') => {
    if (v !== mode) {
      setShowPassword(false);
      if (mode === 'register') {
        setEmail('');
        setPassword('');
        setSignupConfirmPassword('');
        setShowSignupConfirmPassword(false);
        setSignupPasswordFocused(false);
        setRegistrationErrors({});
      }
    }
    setMode(v);
    setRegStep(1);
    setErrorMsg('');
    setShowResetAction(false);
    setEmailTouched(false);
  };

  return (
    <div className="auth-portal">
      <div aria-hidden="true" className="auth-scene">
        <img src="/assets/images/student-library.jpeg" alt="" fetchPriority="high" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M68 0 C63 25 58 63 53 100 H100 V0 Z" fill="currentColor" />
        </svg>
      </div>
      <div className="relative flex min-h-dvh flex-col">
        <header className="relative z-20 flex w-full items-center justify-between gap-2 px-4 py-5 sm:px-[6vw]">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <BrandMark className="size-10 shrink-0" />
            <div className="leading-tight">
              <span className="block font-display text-xl font-extrabold tracking-tight text-white">SkillSwap</span>
              <span className="hidden min-[370px]:block text-[10px] font-medium tracking-wide text-white/85">Learn · Exchange · Grow</span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-white/85 md:flex">
            <Link to="/" className="transition-colors hover:text-white">Home</Link>
            <Link to="/#how-it-works" className="transition-colors hover:text-white">About</Link>
            <Link to="/#capabilities" className="transition-colors hover:text-white">Features</Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div className="relative z-50" ref={themeMenuRef}>
          <button
            type="button"
            onClick={() => setThemeMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={themeMenuOpen}
            aria-label={`Theme: ${selectedTheme.name}`}
            className="flex h-10 items-center gap-2 rounded-full border px-3 text-xs font-semibold shadow-sm transition-colors hover:brightness-95 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <span
              aria-hidden="true"
              className="h-4 w-4 rounded-full border border-black/10"
              style={{ background: selectedTheme.swatch }}
            />
            Theme
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${themeMenuOpen ? 'rotate-180' : ''}`} />
          </button>
          <AnimatePresence>
            {themeMenuOpen && (
              <motion.div
                role="menu"
                aria-label="Choose a theme"
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                className="absolute right-0 top-[calc(100%+0.5rem)] w-56 rounded-2xl border p-1.5 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={palette === preset.id}
                    onClick={() => {
                      setPalette(preset.id);
                      setThemeMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors hover:brightness-95 cursor-pointer"
                    style={{
                      backgroundColor: palette === preset.id ? 'var(--bg-subtle)' : 'transparent',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 rounded-full border border-black/10"
                      style={{ background: preset.swatch }}
                    />
                    <span className="flex-1">{preset.name}</span>
                    {palette === preset.id && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="auth-layout">
          <section className="auth-intro" aria-label="SkillSwap community">
            <p className="font-display font-extrabold">Share what you know.<br />Learn from your peers.</p>
            <div className="mt-6 flex items-center gap-3 text-sm font-medium text-white/90">
              <span className="h-0.5 w-8 bg-white/80" aria-hidden="true" />
              COMSATS University Islamabad &middot; Wah Campus
            </div>
          </section>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="auth-card"
          >
            <h1 className="mb-6 text-center font-display text-2xl font-extrabold tracking-tight">
              {mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Join SkillSwap' : 'Reset your password'}
            </h1>

            {mode === 'register' && (
              <div className="mb-3 flex items-center gap-2">
                <div
                  className={`flex-1 h-1.5 rounded-full transition-colors ${
                    regStep >= 1
                      ? 'bg-gradient-to-r from-[var(--brand-fill,#6950D9)] to-indigo-500'
                      : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
                <div
                  className={`flex-1 h-1.5 rounded-full transition-colors ${
                    regStep === 2
                      ? 'bg-gradient-to-r from-fuchsia-500 to-cyan-500'
                      : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
                <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Step {regStep}/2
                </span>
              </div>
            )}

            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300 space-y-2"
              >
                <p>{errorMsg}</p>
                {showResetAction && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setShowResetAction(false);
                      setResetNotice('');
                      setForgotStep(1);
                      setMode('forgot');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Set / Reset Password for this email
                  </button>
                )}
              </motion.div>
            )}

            {mode === 'forgot' ? (
              <AnimatePresence mode="wait">
                {forgotStep === 1 ? (
                  <motion.form
                    key="forgot-step-1"
                    onSubmit={handleRequestResetCode}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-4"
                  >
                    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                      <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-ink,#6950D9)]" />
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Enter your registered email address and we will send a 6-digit verification code to reset your password.
                      </p>
                    </div>

                    <Input
                      label="Account Email"
                      type="email"
                      placeholder="student@example.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setShowResetAction(false);
                      }}
                      onBlur={() => setEmailTouched(true)}
                      error={emailTouched && !emailValidation.valid ? emailValidation.error : undefined}
                      required
                    />

                    <Button type="submit" loading={submitting} className="w-full">
                      Send Reset Code
                    </Button>

                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('');
                        setShowResetAction(false);
                        setResetNotice('');
                        setForgotStep(1);
                        setMode('login');
                      }}
                      className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Back to Sign In
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key="forgot-step-2"
                    onSubmit={handleResetPassword}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-4"
                  >
                    {resetNotice && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
                        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-ink,#6950D9)]" />
                        <span>{resetNotice}</span>
                      </div>
                    )}

                    <Input
                      label="Account Email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onBlur={() => setEmailTouched(true)}
                      error={emailTouched && !emailValidation.valid ? emailValidation.error : undefined}
                      required
                    />

                    <Input
                      label="6-Digit Verification Code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                    />

                    <div className="space-y-2">
                      <div className="relative">
                        <Input
                          label="New Password"
                          type={showNewPassword ? 'text' : 'password'}
                          placeholder="Enter password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="pr-10"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-[31px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <PasswordStrengthPanel
                        evaluation={resetPasswordEval}
                        onSuggest={() => {
                          const suggested = generateStrongPassword();
                          setNewPassword(suggested);
                          setConfirmNewPassword(suggested);
                          setShowNewPassword(true);
                          showToast('Strong password generated and filled.', 'info');
                        }}
                      />
                    </div>

                    <Input
                      label="Confirm New Password"
                      type={showNewPassword ? 'text' : 'password'}
                      placeholder="Enter password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      error={
                        confirmNewPassword && confirmNewPassword !== newPassword
                          ? 'Passwords do not match.'
                          : undefined
                      }
                      required
                    />

                    <Button
                      type="submit"
                      loading={submitting}
                      disabled={resetPasswordEval.level === 'weak'}
                      className="w-full"
                    >
                      Update Password
                    </Button>

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setForgotStep(1);
                        }}
                        className="font-medium text-[var(--brand-ink,#6950D9)] hover:underline cursor-pointer"
                      >
                        Request new code
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setResetNotice('');
                          setForgotStep(1);
                          setMode('login');
                        }}
                        className="font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            ) : (
              <>
                <form key={mode} onSubmit={handleSubmit} noValidate autoComplete={mode === 'register' ? 'off' : undefined} className={mode === 'register' ? 'space-y-3' : 'space-y-4'}>
                  <AnimatePresence mode="wait">
                    {mode === 'login' ? (
                      <motion.div
                        key="login-form"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.16 }}
                        className="space-y-3"
                      >
                        <Input
                          label="University or Personal Email"
                          type="email"
                          placeholder="student@example.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setShowResetAction(false);
                          }}
                          onBlur={() => setEmailTouched(true)}
                          error={emailTouched && !emailValidation.valid ? emailValidation.error : undefined}
                          required
                        />
                        <div>
                          <div className="relative">
                            <Input
                              label="Password"
                              type={showPassword ? 'text' : 'password'}
                              placeholder="Enter password"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="pr-10"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-[31px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <div className="mt-1.5 flex justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setErrorMsg('');
                                setShowResetAction(false);
                                setResetNotice('');
                                setForgotStep(1);
                                setMode('forgot');
                              }}
                              className="text-xs font-medium text-[var(--brand-ink,#6950D9)] hover:underline dark:text-violet-400 cursor-pointer"
                            >
                              Forgot password?
                            </button>
                          </div>
                        </div>
                        <Button
                          type="submit"
                          loading={submitting}
                          disabled={oauthLoading !== null}
                          className="w-full"
                        >
                          Sign In
                        </Button>
                      </motion.div>
                    ) : regStep === 1 ? (
                      <motion.div
                        key="reg-step-1"
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.16 }}
                        className="space-y-4"
                      >
                        <Input
                          label="Full Name"
                          placeholder="Your full name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required
                        />
                        <Input
                          label="University or Personal Email"
                          type="email"
                          name="signup-email"
                          autoComplete="off"
                          placeholder="student@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          onBlur={() => setEmailTouched(true)}
                          error={emailTouched && !emailValidation.valid ? emailValidation.error : undefined}
                          required
                        />
                        <div className="space-y-1.5">
                          <div className="relative">
                            <Input
                              label="Password"
                              name="signup-password"
                              autoComplete="new-password"
                              type={showPassword ? 'text' : 'password'}
                              placeholder="Enter password"
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                clearRegistrationError('confirmPassword');
                              }}
                              onFocus={() => setSignupPasswordFocused(true)}
                              onBlur={() => setSignupPasswordFocused(false)}
                              className="pr-10"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3 top-[31px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <div className="relative">
                            <Input
                              label="Confirm Password"
                              name="signup-confirm-password"
                              autoComplete="new-password"
                              type={showSignupConfirmPassword ? 'text' : 'password'}
                              placeholder="Confirm your password"
                              value={signupConfirmPassword}
                              onChange={(e) => {
                                setSignupConfirmPassword(e.target.value);
                                clearRegistrationError('confirmPassword');
                              }}
                              error={
                                registrationErrors.confirmPassword ||
                                (signupConfirmPassword && signupConfirmPassword !== password
                                  ? 'Passwords do not match.'
                                  : undefined)
                              }
                              className="pr-10"
                              required
                            />
                            <button
                              type="button"
                              onClick={() => setShowSignupConfirmPassword((visible) => !visible)}
                              aria-label={
                                showSignupConfirmPassword
                                  ? 'Hide confirm password'
                                  : 'Show confirm password'
                              }
                              className="absolute right-3 top-[31px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
                            >
                              {showSignupConfirmPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                          {(signupPasswordFocused || password.length > 0) && (
                            <PasswordStrengthPanel
                              evaluation={signupPasswordEval}
                              onSuggest={() => {
                                const suggested = generateStrongPassword();
                                setPassword(suggested);
                                setSignupConfirmPassword(suggested);
                                setShowPassword(true);
                                setSignupPasswordFocused(true);
                                setRegistrationErrors({});
                                showToast('Strong password generated and filled.', 'info');
                              }}
                            />
                          )}
                        </div>

                        <Button
                          type="button"
                          onClick={goNextStep}
                          className="auth-next w-full"
                        >
                          Next: Campus & Skills
                          <ArrowRight className="h-4 w-4" />
                        </Button>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="reg-step-2"
                        initial={{ opacity: 0, x: 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -10 }}
                        transition={{ duration: 0.16 }}
                        className="space-y-4"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Input
                            label="Registration No."
                            placeholder="FA24-BSE-006"
                            value={regNo}
                            onChange={(e) => {
                              setRegNo(e.target.value);
                              clearRegistrationError('regNo');
                            }}
                            error={registrationErrors.regNo}
                            required
                          />
                          <div>
                            <Select
                              label="Semester"
                              value={semester}
                              onChange={(e) => {
                                setSemester(e.target.value);
                                clearRegistrationError('semester');
                              }}
                              required
                              aria-invalid={Boolean(registrationErrors.semester)}
                              className={
                                registrationErrors.semester
                                  ? '!border-rose-500 dark:!border-rose-500'
                                  : ''
                              }
                            >
                              <option value="" disabled>
                                Select semester
                              </option>
                              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                                <option key={s} value={s}>
                                  Semester {s}
                                </option>
                              ))}
                            </Select>
                            {registrationErrors.semester && (
                              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                                {registrationErrors.semester}
                              </p>
                            )}
                          </div>
                        </div>
                        <div>
                          <Select
                            label="Department"
                            value={department}
                            onChange={(e) => {
                              setDepartment(e.target.value);
                              clearRegistrationError('department');
                            }}
                            required
                            aria-invalid={Boolean(registrationErrors.department)}
                            className={
                              registrationErrors.department
                                ? '!border-rose-500 dark:!border-rose-500'
                                : ''
                            }
                          >
                            <option value="" disabled>
                              Select department
                            </option>
                            {DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </Select>
                          {registrationErrors.department && (
                            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                              {registrationErrors.department}
                            </p>
                          )}
                        </div>
                        <Input
                          label="Skills you can teach (optional, comma separated)"
                          placeholder="React, Python, Figma"
                          value={teachInput}
                          onChange={(e) => {
                            setTeachInput(e.target.value);
                          }}
                        />
                        <Input
                          label="Skills you want to learn (optional, comma separated)"
                          placeholder="Docker, UI Design, Calculus"
                          value={learnInput}
                          onChange={(e) => {
                            setLearnInput(e.target.value);
                          }}
                        />

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRegStep(1)}
                            className="shrink-0"
                          >
                            <ArrowLeft className="h-4 w-4" />
                            Back
                          </Button>
                          <Button type="submit" loading={submitting} className="flex-1">
                            <CheckCircle2 className="h-4 w-4" />
                            Create Account
                          </Button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </form>

                {/* Social Sign-In Providers */}
                {mode === 'login' && (
                  <div className="mt-5">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Or continue with
                      </span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={submitting || oauthLoading !== null}
                        onClick={() => void handleOAuthLogin('google')}
                        aria-label="Continue with Google"
                        title="Continue with Google"
                        className="auth-provider"
                      >
                        <GoogleMark />
                        <span>{oauthLoading === 'google' ? 'Connecting...' : 'Google'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting || oauthLoading !== null}
                        onClick={() => void handleOAuthLogin('facebook')}
                        aria-label="Continue with Facebook"
                        title="Continue with Facebook"
                        className="auth-provider"
                      >
                        <FacebookMark />
                        <span>{oauthLoading === 'facebook' ? 'Connecting...' : 'Facebook'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={submitting || oauthLoading !== null}
                        onClick={() => void handleOAuthLogin('twitter')}
                        aria-label="Continue with Twitter"
                        title="Continue with Twitter"
                        className="auth-provider"
                      >
                        <TwitterMark />
                        <span>{oauthLoading === 'twitter' ? 'Connecting...' : 'Twitter'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
            {mode !== 'forgot' && (
              <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
                {mode === 'login' ? 'New to SkillSwap?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  className="font-bold text-[var(--brand-ink)] underline-offset-4 hover:underline"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                >
                  {mode === 'login' ? 'Create Account' : 'Sign In'}
                </button>
              </p>
            )}
          </motion.div>
        </main>
        <footer className="px-4 pb-5 text-center text-xs text-white/80 lg:hidden">
          COMSATS University Islamabad &middot; Wah Campus
        </footer>
      </div>
    </div>
  );
}
