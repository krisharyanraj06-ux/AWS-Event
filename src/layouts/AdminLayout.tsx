import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BarChart3,
  CalendarCog,
  ExternalLink,
  FileEdit,
  Flag,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BRAND_ASSETS } from '../types';

export type AdminSectionId =
  | 'overview'
  | 'event'
  | 'teams'
  | 'rounds'
  | 'leaderboard'
  | 'winners'
  | 'feedback'
  | 'suggestions'
  | 'services'
  | 'content'
  | 'settings';

export const ADMIN_NAV_ITEMS: Array<{
  id: AdminSectionId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'event', label: 'Event Settings', icon: CalendarCog },
  { id: 'teams', label: 'Teams', icon: Users },
  { id: 'rounds', label: 'Live Rounds', icon: Flag },
  { id: 'leaderboard', label: 'Leaderboard', icon: BarChart3 },
  { id: 'winners', label: 'Winners', icon: Award },
  { id: 'feedback', label: 'Event Feedback', icon: Star },
  { id: 'suggestions', label: 'Suggestions', icon: Inbox },
  { id: 'services', label: 'Activities', icon: Layers },
  { id: 'content', label: 'Site Content', icon: FileEdit },
  { id: 'settings', label: 'Admin Settings', icon: Settings },
];

interface AdminLayoutProps {
  activeSection: AdminSectionId;
  onSelectSection: (section: AdminSectionId) => void;
  pendingTeamsCount?: number;
  unreadFeedbackCount?: number;
  unreadSuggestionsCount?: number;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function AdminLayout({
  activeSection,
  onSelectSection,
  pendingTeamsCount = 0,
  unreadFeedbackCount = 0,
  unreadSuggestionsCount = 0,
  headerAction,
  children,
}: AdminLayoutProps) {
  const { user, profile, signOut, authBusy } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const currentItem = ADMIN_NAV_ITEMS.find((item) => item.id === activeSection) ?? ADMIN_NAV_ITEMS[0];

  const handleNav = (id: AdminSectionId) => {
    onSelectSection(id);
    setSidebarOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#060609] border-r border-white/8">
      <div className="flex h-16 items-center justify-between gap-3 border-b border-white/8 px-5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-sm font-bold text-white truncate"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <img
            src={BRAND_ASSETS.logo}
            alt="AWS Student Builder Group logo"
            className="h-7 w-7 rounded-md object-cover border border-white/15 shrink-0"
            referrerPolicy="no-referrer"
          />
          <span className="truncate">Builder Admin</span>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/6 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {ADMIN_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNav(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#A855F7]/14 text-[#A855F7]'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </span>
              {id === 'teams' && pendingTeamsCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-[#38BDF8]">
                  {pendingTeamsCount}
                </span>
              )}
              {id === 'feedback' && unreadFeedbackCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-[#A855F7]">
                  {unreadFeedbackCount}
                </span>
              )}
              {id === 'suggestions' && unreadSuggestionsCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-[#A855F7]">
                  {unreadSuggestionsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/8 p-4 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">
            {profile?.displayName || user?.displayName || 'Administrator'}
          </p>
          <p className="text-xs text-slate-400 truncate">{user?.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/6 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Live Site
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={authBusy}
            aria-label="Sign out of admin dashboard"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Logout
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#040406] text-slate-100 flex">
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile overlay sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-black/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-white/8 bg-[#040406]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin sidebar"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/6"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Admin</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-white truncate">{currentItem.label}</h1>
            </div>
          </div>

          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
