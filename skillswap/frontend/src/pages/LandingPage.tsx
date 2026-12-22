import { LoadError } from '../components/LoadError.tsx';
import { BrandMark } from '../components/BrandMark.tsx';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  MessageSquare,
  Sparkles,
  Users,
  CheckCircle2,
  Sun,
  Moon,
  ArrowLeftRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { api } from '../services/api.ts';
import { Avatar, buttonClasses, Card } from '../components/ui/index.tsx';

function AnimatedCounter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let raf = 0;
    const duration = 700;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Number((value * eased).toFixed(Number.isInteger(value) ? 0 : 1)));
      if (progress < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="font-mono tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

const FAQS = [
  {
    q: 'Is SkillSwap completely free for COMSATS Wah students?',
    a: 'Yes. SkillSwap is built around zero-cost peer-to-peer reciprocity—you teach a skill you know in exchange for learning a skill you want.',
  },
  {
    q: 'How does Smart Mutual Matching work?',
    a: 'Our matching engine compares the skills you want to learn against what other students teach, and highlights two-way "Perfect Swap" pairs where both students benefit directly.',
  },
  {
    q: 'How are reviews kept trustworthy?',
    a: 'Students can only submit a rating and written review after an exchange request has been formally marked as completed by a participant.',
  },
  {
    q: 'What can the AI Studio help me with?',
    a: 'AI Studio generates tailored skill recommendations, explains why a peer match works, builds week-by-week learning roadmaps, drafts your profile bio, and answers career or coursework questions.',
  },
];

export default function LandingPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [stats, setStats] = useState<{
    studentsCount: number;
    skillsCount: number;
    completedSwaps: number;
    avgRating: number | null;
  } | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgErr, setHeroImgErr] = useState(false);
  const [mentorImgErr, setMentorImgErr] = useState(false);

  const loadStats = async () => {
    setStatsFailed(false);
    try {
      const { data } = await api.get('/users/public-stats');
      if (![data.studentsCount, data.skillsCount, data.completedSwaps].every(Number.isFinite)) {
        throw new Error('Invalid campus statistics');
      }
      setStats(data);
    } catch {
      setStatsFailed(true);
    }
  };

  useEffect(() => { void loadStats(); }, []);

  return (
    <div className="min-h-screen campus-backdrop text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="landing-header sticky top-0 z-40 border-b border-[var(--border-hairline)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-6 md:h-[76px] md:flex-nowrap md:py-0">
          <Link
            to="/"
            className="group flex shrink-0 items-center gap-2 rounded-lg font-display text-lg font-extrabold tracking-tight sm:gap-2.5 sm:text-[22px]"
          >
            <BrandMark className="size-8 sm:size-10 motion-safe:transition-transform motion-safe:group-hover:-rotate-6" />
            <span>Skill<span className="text-[var(--wordmark)]">Swap</span></span>
          </Link>

          <nav aria-label="Page sections" className="order-last flex w-full items-center justify-evenly rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 p-1 md:order-none md:w-auto">
            {[
              ['#how-it-works', 'How it works'],
              ['#capabilities', 'Capabilities'],
              ['#testimonials', 'Community'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="whitespace-nowrap rounded-full px-1 py-2 text-[11px] font-semibold min-[370px]:text-xs sm:px-2.5 lg:text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--wordmark)] lg:px-4"
              >
                {label}
              </a>
            ))}
          </nav>

          <Link
            to={user ? '/dashboard' : '/auth?mode=register'}
            className="group inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3 py-2.5 text-xs font-bold text-[var(--accent-foreground)] shadow-lg shadow-[color:var(--accent-primary)]/20 transition-colors hover:bg-[var(--accent-primary-hover)] sm:px-4 sm:py-3 lg:text-sm"
          >
            {user ? 'Open Dashboard' : 'Get Started'}
            <ArrowRight aria-hidden="true" className="hidden size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 sm:block" />
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 dark:border-slate-800/70">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-[480px] w-[960px] rounded-full bg-gradient-to-tr from-[var(--brand-fill,#6950D9)]/20 via-cyan-400/15 to-violet-500/20 blur-3xl opacity-40 animate-mesh-slow dark:from-[var(--brand-fill,#7C66E8)]/20 dark:via-cyan-500/10"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-14 lg:py-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="flex flex-col justify-center lg:col-span-6"
            >
              <p className="text-xs font-medium text-[var(--brand-ink,#6950D9)] dark:text-violet-400 mb-3">
                COMSATS University Islamabad · Wah Campus
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-950 dark:text-white text-balance leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)' }}
              >
                Teach what you know. <span className="text-[var(--brand-ink)]">Learn what you need.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Find a classmate at COMSATS Wah who can help you learn. Share a skill in return, from React development to calculus. No fees.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link to={user ? '/dashboard' : '/auth?mode=register'} className={buttonClasses("primary", "lg")}>
                    {user ? 'Go to Dashboard' : 'Start Swapping Free'}
                    <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to={user ? '/matches' : '/auth'} className={buttonClasses("outline", "lg")}>
                    {user ? 'Browse Matches' : 'Sign In'}
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="lg:col-span-6"
            >
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-xl dark:border-slate-800">
                {!heroImgErr ? (
                  <img
                    src="/src/assets/images/hero_campus_collab_1796661483456.jpg"
                    alt="University students collaborating in a modern campus innovation studio"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgErr(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[300px] items-center justify-center bg-gradient-to-br from-[var(--brand-fill,#6950D9)] to-cyan-600 p-8 text-white">
                    <p className="font-display text-2xl font-bold">Campus Peer Learning Hub</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-5 pb-5 pt-16 text-white">
                  <p className="text-xs font-semibold text-white/90">
                    Skill swaps, live chat and AI Studio
                  </p>
                  <p className="mt-1 text-sm text-white">
                    Built by Software Engineering students for cross-department collaboration.
                  </p>
                </div>
              </div>
            </motion.div>
          </div>

          <div className="mt-10 border-t border-[var(--border-hairline)] pt-6">
            {statsFailed ? (
              <LoadError subject="campus statistics" retry={loadStats} />
            ) : (
              <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4" aria-busy={!stats}>
                {[
                  { label: 'Campus students', value: stats?.studentsCount },
                  { label: 'Skills listed', value: stats?.skillsCount },
                  { label: 'Completed swaps', value: stats?.completedSwaps },
                  { label: 'Average peer rating', value: stats?.avgRating, suffix: ' / 5' },
                ].map(({ label, value, suffix }) => (
                  <div key={label} className="flex flex-col-reverse gap-1">
                    <dt className="text-sm text-[var(--text-muted)]">{label}</dt>
                    <dd className="font-display text-2xl font-bold">
                      {!stats ? <span className="block h-8 w-20 rounded-lg bg-[var(--bg-subtle)] motion-safe:animate-pulse" />
                        : value == null ? <span className="text-base">No ratings yet</span>
                        : <AnimatedCounter value={value} suffix={suffix} />}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      </section>

      {/* How It Works in 3 Steps */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Three steps from skill gap to study partner
          </h2>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-400">
            Skip fragmented group chats and pricey courses. Match directly with classmates who want
            what you already practice.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.25 }}>
            <Card hover className="relative overflow-hidden p-6 h-full">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[var(--brand-fill,#6950D9)] to-indigo-500" />
              <p className="font-mono text-xs font-semibold text-[var(--brand-ink,#6950D9)] dark:text-violet-400">
                01. Create your skill profile
              </p>
              <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
                List what you teach & learn
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Add your department, semester, proficiency levels, and let AI draft a polished student
                bio in one click.
              </p>
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.25, delay: 0.06 }}>
            <Card hover className="relative overflow-hidden p-6 h-full">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-fuchsia-500 to-cyan-500" />
              <p className="font-mono text-xs font-semibold text-fuchsia-600 dark:text-fuchsia-400">
                02. Match & request swaps
              </p>
              <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
                Spot two-way Perfect Swaps
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Find classmates who can teach you a skill and want to learn one of yours. Suggest a time and place to meet.
              </p>
            </Card>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.25, delay: 0.12 }}>
            <Card hover className="relative overflow-hidden p-6 h-full">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 to-cyan-500" />
              <p className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                03. Meet, chat & review
              </p>
              <h3 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">
                Coordinate live and build trust
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Arrange a meetup, share study materials or join a call. After your session, leave a review.
              </p>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Asymmetric Bento Grid Capabilities */}
      <section
        id="capabilities"
        className="border-y border-slate-200/70 bg-white/50 py-16 dark:border-slate-800/70 dark:bg-[var(--panel-base,#0D111C)]/50 lg:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Built for real campus momentum
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7 overflow-hidden grid grid-cols-1 sm:grid-cols-2">
              <div className="p-6 flex flex-col justify-between">
                <div>
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-fill,#6950D9)]/10 text-[var(--brand-ink,#6950D9)] dark:text-violet-400">
                    <ArrowLeftRight className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                    Smart Mutual Matching
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Every profile is scored against your learning goals in real time, highlighting
                    two-way matches and AI-generated first-session agendas.
                  </p>
                </div>
                <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                  Cross-department discovery · Match percentage ranking
                </p>
              </div>
              <div className="min-h-[220px] bg-slate-100 dark:bg-slate-900">
                {!mentorImgErr ? (
                  <img
                    src="/src/assets/images/feature_peer_mentoring_1796661484070.jpg"
                    alt="Two students mentoring each other on wireframes and code"
                    referrerPolicy="no-referrer"
                    onError={() => setMentorImgErr(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center p-6 text-sm text-slate-500">
                    Peer Mentoring Studio
                  </div>
                )}
              </div>
            </Card>

            <Card className="lg:col-span-5 p-6 flex flex-col justify-between">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                  Real-Time Socket.IO Chat
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Instant messaging with live online indicators, typing status, read receipts, and
                  real-time notification alerts for accepted swaps.
                </p>
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                Zero page refreshes · Read receipts · Live presence
              </p>
            </Card>

            <Card className="lg:col-span-5 p-6 flex flex-col justify-between">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Users className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                  24-Hour Campus Stories
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Broadcast open study sessions, lab office hours, or quick swap offers to the
                  entire campus story bar for 24 hours.
                </p>
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                Auto-expiring TTL · Visible to every student
              </p>
            </Card>

            <Card className="lg:col-span-7 p-6 flex flex-col justify-between">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-fill,#6950D9)]/10 text-[var(--brand-ink,#6950D9)] dark:text-violet-400">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                  AI Learning Studio
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Generate multi-week learning roadmaps as interactive timelines, get personalized
                  skill recommendations, craft your bio, and ask career questions anytime.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Weekly Milestone Roadmaps
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  1-Click Bio Writer
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Match Agenda Advisor
                </span>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section id="testimonials" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            How COMSATS Wah students use SkillSwap
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <Card className="p-6 flex flex-col justify-between">
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              “I needed Figma auto-layout help before our semester project demo. Matched with a
              senior CS designer in 10 minutes and traded two React TypeScript sessions in return.”
            </p>
            <div className="mt-6 flex items-center gap-3">
              <Avatar
                src="/src/assets/images/avatar_student_1_1796661483527.jpg"
                name="Hanzalah Ikram"
                size="md"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Hanzalah Ikram</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Software Engineering · FA24-BSE-006
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 flex flex-col justify-between">
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              “Sharing a 24-hour campus story got three students to join my Figma tokens jam at the
              CS Block. The completed-swap reviews helped me build a credible mentoring profile.”
            </p>
            <div className="mt-6 flex items-center gap-3">
              <Avatar
                src="/src/assets/images/avatar_student_2_1796661484029.jpg"
                name="Ayesha Siddiqa"
                size="md"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Ayesha Siddiqa</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Computer Science · FA23-BCS-018
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-6 flex flex-col justify-between">
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              “I tutor Linear Algebra and PyTorch while learning Docker and Express APIs from peers
              in SE. AI Studio roadmaps keep our weekly study sessions focused.”
            </p>
            <div className="mt-6 flex items-center gap-3">
              <Avatar
                src="/src/assets/images/avatar_student_4_1796661484684.jpg"
                name="Zainab Tariq"
                size="md"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Zainab Tariq</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Artificial Intelligence · FA24-BSE-021
                </p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        className="border-t border-slate-200/70 bg-white/50 py-16 dark:border-slate-800/70 dark:bg-[var(--panel-base,#0D111C)]/50"
      >
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-center mb-8">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm sm:text-base font-medium text-slate-900 dark:text-white cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 py-8 dark:border-slate-800">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">SkillSwap</span>
            <span className="mx-2">·</span>
            <span>COMSATS University Islamabad, Wah Campus · Department of Software Engineering</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </button>
            <Link to={user ? '/dashboard' : '/auth'} className="hover:text-slate-900 dark:hover:text-white">
              {user ? 'Dashboard' : 'Sign in'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
