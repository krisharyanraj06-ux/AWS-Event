import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page Not Found');
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center space-y-5">
      <p className="font-mono text-sm font-semibold text-[#A855F7]">404</p>
      <h1 className="text-3xl sm:text-4xl font-bold text-white">Page not found</h1>
      <p className="text-sm leading-relaxed text-slate-400">
        The event page you are looking for has moved or does not exist.
      </p>
      <div className="flex items-center justify-center gap-3 pt-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </Link>
        <Link
          to="/leaderboard"
          className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/6 transition-colors"
        >
          Live Leaderboard
        </Link>
      </div>
    </div>
  );
}
