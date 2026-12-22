import { Link } from 'react-router-dom';
import { buttonClasses } from '../components/ui/index.tsx';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-sm font-semibold text-[var(--brand-ink,#6950D9)] dark:text-violet-400">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-white">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
        This page may have moved, or the link may be incorrect.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/dashboard" className={buttonClasses()}>Go to Dashboard</Link>
        <Link to="/" className={buttonClasses('outline')}>Back Home</Link>
      </div>
    </div>
  );
}
